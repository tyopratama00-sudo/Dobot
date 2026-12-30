# 02: Backend meneruskan self-test, booth diblokir saat robot tidak siap

**What to build:** Backend Go meneruskan `GET`/`POST /robot/selftest` ke layanan Python (endpoint admin untuk keduanya). Probe robot di `/api/admin/devices` memakai status self-test, bukan hanya ping. Health booth ditambah komponen `robot` (critical): `testing`, `failed`, atau layanan Python tidak bisa dihubungi → `acceptingSessions=false`, dan booth menampilkan layar maintenance yang sudah ada.

Spec: `.scratch/robot-selftest/spec.md` (keputusan 8).

**Blocked by:** 01

**Status:** resolved — belum di-commit; perlu dicoba di robot asli

- [x] Tes Go: proxy status/trigger, termasuk 409 diteruskan apa adanya dan layanan Python mati → `failed` dengan alasan "Layanan robot tidak terjangkau".
- [x] Tes Go: health/devices melaporkan robot tidak siap saat `testing`/`failed`. (Diuji lewat `RobotSelfTest.Ready()`; `probeRobot` sendiri belum punya tes handler.)
- [x] Tes frontend: booth `health()` → `acceptingSessions=false` saat robot tidak siap, `true` saat `passed`.

## Comments
