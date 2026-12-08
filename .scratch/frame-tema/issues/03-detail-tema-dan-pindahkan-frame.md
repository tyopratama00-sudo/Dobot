# 03: Detail Tema dan pindahkan frame

**What to build:** Dari daftar Tema, admin membuka satu Tema dan melihat semua frame di dalamnya. Admin bisa memilih beberapa frame lalu memindahkannya ke Tema lain sekaligus dengan aksi "Pindahkan ke Tema…". Ini cara merapikan ratusan frame dari "Umum" ke Tema yang lebih tepat.

Keputusan (lihat spec):
- Endpoint detail Tema mengembalikan Tema beserta frame-frame di dalamnya.
- Endpoint pindahkan menerima sekumpulan id frame dan satu Tema tujuan, lalu memindahkan semuanya dalam satu transaksi. Tema tujuan yang tidak ada ditolak. Kalau ada id frame yang tidak dikenal, semuanya ditolak tanpa mengubah apa pun.
- Memindahkan frame tidak mengubah status aktif frame itu. Frame aktif yang dipindah ke Tema nonaktif hilang dari booth.
- Tidak ada drag-and-drop.

Spec: `.scratch/frame-tema/spec.md`. Glossary: Tema.

**Blocked by:** 02 (Halaman Tema di admin)

**Status:** resolved

- [x] Detail Tema mengembalikan semua frame di dalamnya, dan hanya frame itu.
- [x] Memindahkan beberapa frame ke Tema lain mengubah Tema semuanya. Jumlah frame aktif/total kedua Tema ikut berubah.
- [x] Pindah ke Tema yang tidak ada ditolak. Daftar berisi id frame yang tidak dikenal ditolak, dan tidak ada frame yang berpindah.
- [x] Frame aktif yang dipindah ke Tema nonaktif tidak lagi muncul di daftar frame booth. Status aktif frame-nya tetap.
- [ ] Halaman detail Tema dengan kotak pilih dan aksi "Pindahkan ke Tema…" bisa dipakai di admin. Dicek manual di browser.

## Comments

- Diselesaikan di branch `feat/frame-tema` (tip `fc44f19`). Tes backend lulus di `photobooth_test`. Kotak yang belum dicentang adalah pengecekan manual di browser.
