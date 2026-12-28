"""Pulangkan robot ke initial pose lalu servo off, di proses sendiri.

Dijalankan main.py saat jendela terminal ditutup (Alt+F4): Windows membunuh
proses dobot ~5 detik sesudahnya, kurang untuk homing. Proses ini dibuat
terlepas dari konsol, jadi tetap hidup sampai lengan diam dan servo mati.

Bisa juga dijalankan manual dari folder dobot kalau lengan tertinggal menyala:

    venv\\Scripts\\python -m app.robot.park
"""
import sys
import time

from .controller import (
    DobotController, ROBOT_MODE_ENABLE, ROBOT_MODE_RUNNING,
)
from .presets import load_presets_from_json

ROBOT_MODE_DISABLED = 4
CONNECT_ATTEMPTS    = 10
CONNECT_DELAY       = 0.5


def park(config, connect_delay=CONNECT_DELAY):
    """True kalau servo mati di akhir (atau memang sudah mati)."""
    robot = DobotController(
        config.dobot_ip,
        config.dobot_dashboard_port,
        config.dobot_move_port,
        speed_factor=config.robot_speed_factor,
        joint_speed=config.robot_joint_speed,
        joint_acc=config.robot_joint_acc,
        enable_timeout=config.robot_enable_timeout,
    )
    # Tanpa sambung ulang otomatis: yang itu mematikan servo tanpa homing.
    robot._closing = True

    # Proses dobot lama mungkin belum selesai melepas koneksinya.
    for _ in range(CONNECT_ATTEMPTS):
        if robot.connect():
            break
        time.sleep(connect_delay)
    else:
        print("  [PARK] Robot tidak bisa dihubungi — lengan TIDAK dipulangkan")
        return False

    try:
        mode = robot._robot_mode()
        print(f"  [PARK] RobotMode = {mode}")
        if mode == ROBOT_MODE_DISABLED:
            print("  [PARK] Servo sudah mati — tidak ada yang perlu dilakukan")
            return True

        robot.enabled = True
        move_timeout = config.safety_timeout * 3
        if mode in (ROBOT_MODE_ENABLE, ROBOT_MODE_RUNNING):
            # Gerak yang sedang jalan diselesaikan dulu, baru pulang.
            robot.wait_until_idle(timeout=move_timeout)
            _, presets = load_presets_from_json(config.presets_json)
            if robot.move_to_initial_pose(presets):
                robot.wait_until_idle(timeout=move_timeout)
        else:
            # Mode error/pause/lainnya: jangan digerakkan, cukup servo off.
            print("  [PARK] Robot tidak siap bergerak — langsung servo off")

        return robot.disable()
    finally:
        robot.release()


def main():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
        except (AttributeError, ValueError):
            pass
    from app.config import load_config

    print(f"\n=== park {time.strftime('%Y-%m-%d %H:%M:%S')} ===")
    ok = park(load_config())
    print("  [PARK] ✓ Selesai" if ok else "  [PARK] ✗ Servo belum mati — cek robot")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
