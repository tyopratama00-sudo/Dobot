# 07: Ganti mode bayar sebagai kolom tabel

Status: ready-for-agent
Blocked by: 01

**What to build:** Kolom `bolehGantiMode` bernilai true hanya di Registrasi, Pilih paket, dan Bayar gagal. Syarat "permintaan pembayaran sedang berjalan" tetap dicek di `BoothSession`. `canSwitchMode` dan `freeModeOutdated` dihapus dari `payment-mode.ts`, yang sekarang hanya menyisakan `modeChanged` dan `qtyAfterModeSwitch`. Pemakaian `UNPAID_STATES` di `App.tsx` dan `System.tsx` diganti dengan kolom tabel.

- [ ] Tes: admin mengganti mode saat Menunggu bayar tidak mengubah sesi. Saat Pilih paket, mode langsung berganti.
- [ ] Tes: halaman gratis yang ternyata diminta membayar menjatuhkan QR dan mengambil config baru (perilaku `free-mode-payment.test.ts` dipindah ke tes `dispatch`).
- [ ] `scripts/check.sh` lulus.
