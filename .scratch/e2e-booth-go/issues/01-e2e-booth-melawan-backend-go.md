# 01: Tes e2e booth melawan backend Go

Status: needs-triage
Blocked by: None

**What to build:** Tes ujung-ke-ujung yang menjalankan booth (dan mungkin admin) di browser melawan backend Go dengan database tes, untuk alur pelanggan utama: Registrasi, pilih paket, bayar (mode gratis atau voucher), foto, pilih frame, sampai QR Halaman Hasil.

Konteks: Playwright e2e lama (`e2e/`, `scripts/e2e-server.mjs`) dihapus bersama server Node (ADR 0003) karena menguji server itu, bukan Go. Sejak itu booth hanya punya tes unit dengan `vi.mock`.

Pertanyaan terbuka:
- Robot (dobot) dan kamera (digiCamControl) diganti apa saat tes? `glambot-app/tools/webcam_digicam.py` sudah menjadi pengganti digiCamControl dengan webcam.
- Database tes: pakai `photobooth_test` seperti tes Go, atau schema sekali pakai per run?
- Dijalankan di `check.sh`, atau terpisah karena lambat?
- `glambot-app/frontend/prototype/start/check.mjs` masih mengimpor `playwright`, yang tidak lagi terpasang sejak penghapusan ini. Kalau e2e memakai Playwright lagi, skrip itu ikut jalan kembali; kalau tidak, hapus skripnya.
