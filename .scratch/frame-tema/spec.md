# Tema frame

Status: ready-for-agent

Istilah mengikuti `GLOSSARY.md` (Tema, Kategori). Keputusan "setiap frame masuk tepat satu Tema" dicatat di `docs/adr/0002-satu-frame-tepat-satu-tema.md`.

## Problem Statement

Frame musiman, misalnya 7 frame Natal & Tahun Baru, harus dinyalakan dan dimatikan satu per satu di admin. Padahal yang admin maksud adalah "nyalakan Natal" atau "matikan Natal". Dengan ratusan frame, admin juga tidak punya cara mengelompokkan frame menurut temanya, sehingga sulit melihat frame mana saja yang termasuk satu musim.

Label Kategori (Personal/Group) juga tidak konsisten. Kategori seharusnya mengikuti ukuran slot: Personal untuk banyak slot kecil yang membuat foto terpotong, Group untuk sedikit slot besar yang memuat foto utuh. Kenyataannya beberapa frame 3–6 slot berlabel Group, termasuk frame Natal, karena label diisi manual tanpa panduan.

## Solution

Admin bisa membuat Tema, memasukkan frame ke dalamnya, dan menyalakan atau mematikan Tema sekaligus. Setiap frame masuk tepat satu Tema. Frame tampil di booth hanya kalau frame itu aktif dan Temanya aktif. Status aktif frame tidak berubah saat Temanya dimatikan, jadi menyalakan Tema lagi mengembalikan keadaan sebelumnya. Pelanggan tidak melihat Tema: alur dan urutan frame di booth tidak berubah.

Kategori tetap dipilih admin per frame. Di form upload, isian Kategori langsung terisi dari jumlah slot (1–2 slot = Group, 3 slot atau lebih = Personal). Saat fitur dirilis, Kategori semua frame yang ada diberi label ulang satu kali dengan aturan yang sama.

## User Stories

