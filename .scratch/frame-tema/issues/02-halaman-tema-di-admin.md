# 02: Halaman Tema di admin

**What to build:** Admin punya menu "Tema" berisi daftar semua Tema, masing-masing dengan saklar aktif dan jumlah frame aktif/total. Dari halaman ini admin bisa menyalakan atau mematikan Tema (booth langsung mengikuti), membuat Tema baru hanya dengan nama, mengganti nama Tema, dan menghapus Tema yang sudah kosong. Tema baru selalu mulai nonaktif. Menghapus Tema yang masih berisi frame ditolak dengan pesan berapa frame yang masih ada.

Keputusan (lihat spec):
- Endpoint di bawah `/api/admin`, mengikuti gaya handler admin yang ada: daftar Tema (status aktif, jumlah frame total, jumlah frame aktif), buat, ubah (nama dan/atau status aktif), dan hapus.
- Nama kosong ditolak. Nama yang sudah dipakai ditolak, tanpa membedakan huruf besar-kecil, baik saat membuat maupun mengganti nama.
- Hapus dicek di handler supaya pesannya jelas (jumlah frame), dan juga dijaga oleh database (tiket 01).
- "Frame aktif" di daftar Tema berarti frame yang status aktifnya sendiri menyala. Label "aktif/total" menunjukkan isi Tema, terlepas dari status Temanya.

Spec: `.scratch/frame-tema/spec.md`. Glossary: Tema.

**Blocked by:** 01 (Tema di database dan booth)

**Status:** resolved

- [x] Daftar Tema menampilkan nama, status aktif, dan jumlah frame aktif/total tiap Tema.
- [x] Membuat Tema menghasilkan Tema nonaktif tanpa frame. Nama kosong atau yang sudah dipakai (tanpa membedakan huruf besar-kecil) ditolak.
- [x] Mengganti nama ke nama yang dipakai Tema lain ditolak. Mengganti nama tidak memindahkan frame.
- [x] Menyalakan atau mematikan Tema langsung mengubah daftar frame booth, tanpa mengubah status aktif frame-frame di dalamnya.
- [x] Menghapus Tema yang masih berisi frame ditolak dengan pesan berisi jumlah frame. Tema kosong bisa dihapus.
- [ ] Halaman "Tema" di admin bisa dipakai untuk semua hal di atas. Dicek manual di browser.

## Comments

- Diselesaikan di branch `feat/frame-tema` (tip `fc44f19`). Tes backend lulus di `photobooth_test`. Kotak yang belum dicentang adalah pengecekan manual di browser.
