# 03: Admin → Perangkat: status robot dan tombol "Hubungkan ulang robot"

**What to build:** Kartu Robot di `Devices.tsx` menampilkan status self-test (Lolos / Sedang dites / Gagal), alasan dan peringatan, serta waktu tes terakhir. Tombol "Hubungkan ulang robot" memanggil trigger self-test. Tombol nonaktif saat `testing` atau saat ada sesi aktif (dengan keterangan alasannya). Selama `testing`, halaman polling setiap ~2 detik, lalu kembali ke 10 detik.

Spec: `.scratch/robot-selftest/spec.md` (keputusan 9).

**Blocked by:** 02

**Status:** resolved — belum di-commit; perlu dicoba di robot asli

- [x] Status gagal menampilkan alasan dari layanan.
- [x] Tombol memicu self-test, lalu kartu menampilkan "Sedang dites" sampai selesai.
- [x] Respons 409 ditampilkan sebagai pesan, bukan error mentah.

## Comments