1. Sebagai admin, saya ingin membuat Tema baru hanya dengan memberi nama, supaya saya bisa mulai mengelompokkan frame musim berikutnya.
2. Sebagai admin, saya ingin Tema baru dalam keadaan nonaktif, supaya saya bisa menyiapkan frame Natal jauh hari tanpa langsung tampil ke pelanggan.
3. Sebagai admin, saya ingin menyalakan satu Tema, supaya semua frame aktif di dalamnya langsung tampil di booth.
4. Sebagai admin, saya ingin mematikan satu Tema, supaya semua frame di dalamnya hilang dari booth sekaligus.
5. Sebagai admin, saya ingin status aktif tiap frame tetap tersimpan saat Temanya dimatikan, supaya frame yang sengaja saya matikan tidak ikut menyala lagi saat Temanya dinyalakan.
6. Sebagai admin, saya ingin melihat daftar Tema beserta status aktif dan jumlah frame aktif/total di masing-masing, supaya saya tahu isi tiap Tema tanpa membukanya.
7. Sebagai admin, saya ingin membuka satu Tema dan melihat semua frame di dalamnya.
8. Sebagai admin, saya ingin memilih beberapa frame lalu memindahkannya ke Tema lain sekaligus, supaya merapikan ratusan frame lama tidak dilakukan satu per satu.
9. Sebagai admin, saya ingin mengganti nama Tema kapan saja, supaya salah ketik atau perubahan nama musim mudah diperbaiki.
10. Sebagai admin, saya ingin ditolak saat membuat atau mengganti nama Tema dengan nama yang sudah dipakai, tanpa membedakan huruf besar dan kecil, supaya tidak ada dua Tema yang tampak sama.
11. Sebagai admin, saya ingin ditolak saat menghapus Tema yang masih berisi frame, dengan pesan berapa frame yang masih ada, supaya tidak ada frame yang hilang atau pindah diam-diam.
12. Sebagai admin, saya ingin bisa menghapus Tema yang sudah kosong.
13. Sebagai admin, saya ingin form upload frame mewajibkan saya memilih Tema, supaya tidak ada frame tanpa Tema.
14. Sebagai admin, saya ingin isian Kategori di form upload langsung terisi dari jumlah slot frame, dan tetap bisa saya ganti.
15. Sebagai admin, saya ingin bisa mengganti Tema sebuah frame dari form edit frame.
16. Sebagai admin, saya ingin daftar frame menampilkan kolom Tema dan bisa difilter per Tema.
17. Sebagai admin, saya ingin frame yang aktif tapi Temanya nonaktif ditandai "Aktif · Tema nonaktif" dengan warna redup di daftar frame, supaya saya tidak bingung kenapa frame "aktif" tidak muncul di booth.
18. Sebagai admin, saya ingin filter status "Aktif" di daftar frame tetap menyaring berdasarkan status frame itu sendiri.
19. Sebagai admin, saya ingin filter Kategori tetap tersedia, supaya saya bisa menyaring misalnya frame Group di Tema Natal.
20. Sebagai admin, saya ingin angka "frame aktif" di dashboard dan di halaman Frame menghitung frame yang benar-benar tampil di booth.
21. Sebagai admin, saya ingin semua frame yang sudah ada otomatis masuk Tema "Umum" yang aktif saat fitur dirilis, supaya booth tidak berubah pada hari rilis.
22. Sebagai admin, saya ingin 7 frame Natal & Tahun Baru otomatis masuk Tema "Natal & Tahun Baru" yang aktif saat rilis.
23. Sebagai admin, saya ingin Kategori semua frame lama diberi label ulang satu kali sesuai jumlah slot, supaya label yang salah selama ini langsung beres.
24. Sebagai admin, saya ingin Kategori yang saya ubah setelah rilis tidak ditimpa lagi saat server restart.
25. Sebagai admin, saya ingin seed frame musim berikutnya membuat Temanya sendiri dalam keadaan nonaktif, supaya frame baru tidak tampil sebelum saya siap.
26. Sebagai pelanggan, saya ingin layar Pilih Frame tetap seperti sekarang, yaitu pilih jumlah foto lalu pilih desain, dengan urutan frame yang sama.
27. Sebagai pelanggan, saya tidak ingin melihat frame dari Tema yang sedang dimatikan.
28. Sebagai pelanggan yang sudah memilih frame, saya ingin sesi saya tetap selesai dengan frame itu walaupun admin mematikan Temanya di tengah sesi.
29. Sebagai developer, saya ingin aturan "frame tampil kalau frame dan Temanya aktif" ditulis di satu tempat, supaya daftar booth, dashboard, dan statistik admin tidak berbeda hasil.

## Implementation Decisions

