"""

Tracking and the robot session are controlled from the web dashboard / backend
(/tracking/* and /robot/enable|disable). Press Ctrl+C in this console to exit.

CLI:
  python main.py                    # Full mode
  python main.py --no-robot         # Vision only (dry-run robot)
  python main.py --ip 192.168.5.1   # Override Dobot IP
"""

import argparse
import sys
import threading
import time

# Log kita penuh karakter non-ASCII (→ ✓ ⚠ ─). Saat stdout berupa konsol Windows
# itu aman, tapi begitu output di-pipe/redirect Python jatuh ke encoding locale
# (cp1252) dan print jadi MELEMPAR UnicodeEncodeError. Itu berbahaya karena
# load_presets_from_json() membungkus parsing dalam try/except: satu print gagal
# di sana membuat preset diam-diam jatuh ke fallback (4 pose, bukan 10) dan
# sequence berjalan tidak lengkap. Paksa UTF-8 supaya tidak pernah terjadi.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

# ── Block Ctrl+C during slow library loading ────────────────────────────────
print("⏳ Loading libraries, please wait... (do NOT press Ctrl+C)", flush=True)
if sys.platform == "win32":
    import ctypes
    _kernel32 = ctypes.windll.kernel32
    _kernel32.SetConsoleCtrlHandler(None, True)

import json
import urllib.request

from app.config            import load_config
from app.core.runtime      import Runtime, apply_tunables
from app.web               import create_app


def apply_backend_overrides(config, attempts=10, delay=1.5, req_timeout=2.0):
    """Ambil tuning robot (speed/timing) yang diatur admin dari backend Go dan
    terapkan ke config sebelum runtime dibangun.

    Backend & dobot sering start bersamaan; kalau backend belum siap saat dobot
    boot, satu kali coba akan gagal dan config balik ke nilai .env. Karena itu
    kita RETRY sampai backend menjawab, supaya nilai yang diedit admin (dari DB)
    yang benar-benar dipakai. Kalau backend tetap tak terjangkau setelah semua
    percobaan, baru fallback ke .env (jangan sampai startup gagal)."""
    base = (config.backend_url or "").strip().rstrip("/")
    if not base:
        print("  [CONFIG] BACKEND_URL kosong — pakai nilai .env")
        return
    url = base + "/api/robot-settings"

    for i in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(url, timeout=req_timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            print(f"  [CONFIG] Menunggu backend {i}/{attempts} ({url}): {e}")
            if i < attempts:
                time.sleep(delay)
            continue

        changed = apply_tunables(config, data)
        if changed:
            applied = ", ".join(f"{attr}={getattr(config, attr)}" for attr in sorted(changed))
            print(f"  [CONFIG] ✓ Pakai setting admin dari backend: {applied}")
        else:
            print("  [CONFIG] ✓ Setting admin sama dengan .env — tidak ada perubahan")
        return

    print(f"  [CONFIG] ⚠ Backend tak terjangkau setelah {attempts}× — "
          f"SEMENTARA pakai nilai .env (setting admin akan terpasang saat backend hidup & disimpan ulang)")

if sys.platform == "win32":
    _kernel32.SetConsoleCtrlHandler(None, False)
print("✅ Libraries loaded. Starting...", flush=True)


# Event konsol yang berarti proses ini akan dibunuh Windows dalam ~5 detik:
# jendela ditutup (Alt+F4 / tombol X), logoff, shutdown.
_CTRL_CLOSE_EVENTS = {2, 5, 6}
_console_handler = None   # referensi callback ctypes harus tetap hidup


def spawn_parker():
    """Jalankan app.robot.park sebagai proses yang terlepas dari konsol ini,
    supaya tidak ikut mati saat jendela terminal ditutup. Log: logs/park.log."""
    import os
    import subprocess

    here = os.path.dirname(os.path.abspath(__file__))
    log_dir = os.path.join(here, "logs")
    os.makedirs(log_dir, exist_ok=True)
    log = open(os.path.join(log_dir, "park.log"), "a", encoding="utf-8")
    base = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    # Breakaway dulu, kalau terminal memasang job object yang membunuh anaknya;
    # ditolak (job tanpa izin breakaway) → coba tanpa.
    for flags in (base | subprocess.CREATE_BREAKAWAY_FROM_JOB, base):
        try:
            subprocess.Popen(
                [sys.executable, "-m", "app.robot.park"],
                cwd=here, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                creationflags=flags, close_fds=True,
            )
            return
        except OSError:
            continue
    print("  [PARK] ✗ Gagal menjalankan app.robot.park", flush=True)


def install_console_close_handler(runtime):
    """Alt+F4 di terminal: robot jangan ditinggal di preset. Ctrl+C tidak
    disentuh di sini; jalurnya tetap KeyboardInterrupt → runtime.stop()."""
    global _console_handler
    if sys.platform != "win32":
        return
    from ctypes import wintypes

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.DWORD)
    def handler(event):
        if event not in _CTRL_CLOSE_EVENTS:
            return False
        try:
            if runtime.hand_off_to_parker(spawn_parker):
                print("\n  [!] Terminal ditutup — robot dipulangkan oleh app.robot.park "
                      "(log: dobot/logs/park.log)", flush=True)
        except Exception as e:
            print(f"\n  [PARK ERROR] {e}", flush=True)
        return False

    _console_handler = handler
    if not _kernel32.SetConsoleCtrlHandler(handler, True):
        print("  ⚠ Handler tutup-terminal tidak terpasang — Alt+F4 bisa meninggalkan robot di preset")


