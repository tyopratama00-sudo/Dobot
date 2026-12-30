# 01: Self-test di layanan Python Dobot

**What to build:** Self-test robot di `dobot/` sesuai keputusan 3–7 di spec: state machine status, `GET /robot/selftest` (status) dan `POST /robot/selftest` (tutup socket, connect baru, lalu jalankan tes; 202 saat mulai, 409 kalau sedang `testing` atau ada sesi aktif). Dijalankan saat start (menggantikan "hanya connect" di `Runtime.init_hardware`) dan otomatis setelah `_reconnect_loop` berhasil, kalau tidak ada sesi aktif. Putus koneksi setelah lolos → `failed`.

Spec: `.scratch/robot-selftest/spec.md`.

**Blocked by:** None (can start immediately)

**Status:** resolved — belum di-commit; perlu dicoba di robot asli

- [x] Tes Python: urutan perintah self-test (enable → kecepatan tes → initial pose → tunggu diam → disable → kecepatan admin) dengan controller palsu.
- [x] Tes Python: connect gagal, EnableRobot error, gerak ditolak, dan timeout masing-masing → `failed` dengan alasan berbeda. ENABLE tidak terkonfirmasi → `passed` + `warning`.
- [x] Tes Python: `POST` saat `testing` atau saat sesi aktif → 409. Dry run → `passed`.
- [x] Tes Python: koneksi putus setelah `passed` → `failed`. Reconnect tanpa sesi aktif → self-test jalan otomatis. Dengan sesi aktif → ditunda.

## Comments