- **Skema.** Tabel Tema baru berisi id, nama, status aktif, dan waktu dibuat/diubah. Nama unik tanpa membedakan huruf besar-kecil. Frame mendapat referensi wajib ke satu Tema (tidak boleh kosong, sesuai ADR 0002). Tema tidak bisa dihapus selama masih dirujuk frame: dijaga oleh foreign key yang menolak penghapusan, dan juga dicek di handler supaya pesan kesalahannya jelas.
- **Aturan tampil di booth** adalah satu syarat bersama: frame aktif DAN Tema aktif. Syarat ini dipakai daftar frame booth, angka "frame aktif" di dashboard, dan statistik "aktif" di halaman Frame admin. Ketiganya memakai satu definisi, bukan salinan query.
- **Urutan frame di booth tidak berubah.** Tetap urut `sort_order` lalu nama. Tema tidak memengaruhi urutan. Bentuk respons daftar frame booth tidak berubah, dan Tema tidak dikirim ke booth.
- **Proses penyusunan hasil foto tidak mengecek status aktif frame maupun Tema**, sama seperti sekarang. Sesi yang sedang berjalan tetap selesai dengan frame pilihannya.
- **Migrasi saat rilis** dijalankan oleh migrasi kompatibilitas yang sudah ada di startup backend. Harus idempoten, sama seperti migrasi kompatibilitas lain:
  - Buat tabel Tema dan kolom referensi Tema di frame.
  - Buat Tema "Umum" (aktif) kalau belum ada, lalu masukkan semua frame yang belum punya Tema ke sana.
  - Buat Tema "Natal & Tahun Baru" (aktif) kalau belum ada, lalu pindahkan 7 frame Natal ke sana: `frame-57ba6140`, `frame-f0b3bb36`, `frame-f470c14d`, `frame-f89f1cc9`, `frame-7d473b12`, `frame-0fc53890`, `frame-a97addaf`. Pemindahan ini hanya berjalan bersamaan dengan pengisian awal Tema, bukan di setiap startup, supaya frame yang kemudian dipindah admin tidak ditarik kembali. Di database yang belum menjalankan seed Natal, tidak ada yang dipindah.
  - Setelah semua frame punya Tema, kolom referensi Tema dibuat wajib.
  - **Label ulang Kategori** dengan aturan 1–2 slot = Group, 3+ slot = Personal, untuk semua frame yang ada. Dijalankan **satu kali** per database dan dijaga penanda sekali-jalan (tabel `seed_flags` yang sudah dipakai seed frame), supaya Kategori yang diubah admin setelah rilis tidak ditimpa saat restart.
- **Instalasi baru.** `init.sql` membuat Tema "Umum" (aktif) dan memasukkan frame default ke Tema itu. `seed_frames.sql` dan `seed_frames_2026-11.sql` memasukkan frame-nya ke "Umum", dan membuat Tema itu kalau belum ada.
- **Seed frame bertema.** File seed menyebut nama Temanya, membuat Tema itu dalam keadaan **nonaktif** kalau belum ada (dicari berdasarkan nama, tanpa membedakan huruf besar-kecil), lalu memasukkan frame-nya ke Tema itu. Tema yang sudah ada tidak diubah status aktifnya. `seed_frames_2026-12-natal.sql` diperbarui dengan pola ini, dan label Kategorinya diperbaiki sesuai aturan jumlah slot. Penanda `frames_2026_12_natal_v1` tidak diganti: di database yang sudah menjalankannya, migrasi yang memindahkan frame Natal ke Temanya.
- **Kategori.** Nilainya tetap `Personal` atau `Group`, disimpan di frame, dan dipilih admin. Form upload mengisi nilai awal dari jumlah slot (1–2 = Group, 3+ = Personal), lalu ikut berubah saat jumlah slot berubah, selama admin belum memilih sendiri. Backend tidak menghitung ulang Kategori yang dikirim admin.
- **API admin Tema** (di bawah `/api/admin`, mengikuti gaya handler admin yang ada):
  - daftar Tema dengan status aktif, jumlah frame total, dan jumlah frame aktif;
  - detail satu Tema beserta frame-frame di dalamnya;
  - buat Tema (nama saja; nama kosong atau sudah dipakai ditolak);
  - ubah Tema (ganti nama dan/atau status aktif);
  - hapus Tema (ditolak dengan pesan berisi jumlah frame kalau masih berisi frame);
  - pindahkan sekumpulan frame ke satu Tema dalam satu transaksi. Tema tujuan yang tidak ada ditolak, dan id frame yang tidak dikenal ditolak tanpa mengubah apa pun.
- **API admin frame.**
  - Daftar frame menyertakan Tema tiap frame (id, nama, status aktif) dan menerima filter Tema.
  - Filter status tetap berdasarkan status frame sendiri.
  - Upload frame mewajibkan Tema yang ada; tanpa Tema atau dengan Tema yang tidak dikenal ditolak.
  - Edit frame boleh mengganti Tema.
  - Pengurutan berdasarkan kolom Tema tersedia, sama seperti Kategori.
