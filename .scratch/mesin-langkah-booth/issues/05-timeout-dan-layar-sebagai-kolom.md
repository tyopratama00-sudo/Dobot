# 05: Timeout dan layar sebagai kolom tabel

Status: ready-for-agent
Blocked by: 01

**What to build:** Setiap baris tabel punya kolom `saatTimeout` (event yang dikirim kalau pelanggan diam) dan kolom layar. Penghitung waktu halaman tetap di `App.tsx`, tetapi sekarang cukup mengirim event timeout lewat `dispatch`. `timeout-flow.ts` dan tesnya dihapus, switch di `onIdleTimeout` dihapus, dan `currentScreen` membaca layar dari tabel. Pemetaan layar dari `@photobooth/shared` tidak dipakai lagi.

- [ ] Tes timeout di setiap Langkah sesuai tabel spec. Belum bayar berarti Batal. Sudah bayar berarti sesi diteruskan: konfirmasi frame, pilih otomatis, selesai edit, konfirmasi, atau Selesai.
- [ ] Tes: Registrasi yang timeout mengakhiri kunjungan dan meng-expire sesi Go.
- [ ] `timeout-flow.ts` dihapus, dan booth tidak lagi mengimpor `screenForState`.
- [ ] `scripts/check.sh` lulus.
