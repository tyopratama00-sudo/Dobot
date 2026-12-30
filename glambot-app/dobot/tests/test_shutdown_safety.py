"""Robot tidak boleh tertinggal menyala di preset saat booth ditutup.

Dua jalan: Chrome ditutup (booth berhenti polling /detection → watchdog) dan
terminal ditutup (main.py menyerahkan homing ke app.robot.park).

Jalankan dari folder dobot:  venv\\Scripts\\python -m unittest discover -s tests -t .
"""
import time
import unittest

from app.core import runtime as runtime_module
from app.core.runtime import Runtime
from app.robot import controller as controller_module
from app.robot.park import park
from app.web import create_app
from tests.test_robot_safety import FakeDobot, boot, make_config, wait_for


class BoothWatchdogTest(unittest.TestCase):
    def setUp(self):
        self._grace = runtime_module.BOOTH_FIRST_POLL_GRACE_SEC
        self._interval = controller_module.RECONNECT_INTERVAL
        runtime_module.BOOTH_FIRST_POLL_GRACE_SEC = 0.6
        controller_module.RECONNECT_INTERVAL = 0.05
        self.fake = FakeDobot()
        cfg = make_config(self.fake.port)
        cfg.booth_watchdog_sec = 0.3
        self.rt = Runtime(cfg)
        self.rt._watchdog_poll = 0.05
        boot(self.rt, self.fake)
        self.client = create_app(self.rt).test_client()

    def tearDown(self):
        self.rt.stop()
        self.fake.close()
        runtime_module.BOOTH_FIRST_POLL_GRACE_SEC = self._grace
        controller_module.RECONNECT_INTERVAL = self._interval

    def enable(self):
        self.client.post("/robot/enable")
        self.assertTrue(wait_for(lambda: self.rt.robot_mode == "active"))

    def test_booth_that_stops_polling_sends_robot_home_and_off(self):
        self.enable()
        self.client.get("/detection")
        moves = self.fake.count("JointMovJ")
        self.assertTrue(wait_for(lambda: self.fake.mode == 4, timeout=5))
        self.assertGreater(self.fake.count("JointMovJ"), moves)  # pulang dulu
        self.assertFalse(self.rt.session_active)
        self.assertTrue(wait_for(lambda: self.rt.robot_mode == "standby"))

    def test_booth_that_keeps_polling_keeps_the_session(self):
        self.enable()
        until = time.time() + 1.2
        while time.time() < until:
            self.client.get("/detection")
            time.sleep(0.05)
        self.assertEqual(self.rt.robot_mode, "active")
        self.assertEqual(self.fake.count("DisableRobot"), 0)

    def test_booth_that_never_polls_gets_the_longer_grace(self):
        self.enable()
        time.sleep(0.4)   # lewat watchdog 0.3s, belum lewat grace 0.6s
        self.assertEqual(self.rt.robot_mode, "active")
        self.assertTrue(wait_for(lambda: self.fake.mode == 4, timeout=5))

    def test_watchdog_off_when_zero(self):
        self.rt.config.booth_watchdog_sec = 0
        self.enable()
        time.sleep(1.0)
        self.assertEqual(self.rt.robot_mode, "active")

    def test_poll_from_an_earlier_session_does_not_count(self):
        self.rt.note_booth_poll()
        time.sleep(0.05)
        self.enable()
        now = time.monotonic()
        self.assertFalse(self.rt.booth_gone(now + 0.4))   # grace, bukan watchdog
        self.assertTrue(self.rt.booth_gone(now + 1.0))


class ParkTest(unittest.TestCase):
    def setUp(self):
        self.fake = FakeDobot()
        self.cfg = make_config(self.fake.port)

    def tearDown(self):
        self.fake.close()

    def test_enabled_robot_goes_home_then_off(self):
        self.fake.mode = 5
        self.assertTrue(park(self.cfg, connect_delay=0.01))
        self.assertEqual(self.fake.count("JointMovJ"), 1)
        self.assertEqual(self.fake.mode, 4)
        cmds = [c.split("(")[0] for c in self.fake.commands]
        self.assertLess(cmds.index("JointMovJ"), cmds.index("DisableRobot"))

    def test_robot_already_off_is_left_alone(self):
        self.assertTrue(park(self.cfg, connect_delay=0.01))
        self.assertEqual(self.fake.count("JointMovJ"), 0)
        self.assertEqual(self.fake.count("DisableRobot"), 0)

    def test_robot_in_error_is_switched_off_without_moving(self):
        self.fake.mode = 9
        self.assertTrue(park(self.cfg, connect_delay=0.01))
        self.assertEqual(self.fake.count("JointMovJ"), 0)
        self.assertEqual(self.fake.mode, 4)

    def test_unreachable_robot_reports_failure(self):
        self.fake.close()
        self.assertFalse(park(self.cfg, connect_delay=0.01))


class TerminalCloseTest(unittest.TestCase):
    def setUp(self):
        self._interval = controller_module.RECONNECT_INTERVAL
        controller_module.RECONNECT_INTERVAL = 0.05
        self.fake = FakeDobot()
        self.cfg = make_config(self.fake.port)
        self.rt = Runtime(self.cfg)
        boot(self.rt, self.fake)
        self.client = create_app(self.rt).test_client()

    def tearDown(self):
        self.rt.stop()
        self.fake.close()
        controller_module.RECONNECT_INTERVAL = self._interval

    def test_hand_off_leaves_the_arm_to_the_parker(self):
        self.client.post("/robot/enable")
        self.assertTrue(wait_for(lambda: self.rt.robot_mode == "active"))
        spawned = []
        self.assertTrue(self.rt.hand_off_to_parker(lambda: spawned.append(True)))
        self.assertEqual(spawned, [True])
        self.assertFalse(self.rt.robot.connected)
        time.sleep(0.3)   # sambung ulang otomatis akan mengirim DisableRobot
        self.assertEqual(self.fake.count("DisableRobot"), 0)
        self.assertEqual(self.fake.mode, 5)

        moves = self.fake.count("JointMovJ")
        self.assertTrue(park(self.cfg, connect_delay=0.01))
        self.assertGreater(self.fake.count("JointMovJ"), moves)
        self.assertEqual(self.fake.mode, 4)

    def test_no_parker_in_dry_run(self):
        rt = Runtime(self.cfg, dry_run=True)
        rt.init_hardware()
        try:
            self.assertFalse(rt.hand_off_to_parker(lambda: self.fail("spawned")))
        finally:
            rt.stop()


if __name__ == "__main__":
    unittest.main()
