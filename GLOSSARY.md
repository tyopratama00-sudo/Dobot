# Glambot Photo Booth

Booth foto berlengan robot: pelanggan membayar (atau gratis), robot memotret dari beberapa sudut, lalu pelanggan memilih frame, mengedit, mencetak, dan mengunduh fotonya.

## Language

**Pelanggan**:
Orang yang memakai booth dalam satu sesi. Tidak disimpan sebagai data tersendiri: setiap kunjungan berdiri sendiri lewat registrasinya.
_Avoid_: Member, user, akun

**Registrasi**:
Nama dan email yang wajib diisi pelanggan untuk satu sesi, ditambah nomor WhatsApp yang boleh dikosongkan, sebagai jalur cadangan pengiriman foto dan catatan kunjungan. Bukan pembuatan akun, dan registrasi dari sesi berbeda tidak digabung walau emailnya sama.
_Avoid_: Akun, pendaftaran akun, sign up, data member

**Status sesi**:
Tahap yang sedang dijalani satu sesi: **Menunggu bayar** (sesi dibuat, belum lunas), **Lunas** (sudah dibayar atau gratis lewat voucher, belum memotret), **Memotret** (foto pertama sudah diambil), **Selesai** (strip final sudah disusun), dan **Kedaluwarsa** (sesi ditinggalkan sebelum memotret, atau masa simpannya habis dan fotonya dihapus). Sesi yang sudah punya foto hanya bisa Kedaluwarsa karena masa simpannya habis.
_Avoid_: State booth, layar, status transaksi

**Langkah**:
Posisi pelanggan di alur booth dalam satu kunjungan, misalnya Pilih paket, Pilih frame, Memotret, Review, atau Edit. Hanya dikenal booth; satu Status sesi bisa mencakup banyak Langkah (Lunas mencakup Pilih frame dan Siap). Langkah hanya berganti karena keputusan alur: pelanggan menekan sesuatu, pembayaran terkonfirmasi, robot selesai, atau waktu habis. Tahap kecil di dalamnya (robot bergerak, hitung mundur) bukan Langkah. Layar adalah tampilan sebuah Langkah, bukan Langkah itu sendiri.
_Avoid_: State booth, state, layar, Status sesi

**Saran Email**:
Alamat pengganti yang ditawarkan booth saat domain email di registrasi kemungkinan salah ketik dari domain umum (misalnya `gmial.com` → `gmail.com`). Hanya tawaran: pelanggan boleh memakainya, memperbaiki sendiri, atau tetap memakai alamat yang diketik.
_Avoid_: Koreksi otomatis, validasi email

**Keyboard di Layar**:
Keyboard sentuh yang digambar booth untuk mengetik registrasi, Ubah email, dan kode voucher. Toggle admin: saat nonaktif, Keyboard di Layar disembunyikan dan pelanggan mengetik dengan keyboard hardware; saat aktif, keyboard hardware diabaikan. Layar sentuh tetap dipakai untuk semua tombol di kedua mode.
_Avoid_: Mode tanpa touchscreen, versi UI kedua, virtual keyboard

**Email Foto**:
Email yang dikirim ke alamat di registrasi setelah foto sesi siap, berisi link Halaman Hasil dan strip foto final. Dikirim ke setiap registrasi, sudah atau belum scan QR.
_Avoid_: Notifikasi, newsletter, email promo

**Halaman Hasil**:
Halaman tempat pelanggan melihat dan mengunduh strip, GIF, dan foto sesinya; satu per sesi, dituju oleh QR di booth, Email Foto, dan pesan WhatsApp.
_Avoid_: Folder Drive, link Drive, link download, halaman download

**Tema**:
Kelompok frame yang dikelola dan dinyalakan bersama oleh admin, misalnya Natal atau Valentine. Setiap frame masuk tepat satu Tema, dan frame hanya tampil di booth kalau frame itu dan Temanya sama-sama aktif. Pelanggan tidak melihat Tema.
_Avoid_: Kategori, koleksi, musim

**Kategori**:
Sifat sebuah frame menurut ukuran slotnya: **Personal** untuk frame dengan banyak slot kecil, sehingga foto ikut terpotong saat masuk ke slot, dan **Group** untuk frame dengan sedikit slot besar, sehingga foto masuk utuh. Patokannya 1–2 slot untuk Group dan 3 slot atau lebih untuk Personal, tetapi admin yang menentukan Kategori tiap frame. Kategori melekat di frame, terlepas dari Temanya.
_Avoid_: Tema, tipe frame, jenis frame
