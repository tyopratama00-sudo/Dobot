# 05: Label ulang Kategori dan isian otomatis di form upload

**What to build:** Saat rilis, Kategori semua frame yang ada diberi label ulang satu kali sesuai jumlah slot: 1–2 slot = Group, 3 slot atau lebih = Personal. Label yang tidak konsisten selama ini, misalnya frame Natal 3–6 slot yang berlabel Group, langsung beres. Setelah itu Kategori sepenuhnya diatur admin, dan pilihannya tidak ditimpa saat server restart. Di form tambah frame, isian Kategori langsung terisi dari jumlah slot, dan admin tetap bisa menggantinya.

Keputusan (lihat spec):
- Kategori tetap `Personal` atau `Group`, disimpan di frame, dan dipilih admin. Backend tidak menghitung ulang Kategori yang dikirim admin.
- Label ulang dijalankan di migrasi kompatibilitas dan dijaga penanda sekali-jalan di tabel `seed_flags`.
- Isian Kategori di form ikut berubah saat jumlah slot berubah, selama admin belum memilih Kategori sendiri.
- Komentar lama di migrasi yang menyebut Personal sebagai "1-4 orang" diperbarui sesuai definisi Kategori di `GLOSSARY.md`.

Spec: `.scratch/frame-tema/spec.md`. Glossary: Kategori.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Migrasi: frame 1–2 slot menjadi Group, dan frame 3+ slot menjadi Personal, apa pun label sebelumnya.
- [x] Kategori yang diubah admin sesudah migrasi tetap sama setelah restart. Label ulang tidak berjalan dua kali.
- [x] Migrasi aman dijalankan ulang.
- [ ] Form tambah frame mengisi Kategori dari jumlah slot dan mengikutinya saat jumlah slot berubah, sampai admin memilih Kategori sendiri. Dicek manual di browser.
- [x] Tes memakai schema sekali pakai, tidak memakai `testDB(t)`.

## Comments

- Tiket 04 juga mengubah form frame di admin. Kalau 04 dan 05 dikerjakan bersamaan, kemungkinan ada konflik merge di file form tersebut.

- Diselesaikan di branch `feat/frame-tema` (tip `fc44f19`). Tes backend lulus di `photobooth_test`. Kotak yang belum dicentang adalah pengecekan manual di browser.