def main():
    parser = argparse.ArgumentParser(description="Face Detection → Dobot Nova 5")
    parser.add_argument("--no-robot",  action="store_true", help="Vision only, no robot")
    parser.add_argument("--ip",        default=None,        help="Override Dobot IP from .env")
    parser.add_argument("--port",      type=int, default=None, help="Override HTTP port from .env")
    args = parser.parse_args()

    # ── Config ────────────────────────────────────────────────────
    config = load_config()
    if args.ip:
        config.dobot_ip = args.ip
    if args.port:
        config.port = args.port

    # Override tuning (speed/timing) dari admin — sebelum Runtime dibangun agar
    # kecepatan robot terpasang benar saat init_hardware().
    apply_backend_overrides(config)

    print()
    print("═" * 64)
    print("  Nova 5  Face Detection → Dobot   (UNIFIED)")
    print("  Sequence pose 1-10 │ face tracking j5/j6")
    print("═" * 64)
    print()

    # ── Runtime (brain) ──────────────────────────────────────────
    runtime = Runtime(
        config,
        dry_run=args.no_robot,
    )

    readable = [
        f"{i}. {runtime.presets[p]['name']}"
        for i, p in enumerate(runtime.sequence_order, start=1)
    ]
    print(f"  Sequence pose (bersiap {config.sequence_prep_sec:.0f}s + countdown {config.sequence_capture_lead_sec:.0f}s): {', '.join(readable)}")

    # ── Hardware ─────────────────────────────────────────────────
    runtime.init_hardware()
    install_console_close_handler(runtime)

    # ── Detector + face tracker ──────────────────────────────────
    if config.face_detection_enabled:
        from app.detector import FaceDetector  # lazy: skips MediaPipe/cv2 camera when off
        detector = FaceDetector(config, runtime=runtime)
        runtime.attach_detector(detector)
        # Deteksi hanya jalan selama sesi aktif; di luar itu loop kamera tetap
        # berputar untuk sinyal presence layar Home.
        detector.start(active_fn=lambda: runtime.tracking_active)
    else:
        print("  Face detection OFF — preset only (no webcam, no tracking)")

    # ── Web server ───────────────────────────────────────────────
    app = create_app(runtime)

    flask_thread = threading.Thread(
        target=lambda: app.run(
            host=config.host,
            port=config.port,
            threaded=True,
            use_reloader=False,
        ),
        daemon=True,
    )
    flask_thread.start()

    print()
    print("  ✓ Detection auto-started")
    print(f"  ✓ Dashboard → http://{config.host}:{config.port}")
    print()
    print("  [Ctrl+C] to exit")
    print()

    # ── Main loop ────────────────────────────────────────────────
    try:
        while runtime.running:
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\n  [!] Ctrl+C")
    finally:
        runtime.stop()
        time.sleep(0.3)
        print("  ✓ Shutdown complete.")


if __name__ == "__main__":
    main()