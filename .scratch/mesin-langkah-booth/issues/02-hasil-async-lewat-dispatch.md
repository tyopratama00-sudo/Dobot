# 02: Hasil async masuk lewat dispatch

Status: ready-for-agent
Blocked by: 01

**What to build:** Tidak ada lagi `emit({status})` di luar `BoothSession`. Semua hasil async dikirim sebagai event yang membawa id sesi:
- polling pembayaran: terkonfirmasi, gagal, kedaluwarsa, termasuk lunas yang datang telat;
- voucher gratis;
- compose dan render;
- cetak berhasil atau gagal;
- link galeri siap.

Event dari sesi lama ditolak oleh `BoothSession`, sehingga `alive()` dan `paySeq` dihapus.

- [ ] Satu-satunya tempat yang mengubah Langkah adalah `BoothSession` (cek dengan grep: tidak ada `status:` di patch `emit` di luar tabel).
- [ ] Tes: pembayaran terkonfirmasi, gagal, dan telat terkonfirmasi setelah Bayar gagal (tetap dihormati).
- [ ] Tes: hasil render dan pembayaran dari sesi lama tidak mengubah sesi baru setelah reset.
- [ ] Tes: cetak gagal tetap berlanjut ke QR, dan paket digital saja tidak memanggil cetak.
- [ ] `scripts/check.sh` lulus.
