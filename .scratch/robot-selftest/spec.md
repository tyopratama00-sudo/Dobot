# Self-test koneksi robot Dobot

Status: ready-for-agent

Hasil sesi grilling 2026-12-29.

## Problem Statement

Layanan Python Dobot saat start hanya membuka koneksi (`Runtime.init_hardware`) tanpa menggerakkan lengan. Kalau koneksi gagal, loop reconnect jalan diam-diam di background. Masalah pada robot (tidak bisa enable, gerak ditolak, macet) baru ketahuan saat sesi pelanggan sudah berjalan dan sudah dibayar. Admin → Perangkat hanya menunjukkan bahwa layanan Python bisa dihubungi (`PingRobot`), bukan kondisi lengan, dan admin tidak punya cara untuk menyambung ulang. Booth juga tidak tahu kondisi robot: `health()` hanya mengecek backend.

## Solution

Layanan Python menjalankan **self-test** saat start, setelah reconnect otomatis, dan atas permintaan admin. Self-test menyambungkan robot, menyalakannya, menggerakkannya ke initial position dengan kecepatan rendah, lalu mematikannya lagi. Hasilnya menjadi status robot yang dibaca backend. Selama self-test sedang berjalan atau gagal, booth menampilkan layar maintenance. Admin → Perangkat menampilkan status dan alasan gagal, serta tombol "Hubungkan ulang robot".

## Keputusan

1. **Pemilik tes**: layanan Python (`dobot/`), karena dia yang memegang lengan. Backend Go dan booth hanya membaca status.
2. **Gerak tanpa pengawasan diterima**: lengan bergerak sendiri saat layanan start. Ini mengganti keputusan lama "start hanya connect" (komentar di `runtime.py:231`). Komentar itu harus diperbarui.
3. **Urutan self-test**: connect → `RequestControl`/`ClearError`/`EnableRobot` (`initialize()`) → set kecepatan tes rendah tetap (konstanta, mis. 20%) → `move_to_initial_pose` → `wait_until_idle` → `DisableRobot` → kecepatan dikembalikan ke setting admin. Kondisi akhir: robot tersambung, disable, di initial position.
4. **Dihitung gagal**: tidak bisa connect; `EnableRobot()` tidak dibalas atau dibalas error; gerak ke initial position ditolak; `wait_until_idle` timeout; preset initial pose tidak ada. ENABLE yang tidak terkonfirmasi (`enable_confirmed=False`, pembacaan `RobotMode()` tidak akurat) hanya **peringatan**, tidak gagal.
5. **Status** `idle | testing | passed | failed`, ditambah `reason` (teks bahasa Indonesia untuk admin), `warning`, `startedAt`, dan `finishedAt`. Status mengikuti kondisi saat ini: kalau koneksi putus setelah lolos, status menjadi `failed` ("Koneksi ke robot terputus").
6. **Pemicu**:
   - saat layanan start;
   - setelah loop reconnect berhasil, otomatis, **hanya kalau tidak ada sesi aktif** (kalau ada sesi, ditunda sampai sesi selesai);
   - dari tombol admin. Kalau robot masih tersambung, socket ditutup lalu dibuka baru sebelum tes.
   - Hanya boleh satu self-test berjalan pada satu waktu. Permintaan saat `testing` → 409. Permintaan saat ada sesi aktif → 409.
7. **Dry run** (`--no-robot`): self-test langsung `passed`.
8. **Booth**: robot menjadi komponen health yang critical. Status `testing` atau `failed`, atau layanan Python tidak bisa dihubungi, berarti `acceptingSessions=false` dan booth menampilkan layar maintenance yang sudah ada dengan pesan umum, tanpa detail teknis.
9. **Admin → Perangkat**: kartu Robot menampilkan status self-test, alasan/peringatan, dan waktu tes terakhir. Tombol "Hubungkan ulang robot" menjalankan self-test yang sama. Tombol nonaktif saat `testing` atau saat ada sesi aktif. Selama `testing`, halaman polling lebih cepat. Tidak ada notifikasi email/WhatsApp.

## Out of scope

- Notifikasi email/WhatsApp ke operator.
- Banner di halaman admin selain Perangkat.
- Mengubah alur gerak sesi (`/robot/enable`, sequence).
