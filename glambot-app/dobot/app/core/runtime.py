import threading
import time
import urllib.request
import json

from app.robot import (
    DobotController, FaceTracker,
    load_presets_from_json, build_sequence_order,
)
from app.core.sequence import SequenceRunner, IDLE, MOVING, TRACKING, CAPTURING, DONE


# Parameter tuning yang boleh diubah live dari admin (via backend Go).
# key camelCase (dari API) → (atribut config, min, max, apakah integer).
# Rentang HARUS sama dengan robotRanges di backend handlers/robot_settings.go.
RUNTIME_TUNABLES = {
    "robotSpeedFactor":      ("robot_speed_factor",       1,   100,  True),
    "robotJointSpeed":       ("robot_joint_speed",        1,   100,  True),
    "robotJointAcc":         ("robot_joint_acc",          1,   100,  True),
    "safetyTimeout":         ("safety_timeout",           3,   60,   False),
    "postActionDelay":       ("post_action_delay",        0,   5,    False),
    "sequenceSlotSec":       ("sequence_slot_sec",        5,   120,  False),
    "faceTrackGainPan":      ("face_track_gain_pan",      0,   40,   False),
    "faceTrackGainTilt":     ("face_track_gain_tilt",     0,   40,   False),
    "faceTrackDeadbandPct":  ("face_track_deadband_pct",  0,   30,   False),
    "faceTrackMaxDevDeg":    ("face_track_max_dev_deg",   0,   60,   False),
}

# Field yang mempengaruhi kecepatan gerak — kalau salah satu berubah, kirim ulang
# SpeedFactor/SpeedJ/AccJ ke robot lewat set_speed().
_SPEED_ATTRS = ("robot_speed_factor", "robot_joint_speed", "robot_joint_acc")

# Mode kerja robot, dilaporkan lewat /robot/status.
MODE_STANDBY   = "standby"
MODE_ENABLING  = "enabling"
MODE_ACTIVE    = "active"
MODE_DISABLING = "disabling"
MODE_STOPPING  = "stopping"
MODE_SELFTEST  = "selftest"

# Status self-test, dilaporkan lewat /robot/selftest.
SELFTEST_IDLE    = "idle"
SELFTEST_TESTING = "testing"
SELFTEST_PASSED  = "passed"
SELFTEST_FAILED  = "failed"

# Kecepatan gerak self-test ke initial position (SpeedFactor/SpeedJ/AccJ, %).
# Tetap rendah, terlepas dari setting admin: lengan bergerak tanpa diawasi.
SELFTEST_SPEED = 20

# Booth baru polling /detection sesudah hitung mundur Siap (bisa 30 detik lebih
# sejak robot dinyalakan). Sebelum polling pertama, watchdog memakai batas ini.
BOOTH_FIRST_POLL_GRACE_SEC = 90.0


def apply_tunables(config, data: dict) -> set:
    """Clamp & set key tuning yang dikenal pada objek config. Key tak dikenal /
    nilai rusak diabaikan (aman terhadap payload berlebih). Dipakai bersama oleh
    endpoint runtime dan startup-override — mengembalikan set nama atribut yang
    benar-benar berubah."""
    changed = set()
    for key, (attr, lo, hi, is_int) in RUNTIME_TUNABLES.items():
        if key not in data or data[key] is None:
            continue
        try:
            val = float(data[key])
        except (TypeError, ValueError):
            continue  # nilai rusak → lewati, jangan crash
        val = max(lo, min(hi, val))
        val = int(val) if is_int else val
        if getattr(config, attr) != val:
            setattr(config, attr, val)
            changed.add(attr)
    return changed


