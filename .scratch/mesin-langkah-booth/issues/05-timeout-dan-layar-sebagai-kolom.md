# 05: Timeout dan layar sebagai kolom tabel

Status: done
Blocked by: 01

**What to build:** Setiap baris tabel punya kolom `saatTimeout` (event yang dikirim kalau pelanggan diam) dan kolom layar. Penghitung waktu halaman tetap di `App.tsx`, tetapi sekarang cukup mengirim event timeout lewat `dispatch`. `timeout-flow.ts` dan tesnya dihapus, switch di `onIdleTimeout` dihapus, dan `currentScreen` membaca layar dari tabel. Pemetaan layar dari `@photobooth/shared` tidak dipakai lagi.

- [x] Tes timeout di setiap Langkah sesuai tabel spec. Belum bayar berarti Batal. Sudah bayar berarti sesi diteruskan: konfirmasi frame, pilih otomatis, selesai edit, konfirmasi, atau Selesai.
- [x] Tes: Registrasi yang timeout mengakhiri kunjungan dan meng-expire sesi Go.
- [x] `timeout-flow.ts` dihapus, dan booth tidak lagi mengimpor `screenForState`.
- [x] `scripts/check.sh` lulus.

## Comments

- Kolomnya `screen` dan `timeout` di `Row` (`booth-session/steps.ts`); event `{ type: 'timeout' }` diterjemahkan tabel menjadi event Langkah itu (`cancel`, `frame`, `photos`, `edit_done`, `confirm`, `finish`). "Kembali ke Welcome" (Selesai, Error, Batal) dibuat sebagai pindah ke `IDLE`, yang di `flow.ts` memanggil `resetToWelcome` seperti Batal. Tiket 04/08 boleh menggantinya kalau `IDLE` dibuang.
- Baris `ERROR` ditambahkan ke tabel. Langkah tanpa baris (state lama yang tidak pernah ditulis booth) tampil sebagai `welcome`.
- `onIdleTimeout` kini hanya menyimpan edit yang tertunda (di Edit) lalu mengirim `timeout`. Animasi robot dan suara yang dulu ikut jalan saat timeout (mis. `rbNav` sebelum frame/edit) tidak lagi diputar; tombol pelanggan tetap memutarnya.
- Layar error lokal (NO_PHOTOS, `clientError`) yang timeout langsung kembali ke Welcome.
- Tes lama `qr-timeout.test.ts` dan tes timeout di `qr-email`/`registration-flow` dihapus; perilakunya kini dites lewat `dispatch` di `session.test.ts`.