- **UI admin.**
  - Menu baru "Tema": daftar Tema dengan saklar aktif dan jumlah frame aktif/total, tombol buat Tema, ganti nama, dan hapus.
  - Halaman detail Tema: daftar frame dengan kotak pilih dan aksi "Pindahkan ke Tema…".
  - Halaman Frame: kolom dan filter Tema, isian Tema wajib di form tambah/edit, dan label status "Aktif · Tema nonaktif" yang diredupkan untuk frame aktif yang Temanya nonaktif.

## Testing Decisions

Tes yang baik memeriksa perilaku yang terlihat dari luar: respons HTTP dan isi database setelah migrasi atau seed. Tes tidak memeriksa bentuk query atau fungsi internal. Semua tes backend memakai schema sekali pakai di `photobooth_test` lewat `dbtest.Schema`, dan **tidak boleh** memakai `testDB(t)`, yang mengakses database booth asli.

- **API backend (titik uji utama).** Memanggil handler langsung lewat `httptest` dengan `isolatedDB(t)`. Contoh pola yang sudah ada: `frame_order_test.go`. Mencakup:
  - daftar frame booth hanya berisi frame yang aktif dengan Tema aktif;
  - menyalakan Tema lagi tidak menyalakan frame yang dimatikan sendiri;
  - semua endpoint Tema: nama unik tanpa membedakan huruf besar-kecil, hapus ditolak kalau masih berisi frame, pindahkan sekaligus dengan id tidak dikenal ditolak tanpa perubahan, jumlah frame aktif/total;
  - upload frame tanpa Tema ditolak;
  - daftar frame admin menyertakan Tema dan menerima filter Tema;
  - angka frame aktif di dashboard dan statistik Frame mengikuti aturan tampil.
- **Migrasi.** Di paket `database` dengan pola `freshDB`/`restart`. Contoh pola: `migrations_r2_test.go`. Mencakup:
  - frame lama masuk "Umum" yang aktif;
  - frame Natal masuk "Natal & Tahun Baru" yang aktif;
  - label ulang Kategori mengikuti jumlah slot;
  - Kategori yang diubah sesudah migrasi tidak ditimpa saat restart;
  - frame yang dipindah admin tidak ditarik kembali saat restart;
  - migrasi aman dijalankan ulang.
- **File seed (titik uji baru).** Satu tes yang menjalankan file seed SQL terhadap schema sekali pakai. Mencakup:
  - seed Natal membuat Tema nonaktif kalau belum ada, lalu memasukkan frame ke Tema itu;
  - seed tidak mengubah status aktif Tema yang sudah ada;
  - seed aman dijalankan ulang.
  Belum ada contoh tes seperti ini di repo. Tes ini dibuat karena seed frame akan terus ditambah tiap musim.
- **UI admin.** Tidak ada tes komponen atau e2e untuk halaman admin frame. Halaman Tema dan perubahan halaman Frame dicek manual di browser.

## Out of Scope

- Jadwal otomatis Tema berdasarkan tanggal. Bisa ditambahkan nanti sebagai syarat tambahan pada aturan tampil.
- Menampilkan Tema ke pelanggan di booth, misalnya sebagai tab atau filter.
- Mengubah urutan frame di booth berdasarkan Tema.
- Frame yang masuk lebih dari satu Tema (ADR 0002).
- Kategori yang dihitung otomatis terus-menerus. Setelah label ulang saat rilis, Kategori dipilih admin.
- Memakai Kategori di booth.
- Drag-and-drop frame antar-Tema.

## Further Notes

- Tema "Umum" dan "Natal & Tahun Baru" hanya titik awal saat rilis. Keduanya Tema biasa tanpa perlakuan khusus, dan admin bebas mengganti nama, merapikan isi, atau menghapusnya setelah kosong.
- Komentar lama di migrasi kompatibilitas menyebut Personal sebagai "1-4 orang". Definisi itu tidak berlaku lagi; yang berlaku adalah definisi di `GLOSSARY.md`.
- Kategori sesi (`sessions.category`) adalah kolom terpisah milik sesi dan tidak disentuh spec ini.