class Runtime:
    """Otak sisi Python: memegang robot, preset, detector wajah, face tracker,
    dan sequence pose otomatis.

    Sejak kendali gesture dihapus, Runtime TIDAK lagi punya FSM lock/unlock.
    Alurnya lurus: sesi aktif → SequenceRunner jalan → pose 1..10 → selesai.
    """

    def __init__(self, config, *, dry_run=False):
        self.config  = config
        self.dry_run = dry_run

        # ── Presets ──────────────────────────────────────────────
        _, self.presets = load_presets_from_json(config.presets_json)
        self.sequence_order = build_sequence_order(self.presets, config.sequence_preset_order)

        # ── Robot ────────────────────────────────────────────────
        self.robot = DobotController(
            config.dobot_ip,
            config.dobot_dashboard_port,
            config.dobot_move_port,
            speed_factor=config.robot_speed_factor,
            joint_speed=config.robot_joint_speed,
            joint_acc=config.robot_joint_acc,
            enable_timeout=config.robot_enable_timeout,
        )

        # ── Flags ────────────────────────────────────────────────
        self.running        = True
        self.detector       = None      # di-set main.py setelah FaceDetector dibuat
        self.tracker        = None      # dibuat di attach_detector()
        self.session_active = False

        self.sequence = SequenceRunner(self)

        self._capture_lock = threading.Lock()
        self._manual_busy  = False

        # ── Mode kerja: enable/disable/stop jalan satu per satu ──
        # _mode_lock juga dipegang saat mengirim gerak homing, supaya stop yang
        # datang bersamaan tidak terdahului oleh gerak yang baru dikirim.
        self._mode_lock      = threading.Lock()
        self.robot_mode      = MODE_STANDBY
        self.robot_error     = None
        self._mode_cancel    = threading.Event()
        self._stop_requested = False
        self._mode_worker    = None
        # Sesi berhenti bukan atas permintaan booth (stop, gagal gerak, gagal
        # enable). Booth tidak bisa menyimpulkannya dari state sequence: stop
        # mengembalikannya ke IDLE, sama seperti sesi yang belum mulai.
        self.session_stopped = False

        # ── Self-test: connect → enable → initial position → disable ──
        self._selftest = {
            "status": SELFTEST_IDLE, "reason": None, "warning": None,
            "startedAt": None, "finishedAt": None,
        }
        # Reconnect saat sesi jalan: self-test menyusul setelah sesi selesai.
        self._selftest_pending = False
        self.robot.on_reconnected = self._on_robot_reconnected

        # ── Watchdog booth: Chrome ditutup di tengah sesi → robot pulang ──
        self._active_since  = None   # monotonic saat robot jadi aktif (homing selesai)
        self._booth_seen_at = None   # monotonic polling /detection terakhir
        self._watchdog_poll = 0.5
        # Saat standby tidak ada perintah yang lewat, jadi koneksi putus tidak
        # ketahuan. RobotMode() berkala membuatnya ketahuan (→ reconnect → self-test).
        self._heartbeat_sec = 2.0
        self._heartbeat_at  = 0.0
        threading.Thread(target=self._watchdog_loop, daemon=True, name="booth_watchdog").start()

    # ─────────────────────────────────────────────────────────────
    #  Watchdog booth
    # ─────────────────────────────────────────────────────────────
    def note_booth_poll(self):
        """Dipanggil tiap /detection: booth masih hidup dan mengamati robot."""
        self._booth_seen_at = time.monotonic()

    def booth_gone(self, now=None):
        """True kalau robot aktif tapi booth sudah lama tidak polling."""
        wd = getattr(self.config, "booth_watchdog_sec", 0) or 0
        active_since = self._active_since
        if wd <= 0 or self.robot_mode != MODE_ACTIVE or active_since is None:
            return False
        now = time.monotonic() if now is None else now
        seen = self._booth_seen_at
        if seen is not None and seen >= active_since:
            return now - seen > wd
        return now - active_since > max(wd, BOOTH_FIRST_POLL_GRACE_SEC)

    def _watchdog_loop(self):
        while self.running:
            time.sleep(self._watchdog_poll)
            if self._selftest_pending and self._selftest_idle_ok():
                self._selftest_pending = False
                self.request_selftest(reopen=False)
            self._heartbeat()
            if self.booth_gone():
                print("  [WATCHDOG] Booth berhenti mengamati robot (Chrome ditutup?) "
                      "— robot pulang ke initial pose lalu servo off")
                self.request_disable()

    # ─────────────────────────────────────────────────────────────
    #  Konsol ditutup (Alt+F4 di terminal)
    # ─────────────────────────────────────────────────────────────
    def hand_off_to_parker(self, spawn):
        """Windows hanya memberi ~5 detik sebelum proses ini dibunuh, kurang untuk
        pulang ke home. Sequence dihentikan, koneksi robot dilepas tanpa Stop
        atau Disable, lalu spawn() menjalankan app.robot.park di proses terpisah
        yang menyelesaikan homing dan servo off. True kalau parker dijalankan."""
        self.running = False
        self.session_active = False
        self.sequence.signal_stop()
        if self.dry_run or not self.robot.connected:
            return False
        # Sesudah release semua perintah tracker/sequence yang tersisa jadi no-op.
        self.robot.release()
        spawn()
        return True

    # ─────────────────────────────────────────────────────────────
    #  Wiring detector → tracker
    # ─────────────────────────────────────────────────────────────
    def attach_detector(self, detector):
        """Pasang FaceDetector dan bangun FaceTracker di atasnya. Dipisah dari
        __init__ karena detector butuh config yang sudah final dan dibuat setelah
        init_hardware()."""
        self.detector = detector
        self.tracker  = FaceTracker(self.robot, detector, self.config, dry_run=self.dry_run)

    # ─────────────────────────────────────────────────────────────
    #  Runtime tuning (dari admin lewat backend)
    # ─────────────────────────────────────────────────────────────
    def apply_runtime_settings(self, data: dict) -> dict:
        """Terapkan parameter tuning (speed/timing/tracking) ke config yang
        sedang jalan.

        Hanya key yang dikenal & bernilai numerik valid yang diterapkan; sisanya
        diabaikan (aman terhadap payload berlebih). Nilai di-clamp ke rentang.
        Field timing & tracking dibaca live tiap iterasi → langsung berlaku.
        Field speed dikirim ulang ke robot via set_speed(). Mengembalikan
        snapshot nilai config saat ini.
        """
        changed = apply_tunables(self.config, data)

        # Kirim ulang kecepatan ke robot hanya kalau field speed berubah DAN robot
        # benar-benar terhubung & tidak dry-run (set_speed sendiri guard `connected`).
        if changed.intersection(_SPEED_ATTRS) and self.robot and not self.dry_run and self.robot.connected:
            self.robot.set_speed(
                speed_factor=self.config.robot_speed_factor,
                joint_speed=self.config.robot_joint_speed,
                joint_acc=self.config.robot_joint_acc,
            )

        return self.current_runtime_settings()

    def current_runtime_settings(self) -> dict:
        """Snapshot nilai tuning saat ini (camelCase) — untuk response endpoint."""
        return {
            key: getattr(self.config, attr)
            for key, (attr, _lo, _hi, _int) in RUNTIME_TUNABLES.items()
        }

    # ─────────────────────────────────────────────────────────────
    #  Hardware init
    # ─────────────────────────────────────────────────────────────
    def init_hardware(self):
        cfg = self.config

        if self.dry_run:
            print("\n  [DRY RUN] Robot commands will be printed, not sent")
            self.robot.connected = True
            self.robot.enabled   = True

            def fake_move(joints, name="Custom"):
                print(f"  [DRY RUN] JointMovJ({','.join(f'{j:.2f}' for j in joints)})  # {name}")
                self.robot.last_move_time = time.time()
                return True

            self.robot.move_to_joints = fake_move
            self._set_selftest(SELFTEST_PASSED, started=True, finished=True)
            return

        # Self-test saat start: lengan bergerak sendiri ke initial position
        # walau tidak ada yang mengawasi (diputuskan di
        # .scratch/robot-selftest/spec.md), supaya masalah robot ketahuan
        # sebelum pelanggan membayar. Gagal connect → loop reconnect, lalu
        # self-test diulang otomatis setelah tersambung.
        print(f"\n  Connecting to Dobot Nova at {cfg.dobot_ip}...")
        self.request_selftest(reopen=False)

    # ─────────────────────────────────────────────────────────────
    #  Self-test
    # ─────────────────────────────────────────────────────────────
    def _set_selftest(self, status, reason=None, warning=None, started=False, finished=False):
        now = time.strftime("%Y-%m-%dT%H:%M:%S%z")
        s = self._selftest
        s["status"], s["reason"], s["warning"] = status, reason, warning
        if started:
            s["startedAt"], s["finishedAt"] = now, None
        if finished:
            s["finishedAt"] = now

    def selftest_status(self) -> dict:
        """Status self-test yang mengikuti kondisi saat ini: lolos tapi koneksi
        sudah putus dilaporkan gagal."""
        s = dict(self._selftest)
        if s["status"] == SELFTEST_PASSED and not self.dry_run and not self.robot.connected:
            s["status"], s["reason"], s["warning"] = SELFTEST_FAILED, "Koneksi ke robot terputus", None
        s["sessionActive"] = not self._selftest_idle_ok() and self.robot_mode != MODE_SELFTEST
        return s

    def _selftest_idle_ok(self) -> bool:
        """Self-test hanya boleh jalan saat tidak ada sesi dan robot standby."""
        return self.robot_mode == MODE_STANDBY and not self.session_active

    def _heartbeat(self):
        if self.dry_run or not self.robot.connected or not self._selftest_idle_ok():
            return
        now = time.monotonic()
        if now - self._heartbeat_at < self._heartbeat_sec:
            return
        self._heartbeat_at = now
        self.robot._robot_mode()

    def _on_robot_reconnected(self):
        body, status = self.request_selftest(reopen=False)
        if status == 409:
            print("  [SELFTEST] Ditunda — dijalankan setelah sesi/tes yang berjalan selesai")
            self._selftest_pending = True

    def request_selftest(self, reopen=True):
        """Jalankan self-test di thread sendiri. reopen=True menutup socket lama
        lalu membuka yang baru (tombol "Hubungkan ulang robot" di admin).
        Mengembalikan (body JSON, status HTTP)."""
        if self.dry_run:
            self._set_selftest(SELFTEST_PASSED, started=True, finished=True)
            return self.selftest_status(), 200

        with self._mode_lock:
            if self.robot_mode == MODE_SELFTEST:
                return {"error": "Self-test sedang berjalan"}, 409
            if not self._selftest_idle_ok():
                return {"error": "Sesi sedang berjalan, coba lagi setelah sesi selesai"}, 409
            self.robot_mode      = MODE_SELFTEST
            self.robot_error     = None
            self._stop_requested = False
            self._mode_cancel.clear()
            self._set_selftest(SELFTEST_TESTING, started=True)
            self._mode_worker = threading.Thread(
                target=self._selftest_worker, args=(reopen,), daemon=True, name="robot_selftest")
            self._mode_worker.start()
        return self.selftest_status(), 202

    def _selftest_worker(self, reopen):
        robot   = self.robot
        cfg     = self.config
        aborted = lambda: self._mode_cancel.is_set() or self._stop_requested
        reason  = None
        warning = None
        try:
            print("  [SELFTEST] Mulai: connect → enable → initial position → disable")
            opened = robot.reopen() if reopen else (robot.connected or robot.connect())
            if not opened:
                reason = f"Tidak bisa terhubung ke robot di {cfg.dobot_ip}:{cfg.dobot_dashboard_port}"
                robot.start_reconnect()
            elif not robot.initialize(should_abort=aborted) or not robot.last_enable_ok:
                reason = "Robot gagal diaktifkan (EnableRobot)"
            else:
                if not robot.enable_confirmed:
                    warning = "Status ENABLE tidak terkonfirmasi oleh robot"
                robot.set_speed(SELFTEST_SPEED, SELFTEST_SPEED, SELFTEST_SPEED)
                with self._mode_lock:
                    moved = not aborted() and robot.move_to_initial_pose(self.presets)
                if aborted():
                    reason = "Self-test dihentikan"
                elif not moved:
                    reason = "Robot menolak gerak ke initial position"
                elif not robot.wait_until_idle(timeout=self.move_timeout, should_abort=aborted):
                    reason = ("Self-test dihentikan" if aborted() else
                              f"Robot tidak sampai di initial position dalam {self.move_timeout:.0f} detik")
                else:
                    robot.sync_current_preset(self.presets)
        except Exception as e:
            reason = f"Self-test error: {e}"

        if robot.connected:
            robot.set_speed(cfg.robot_speed_factor, cfg.robot_joint_speed, cfg.robot_joint_acc)
            if not robot.disable() and reason is None:
                reason = "Robot gagal dimatikan setelah tes (DisableRobot)"
        elif reason is None:
            reason = "Koneksi ke robot terputus saat self-test"

        with self._mode_lock:
            self.robot_mode   = MODE_STANDBY
            self._mode_worker = None
            if reason:
                self._set_selftest(SELFTEST_FAILED, reason=reason, finished=True)
                print(f"  [SELFTEST] ✗ Gagal: {reason}")
            else:
                self._set_selftest(SELFTEST_PASSED, warning=warning, finished=True)
                print("  [SELFTEST] ✓ Lolos — robot di initial position, standby"
                      + (f" ({warning})" if warning else ""))

    # ─────────────────────────────────────────────────────────────
    #  Backend callback — fire-and-forget di thread terpisah
    # ─────────────────────────────────────────────────────────────
    def _notify_backend(self, path: str, payload: dict):
        if not self.session_active:
            print(f"  [CALLBACK] Skipped POST {path} — session inactive")
            return

        url  = self.config.backend_url.rstrip("/") + path
        data = json.dumps(payload).encode("utf-8")

        def _send():
            try:
                req = urllib.request.Request(
                    url, data=data,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=2) as resp:
                    print(f"  [CALLBACK] POST {path} → {resp.status}")
            except Exception as e:
                print(f"  [CALLBACK] POST {path} failed: {e}")

        threading.Thread(target=_send, daemon=True, name=f"notify_{path}").start()

    # ─────────────────────────────────────────────────────────────
    #  Session control
    # ─────────────────────────────────────────────────────────────
    def notify_session_started(self, only=None):
        """Dipanggil setelah robot enabled & selesai homing. Sequence pose
        otomatis dimulai dari sini (only = posisi tertentu saja, untuk retake)."""
        self.sequence.start(only)

    # ─────────────────────────────────────────────────────────────
    #  Mode kerja robot (enable / disable / stop)
    # ─────────────────────────────────────────────────────────────
    @property
    def move_timeout(self):
        """Batas tunggu satu gerak. Gerak lewat preset transit bisa jauh lebih lama
        dari safety_timeout, dan timeout di sini menghentikan sesi."""
        return self.config.safety_timeout * 3

    def mode_status(self) -> dict:
        standby = self.robot_mode == MODE_STANDBY and not self.robot_error
        if standby and not self.dry_run:
            standby = self.robot.connected and not self.robot.enabled
        return {"mode": self.robot_mode, "standby": bool(standby), "error": self.robot_error}

    def request_enable(self, only=None):
        """Mulai sesi. Mengembalikan (body JSON, status HTTP)."""
        if self.dry_run:
            self.session_stopped = False
            self.session_active = True
            self._active_since = time.monotonic()
            self.robot_mode = MODE_ACTIVE
            self.notify_session_started(only)
            print("  [SESSION] ✓ Started (dry-run)")
            return {"status": "enabled", "message": "Dry-run session active"}, 200

        if self.robot_mode == MODE_SELFTEST:
            # Socket bisa sedang dibuka ulang, jadi cek ini sebelum `connected`.
            return {"error": "robot sedang self-test, coba lagi"}, 409
        if not self.robot.connected:
            self.session_stopped = True
            return {"error": "not connected"}, 503

        with self._mode_lock:
            if self.robot_mode == MODE_ENABLING:
                return {"status": "enabling", "message": "Robot sedang diaktifkan"}, 200
            if self.robot_mode == MODE_SELFTEST:
                return {"error": "robot sedang self-test, coba lagi"}, 409
            if self.robot_mode in (MODE_DISABLING, MODE_STOPPING):
                # Booth mencoba lagi sebentar lagi.
                return {"error": "robot sedang dimatikan, coba lagi"}, 409
            if self.robot_mode == MODE_ACTIVE and self.robot.enabled:
                return {"status": "already_enabled"}, 200

            self.robot_mode      = MODE_ENABLING
            self.robot_error     = None
            self.session_stopped = False
            self._stop_requested = False
            self._mode_cancel.clear()
            self._mode_worker = threading.Thread(
                target=self._enable_worker, args=(only,), daemon=True, name="robot_enable")
            self._mode_worker.start()

        return {
            "status":  "enabling",
            "message": "Robot diaktifkan, homing, lalu sequence pose otomatis dimulai",
        }, 200

    def _enable_worker(self, only):
        robot = self.robot
        cancelled = False
        try:
            ok = robot.initialize(should_abort=self._mode_cancel.is_set)
            with self._mode_lock:
                if ok and not self._mode_cancel.is_set():
                    self.session_active = True
                    print("  [ROBOT] Moving to initial pose after enable...")
                    moved = robot.move_to_initial_pose(self.presets)
                else:
                    moved = False

            arrived = moved and robot.wait_until_idle(
                timeout=self.move_timeout, should_abort=lambda: self._stop_requested)
            # Verifikasi current_preset ke posisi FISIK (anti state basi kalau
            # robot sempat digerakkan manual lewat Dobot Studio).
            if arrived:
                robot.sync_current_preset(self.presets)
                print("  [ROBOT] ✓ At initial pose")

            with self._mode_lock:
                if arrived and not self._mode_cancel.is_set():
                    self._active_since = time.monotonic()
                    self.robot_mode = MODE_ACTIVE
                    self._mode_worker = None
                    print("  [SESSION] ✓ Started")
                    # Sequence baru jalan SETELAH homing selesai — kalau dimulai
                    # lebih awal, gerak ke pose 1 bertabrakan dengan gerak homing.
                    self.notify_session_started(only)
                    return
                cancelled = self._mode_cancel.is_set()
                self.session_active = False
                self.robot_mode = MODE_DISABLING if cancelled else MODE_STOPPING
        except Exception as e:
            print(f"  [ROBOT ERROR] Enable: {e}")
            cancelled = self._mode_cancel.is_set()

        if cancelled:
            print("  [ROBOT] Enable dibatalkan — robot dimatikan lagi")
            self._home_and_disable()
        else:
            # Gagal enable: tanpa homing, posisi dan kondisi lengan tidak pasti.
            robot.disable()
            self.session_stopped = True
            self._finish_mode(False, "Robot gagal diaktifkan")

    def request_disable(self):
        """Akhiri sesi: pulang ke pose awal lalu servo off, di thread sendiri."""
        self.session_stopped = False
        if self.dry_run:
            self.session_active = False
            self.stop_session()
            self.robot_mode = MODE_STANDBY
            print("  [SESSION] ✓ Ended (dry-run)")
            return {"status": "disabled", "message": "Dry-run session ended"}, 200

        if not self.robot.connected:
            return {"error": "not connected"}, 503

        with self._mode_lock:
            if self.robot_mode == MODE_ENABLING:
                # Worker enable yang mematikan, supaya tidak ada dua thread yang
                # memerintah lengan.
                self._mode_cancel.set()
                self.session_active = False
                return {"status": "disabling", "message": "Enable dibatalkan, robot dimatikan"}, 200
            if self.robot_mode in (MODE_DISABLING, MODE_STOPPING):
                return {"status": "disabling", "message": "Robot sedang dimatikan"}, 200
            if self.robot_mode == MODE_SELFTEST:
                # Self-test sendiri yang mematikan robot di akhir tes.
                self.session_active = False
                return {"status": "disabling", "message": "Self-test berjalan, robot dimatikan setelah tes"}, 200
            if not self.robot.enabled:
                self.robot_mode  = MODE_STANDBY
                self.robot_error = None
                self.session_active = False
                return {"status": "already_disabled"}, 200
            self.robot_mode = MODE_DISABLING
            self.session_active = False

        # Hentikan sequence & tracking DULU, baru pulang — supaya tidak ada
        # perintah tracking yang menyusul setelah gerak homing dimulai.
        self.stop_session()
        print("  [SESSION] ✓ Ended")

        with self._mode_lock:
            self._mode_worker = threading.Thread(
                target=self._home_and_disable, daemon=True, name="robot_disable")
            self._mode_worker.start()
        return {
            "status":  "disabling",
            "message": "Robot kembali ke initial pose lalu langsung dimatikan",
        }, 200

    def _home_and_disable(self):
        robot = self.robot
        try:
            with self._mode_lock:
                moved = not self._stop_requested and robot.move_to_initial_pose(self.presets)
            if moved:
                print("  [ROBOT] Returning to initial pose before disable...")
                robot.wait_until_idle(timeout=self.move_timeout,
                                      should_abort=lambda: self._stop_requested)
            disabled = robot.disable()
        except Exception as e:
            print(f"  [ROBOT ERROR] Disable: {e}")
            disabled = False
        self._finish_mode(disabled, "Robot gagal dimatikan")

    def _finish_mode(self, ok, error):
        """Worker selesai: kembali ke standby dan catat kalau ada yang gagal."""
        with self._mode_lock:
            self.robot_mode = MODE_STANDBY
            self._mode_worker = None
            if not ok:
                self.robot_error = error
                print(f"  [ROBOT ERROR] {error}")

    def request_stop(self):
        """Emergency stop: gerakan dihentikan lebih dulu, baru sesi dan servo."""
        if self.robot_mode in (MODE_ENABLING, MODE_ACTIVE):
            self.session_stopped = True
        if self.dry_run:
            self.session_active = False
            self.stop_session()
            self.robot_mode = MODE_STANDBY
            return {"status": "stopped", "disabled": True}, 200

        with self._mode_lock:
            self._stop_requested = True
            self._mode_cancel.set()
            self.session_active = False
            self.robot_mode = MODE_STOPPING
            worker = self._mode_worker

        self.sequence.signal_stop()
        if self.tracker:
            self.tracker.stop()
        self.robot.stop()
        self.stop_session()
        disabled = self.robot.disable()

        with self._mode_lock:
            # Worker yang masih jalan memanggil disable sekali lagi lalu _finish_mode.
            if not (worker and worker.is_alive()):
                self.robot_mode = MODE_STANDBY
            if not disabled:
                self.robot_error = "Emergency stop: servo belum mati"

        if not disabled:
            status = 503 if not self.robot.connected else 502
            return {"error": "Emergency stop: servo belum mati", "disabled": False}, status
        return {"status": "stopped", "disabled": True}, 200

    def abort_motion(self, reason):
        """Dipanggil thread sequence saat lengan gagal sampai di pose. Sama seperti
        request_stop, tapi tanpa menunggu thread sequence yang memanggilnya."""
        with self._mode_lock:
            self._stop_requested = True
            self.session_active = False
            self.session_stopped = True
            self.robot_mode = MODE_STOPPING
        disabled = self.dry_run or self.robot.disable()
        with self._mode_lock:
            self.robot_mode = MODE_STANDBY
            self.robot_error = reason if disabled else f"{reason}; servo belum mati"
        print(f"  [ROBOT ERROR] {self.robot_error}")

    def stop_session(self):
        """Hentikan sequence + tracking (dipanggil /robot/disable & shutdown)."""
        self.sequence.stop()
        if self.tracker:
            self.tracker.stop()

    # Alias lama — backend/dashboard masih memanggil /tracking/start|stop.
    def start_tracking(self):
        if self.session_active and self.sequence.state == IDLE:
            self.sequence.start()

    def stop_tracking(self):
        self.stop_session()

    @property
    def tracking_active(self):
        """Dipakai overlay & /detection: deteksi wajah hanya relevan selama sesi
        berjalan dan sequence belum selesai."""
        return self.session_active and self.sequence.state != DONE

    # ─────────────────────────────────────────────────────────────
    #  Manual trigger (jalur admin / dashboard debug)
    # ─────────────────────────────────────────────────────────────
    def trigger_preset(self, preset_num):
        """Gerak satu kali ke preset tanpa sequence — untuk kalibrasi & debug.
        Ditolak selama sequence otomatis sedang jalan supaya tidak rebutan lengan.
        """
        if preset_num not in self.presets:
            return False
        if self.sequence.state in (MOVING, TRACKING, CAPTURING):
            return False

        with self._capture_lock:
            if self._manual_busy:
                return False
            self._manual_busy = True

        def _move():
            try:
                if self.tracker:
                    self.tracker.stop()
                preset = self.presets[preset_num]
                if self.dry_run:
                    self.robot.move_to_joints(preset["joints"], name=preset["name"])
                else:
                    self.robot.move_to_preset(preset_num, self.presets)
                    self.robot.wait_until_idle(timeout=self.config.safety_timeout)
            except Exception as e:
                print(f"  [RUNTIME ERROR] Manual preset: {e}")
            finally:
                self._manual_busy = False

        threading.Thread(target=_move, daemon=True, name=f"manual_preset_{preset_num}").start()
        return True

    # ─────────────────────────────────────────────────────────────
    #  UI accessors
    # ─────────────────────────────────────────────────────────────
    @property
    def fsm_state(self):
        return self.sequence.state

    @property
    def capture_in_progress(self):
        return self.sequence.state in (MOVING, TRACKING, CAPTURING) or self._manual_busy

    @property
    def selected_preset(self):
        return self.sequence.progress()["preset"]

    def sequence_progress(self):
        return self.sequence.progress()

    def stop(self):
        self.running = False
        self.stop_session()
        if self.tracker:
            self.tracker.shutdown()
        if self.detector:
            self.detector.stop()
        if self.robot and not self.dry_run:
            if self.robot.connected and self.robot.enabled:
                print("  [ROBOT] Returning to initial pose before shutdown...")
                self.robot.move_to_initial_pose(self.presets)
                self.robot.wait_until_idle(timeout=self.config.safety_timeout)
            self.robot.disconnect()
