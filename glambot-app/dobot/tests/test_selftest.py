"""Self-test robot: connect → enable → initial position → disable.

Jalankan dari folder dobot:  venv\\Scripts\\python -m unittest discover -s tests -t .
Keputusan: .scratch/robot-selftest/spec.md
"""
import time
import unittest

from app.core.runtime import Runtime
from app.robot import controller as controller_module
from app.web import create_app
from tests.test_robot_safety import FakeDobot, boot, make_config, wait_for


def finished(rt):
    return rt.selftest_status()["status"] in ("passed", "failed")


class SelfTestTest(unittest.TestCase):
    def setUp(self):
        self._interval = controller_module.RECONNECT_INTERVAL
        controller_module.RECONNECT_INTERVAL = 0.05
        self.fake = FakeDobot()
        self.cfg = make_config(self.fake.port)
        self.rt = None

    def tearDown(self):
        if self.rt:
            self.rt.stop()
        self.fake.close()
        controller_module.RECONNECT_INTERVAL = self._interval

    def start(self, fast_heartbeat=False):
        self.rt = Runtime(self.cfg)
        self.rt._watchdog_poll = 0.05
        if fast_heartbeat:
            self.rt._heartbeat_sec = 0.05
        self.client = create_app(self.rt).test_client()
        return self.rt

    def selftest(self):
        return self.client.get("/robot/selftest").get_json()

    def index(self, prefix):
        for i, cmd in enumerate(list(self.fake.commands)):
            if cmd.startswith(prefix):
                return i
        self.fail(f"{prefix} tidak pernah dikirim: {self.fake.commands}")

    # ── Lolos ─────────────────────────────────────────────────────
    def test_boot_runs_selftest_in_order_with_low_speed(self):
        rt = self.start()
        rt.init_hardware()
        self.assertTrue(wait_for(lambda: finished(rt)))
        body = self.selftest()
        self.assertEqual(body["status"], "passed", body)
        self.assertIsNone(body["reason"])
        self.assertIsNotNone(body["finishedAt"])

        enable = self.index("EnableRobot(")
        slow   = self.index("SpeedFactor(20)")
        move   = self.index("JointMovJ(")
        self.assertLess(enable, slow)
        self.assertLess(slow, move)
        after_move = self.fake.commands[move:]
        restore = next(i for i, c in enumerate(after_move) if c == "SpeedFactor(10)")
        disable = next(i for i, c in enumerate(after_move) if c == "DisableRobot()")
        self.assertLess(restore, disable)
        self.assertEqual(self.fake.mode, 4)
        self.assertFalse(rt.robot.enabled)
        self.assertEqual(rt.robot.speed_factor, 10)

    def test_unconfirmed_enable_is_only_a_warning(self):
        self.cfg.robot_enable_timeout = 0.2
        self.fake.enable_delay = 0.4
        rt = self.start()
        rt.init_hardware()
        self.assertTrue(wait_for(lambda: finished(rt)))
        body = self.selftest()
        self.assertEqual(body["status"], "passed", body)
        self.assertIn("ENABLE", body["warning"])

    # ── Gagal ─────────────────────────────────────────────────────
    def assert_fails(self, contains):
        rt = self.start()
        rt.init_hardware()
        self.assertTrue(wait_for(lambda: finished(rt)))
        body = self.selftest()
        self.assertEqual(body["status"], "failed", body)
        self.assertIn(contains, body["reason"])
        self.assertEqual(rt.robot_mode, "standby")
        return body

    def test_enable_rejected_fails(self):
        self.fake.reject.add("EnableRobot")
        self.assert_fails("gagal diaktifkan")
        self.assertEqual(self.fake.count("JointMovJ"), 0)

    def test_move_rejected_fails_and_disables(self):
        self.fake.reject.add("JointMovJ")
        self.assert_fails("menolak gerak")
        self.assertEqual(self.fake.mode, 4)

    def test_move_timeout_fails_and_disables(self):
        self.fake.move_time = 10.0
        self.assert_fails("tidak sampai")
        self.assertEqual(self.fake.mode, 4)

    def test_unreachable_robot_fails_then_retests_after_reconnect(self):
        port = self.fake.port
        self.fake.close()
        rt = self.start()
        rt.init_hardware()
        self.assertTrue(wait_for(lambda: finished(rt)))
        body = self.selftest()
        self.assertEqual(body["status"], "failed")
        self.assertIn("Tidak bisa terhubung", body["reason"])

        self.fake = FakeDobot(port=port)
        self.assertTrue(wait_for(lambda: self.selftest()["status"] == "passed", timeout=10))
        self.assertGreaterEqual(self.fake.count("JointMovJ"), 1)

    # ── Putus setelah lolos ───────────────────────────────────────
    def test_drop_after_pass_reports_failure_then_retests(self):
        rt = self.start(fast_heartbeat=True)
        boot(rt, self.fake)
        rt._on_robot_reconnected = lambda: None   # tahan self-test ulang dulu
        rt.robot.on_reconnected = rt._on_robot_reconnected
        controller_module.RECONNECT_INTERVAL = 0.5
        self.fake.drop_clients()
        self.assertTrue(wait_for(lambda: not rt.robot.connected))
        body = self.selftest()
        self.assertEqual(body["status"], "failed")
        self.assertIn("terputus", body["reason"])

    def test_reconnect_retests_automatically(self):
        rt = self.start(fast_heartbeat=True)
        boot(rt, self.fake)
        self.fake.drop_clients()
        self.assertTrue(wait_for(lambda: self.fake.count("EnableRobot") >= 1, timeout=10))
        self.assertTrue(wait_for(lambda: self.selftest()["status"] == "passed", timeout=10))

    def test_reconnect_during_session_waits_for_session_end(self):
        rt = self.start()
        boot(rt, self.fake)
        rt._notify_backend = lambda path, payload: None
        self.client.post("/robot/enable")
        self.assertTrue(wait_for(lambda: rt.robot_mode == "active"))
        rt._on_robot_reconnected()
        self.assertTrue(rt._selftest_pending)
        time.sleep(0.2)
        self.assertEqual(self.selftest()["status"], "passed")   # belum dites ulang

        self.client.post("/robot/disable")
        self.assertTrue(wait_for(lambda: not rt._selftest_pending))
        self.assertTrue(wait_for(lambda: finished(rt) and rt.robot_mode == "standby", timeout=10))
        self.assertEqual(self.selftest()["status"], "passed")

    # ── Tombol admin ──────────────────────────────────────────────
    def test_post_reopens_socket_and_retests(self):
        rt = self.start()
        boot(rt, self.fake)
        old_sock = rt.robot.dashboard
        res = self.client.post("/robot/selftest")
        self.assertEqual(res.status_code, 202)
        self.assertEqual(res.get_json()["status"], "testing")
        self.assertTrue(wait_for(lambda: finished(rt)))
        self.assertEqual(self.selftest()["status"], "passed")
        self.assertIsNot(rt.robot.dashboard, old_sock)
        self.assertEqual(self.fake.count("EnableRobot"), 1)

    def test_post_while_testing_is_rejected(self):
        self.fake.enable_delay = 0.5
        rt = self.start()
        rt.init_hardware()
        self.assertEqual(self.selftest()["status"], "testing")
        self.assertEqual(self.client.post("/robot/selftest").status_code, 409)
        self.assertEqual(self.client.post("/robot/enable").status_code, 409)
        self.assertTrue(wait_for(lambda: finished(rt)))

    def test_post_during_session_is_rejected(self):
        rt = self.start()
        boot(rt, self.fake)
        rt._notify_backend = lambda path, payload: None
        self.client.post("/robot/enable")
        self.assertTrue(wait_for(lambda: rt.robot_mode == "active"))
        self.assertTrue(self.selftest()["sessionActive"])
        self.assertEqual(self.client.post("/robot/selftest").status_code, 409)

    def test_stop_during_selftest_fails_it(self):
        self.fake.move_time = 10.0
        rt = self.start()
        rt.init_hardware()
        self.assertTrue(wait_for(lambda: self.fake.count("JointMovJ") >= 1))
        self.assertEqual(self.client.post("/robot/stop").status_code, 200)
        self.assertTrue(wait_for(lambda: finished(rt)))
        body = self.selftest()
        self.assertEqual(body["status"], "failed")
        self.assertIn("dihentikan", body["reason"])
        self.assertEqual(rt.robot_mode, "standby")
        self.assertEqual(self.fake.mode, 4)


class DryRunSelfTest(unittest.TestCase):
    def test_dry_run_always_passes(self):
        rt = Runtime(make_config(1), dry_run=True)
        rt.init_hardware()
        client = create_app(rt).test_client()
        try:
            self.assertEqual(client.get("/robot/selftest").get_json()["status"], "passed")
            res = client.post("/robot/selftest")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.get_json()["status"], "passed")
        finally:
            rt.stop()


if __name__ == "__main__":
    unittest.main()
