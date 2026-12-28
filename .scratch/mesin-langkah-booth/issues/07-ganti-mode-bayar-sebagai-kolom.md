# 07: Ganti mode bayar sebagai kolom tabel

Status: done
Blocked by: 01

**What to build:** Kolom `bolehGantiMode` bernilai true hanya di Registrasi, Pilih paket, dan Bayar gagal. Syarat "permintaan pembayaran sedang berjalan" tetap dicek di `BoothSession`. `canSwitchMode` dan `freeModeOutdated` dihapus dari `payment-mode.ts`, yang sekarang hanya menyisakan `modeChanged` dan `qtyAfterModeSwitch`. Pemakaian `UNPAID_STATES` di `App.tsx` dan `System.tsx` diganti dengan kolom tabel.

- [x] Tes: admin mengganti mode saat Menunggu bayar tidak mengubah sesi. Saat Pilih paket, mode langsung berganti.
- [x] Tes: halaman gratis yang ternyata diminta membayar menjatuhkan QR dan mengambil config baru (perilaku `free-mode-payment.test.ts` dipindah ke tes `dispatch`).
- [x] `scripts/check.sh` lulus.

## Comments

- Kolom di kode bernama `switchMode` (= `bolehGantiMode`), ditambah kolom `unpaid` (Registrasi, Pilih paket, Menunggu bayar, Bayar gagal) yang menggantikan `UNPAID_STATES` di `App.tsx` dan `System.tsx`. Admin mengirim event `switch_mode`; permintaan pembayaran yang sedang berjalan dihitung lewat `BoothSession.paymentRequest`.
- Perubahan perilaku: Registrasi kini boleh ganti mode (sesuai spec); dulu `canSwitchMode` menolaknya.
- `isFreeMode` tetap di `payment-mode.ts` karena masih dipakai `App.tsx`.
- Halaman gratis yang diminta membayar kini ditangani tabel (`payment_created` dengan `freeMode`) lewat efek `configOutdated`; akibatnya `Api.abandonPayment` dan event `abandon_payment` tidak dipakai lagi dan bisa dihapus.
- Tes `syncMode` lain di `free-mode-payment.test.ts` (config jatuh ke default, Keyboard di Layar, qty) ikut terhapus bersama file itu; `modeChanged`/`qtyAfterModeSwitch` tetap dites di `payment-mode.test.ts`.
