# 04: Restart lewat tabel dan satu kunci localStorage

Status: ready-for-agent
Blocked by: 03

**What to build:** Setiap baris tabel punya kolom `saatRestart`, yang menggantikan ternary di constructor `Api`. Contohnya: Memotret → Siap, Retake → Review, Registrasi yang sudah dibayar → Lunas, dan Menunggu bayar tetap di tempat sambil polling dilanjutkan. Hanya `BoothSession` yang menulis `pb.glambot`. `pb.session`, `saveSession`, `loadSaved`, dan `clearSaved` dihapus, dan `recover()` disederhanakan karena snapshot sudah berada di proses yang sama.

Loader menerjemahkan nama Langkah lama satu kali (misalnya `PRINTING` → Menyusun hasil). Nama yang tidak dikenal diperlakukan begini: sesi yang belum dibayar kembali ke Welcome dan sesi Go-nya di-expire, sedangkan sesi yang sudah dibayar kembali ke Pilih frame. Kunci `pb.session` yang tertinggal di booth dihapus saat boot.

- [ ] Tes restart untuk setiap Langkah di tabel spec.
- [ ] Tes snapshot lama: nama lama diterjemahkan, nama tidak dikenal mengikuti aturan sudah atau belum dibayar.
- [ ] Hanya `pb.glambot` yang ditulis, dan `pb.session` dihapus saat boot.
- [ ] `scripts/check.sh` lulus. Cek manual: refresh browser di tengah Memotret, Edit, dan Menunggu bayar.
