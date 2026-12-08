# 01: Tema di database dan booth

**What to build:** Setiap frame masuk tepat satu Tema, dan booth hanya menampilkan frame yang aktif dan Temanya juga aktif. Saat rilis, frame yang sudah ada masuk Tema "Umum" yang aktif, dan 7 frame Natal masuk Tema "Natal & Tahun Baru" yang aktif, jadi booth tidak berubah pada hari rilis. Mematikan Tema (untuk tiket ini cukup lewat SQL) menyembunyikan semua frame di dalamnya dari booth. Status aktif tiap frame tidak berubah, dan angka "frame aktif" di dashboard serta statistik halaman Frame ikut turun. Instalasi baru dan file seed tetap berjalan: seed lama memasukkan frame ke "Umum", dan seed Natal memakai pola seed bertema.

Keputusan (lihat spec):
- Tabel Tema: nama unik tanpa membedakan huruf besar-kecil, status aktif. Frame wajib merujuk satu Tema (ADR 0002). Tema yang masih dirujuk frame tidak bisa dihapus di level database.
- Aturan tampil "frame aktif DAN Tema aktif" ditulis di satu tempat dan dipakai daftar frame booth, dashboard, dan statistik "aktif" di halaman Frame admin.
- Urutan dan bentuk respons daftar frame booth tidak berubah. Tema tidak dikirim ke booth. Penyusunan hasil foto tidak mengecek status aktif.
- Migrasi kompatibilitas di startup, idempoten:
  - buat "Umum" (aktif) dan isi dengan semua frame yang belum punya Tema;
  - buat "Natal & Tahun Baru" (aktif) dan pindahkan 7 frame Natal ke sana (`frame-57ba6140`, `frame-f0b3bb36`, `frame-f470c14d`, `frame-f89f1cc9`, `frame-7d473b12`, `frame-0fc53890`, `frame-a97addaf`), hanya bersamaan dengan pengisian awal Tema, bukan setiap startup;
  - setelah semua frame punya Tema, referensi Tema dibuat wajib.
- `init.sql` membuat "Umum" (aktif) untuk frame default. `seed_frames.sql` dan `seed_frames_2026-11.sql` memasukkan frame ke "Umum" dan membuatnya kalau belum ada.
- Pola seed bertema: seed menyebut nama Temanya dan membuat Tema itu dalam keadaan **nonaktif** kalau belum ada (dicari dengan nama, tanpa membedakan huruf besar-kecil). Status Tema yang sudah ada tidak diubah. `seed_frames_2026-12-natal.sql` diubah ke pola ini, dan Kategorinya diperbaiki dengan aturan 1–2 slot = Group, 3+ = Personal. Penanda `frames_2026_12_natal_v1` tidak diganti.

Spec: `.scratch/frame-tema/spec.md`. Glossary: Tema, Kategori. ADR: `docs/adr/0002-satu-frame-tepat-satu-tema.md`.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Migrasi: frame lama masuk "Umum" yang aktif, dan 7 frame Natal masuk "Natal & Tahun Baru" yang aktif.
- [x] Migrasi: frame Natal yang dipindah ke Tema lain sesudah migrasi tidak ditarik kembali saat restart. Migrasi aman dijalankan ulang.
- [x] Migrasi di database tanpa frame Natal tidak gagal, dan semua frame masuk "Umum".
- [x] Daftar frame booth hanya berisi frame yang aktif dengan Tema aktif. Urutan dan bentuk responsnya tidak berubah.
- [x] Mematikan lalu menyalakan Tema tidak menyalakan frame yang dimatikan sendiri.
- [x] Angka frame aktif di dashboard dan statistik "aktif" di halaman Frame menghitung frame yang tampil di booth.
- [x] Tes file seed (titik uji baru, schema sekali pakai): seed Natal membuat "Natal & Tahun Baru" dalam keadaan nonaktif kalau belum ada dan memasukkan frame-nya ke sana, tidak mengubah status Tema yang sudah ada, dan aman dijalankan ulang.
- [x] `init.sql` lalu `seed_frames.sql`, `seed_frames_2026-11.sql`, dan `seed_frames_2026-12-natal.sql` berjalan tanpa error di database kosong.
- [x] Semua tes memakai `isolatedDB`/`dbtest.Schema`, tidak ada yang memakai `testDB(t)`.

## Comments

- Diselesaikan di branch `feat/frame-tema` (tip `fc44f19`). Tes backend lulus di `photobooth_test`. Kotak yang belum dicentang adalah pengecekan manual di browser.
