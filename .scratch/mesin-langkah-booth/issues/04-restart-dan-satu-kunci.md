# 04: Restart lewat tabel dan satu kunci localStorage

Status: done
Blocked by: 03

**What to build:** Setiap baris tabel punya kolom `saatRestart`, yang menggantikan ternary di constructor `Api`. Contohnya: Memotret → Siap, Retake → Review, Registrasi yang sudah dibayar → Lunas, dan Menunggu bayar tetap di tempat sambil polling dilanjutkan. Hanya `BoothSession` yang menulis `pb.glambot`. `pb.session`, `saveSession`, `loadSaved`, dan `clearSaved` dihapus, dan `recover()` disederhanakan karena snapshot sudah berada di proses yang sama.

Loader menerjemahkan nama Langkah lama satu kali (misalnya `PRINTING` → Menyusun hasil). Nama yang tidak dikenal diperlakukan begini: sesi yang belum dibayar kembali ke Welcome dan sesi Go-nya di-expire, sedangkan sesi yang sudah dibayar kembali ke Pilih frame. Kunci `pb.session` yang tertinggal di booth dihapus saat boot.

- [x] Tes restart untuk setiap Langkah di tabel spec.
- [x] Tes snapshot lama: nama lama diterjemahkan, nama tidak dikenal mengikuti aturan sudah atau belum dibayar.
- [x] Hanya `pb.glambot` yang ditulis, dan `pb.session` dihapus saat boot.
- [ ] `scripts/check.sh` lulus. Cek manual: refresh browser di tengah Memotret, Edit, dan Menunggu bayar.

## Comments

- `scripts/check.sh` lulus. Cek manual di browser (refresh di tengah Memotret, Edit, dan Menunggu bayar) belum dilakukan, jadi kotak terakhir dibiarkan kosong.
- Kolomnya tetap bernama `restart` (nama dari tiket 03, dengan doc "Saat restart"), bukan `saatRestart`, supaya tidak bentrok dengan tiket paralel. Kembali ke Welcome ditulis sebagai `{ to: 'WELCOME' }`. Selesai, Error, dan Batal kembali ke Welcome, sedangkan Retake → Review mematikan robot lewat efek `disableRobot` (port Go baru).
- Nama yang tidak dikenal adalah status tanpa baris di tabel, termasuk `IDLE`, `RESETTING`, `EXPIRED`, dan `GENERATING_GALLERY`. Status "sudah dibayar" dibaca dari `paidAt`.
