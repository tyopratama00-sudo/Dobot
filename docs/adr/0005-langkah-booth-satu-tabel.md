# Langkah booth lewat satu tabel di booth, terpisah dari Status sesi

Aturan alur booth dulu tersebar di tujuh module: Langkah berikutnya, tujuan tombol Kembali, timeout, layar, Langkah setelah restart, dan kapan mode bayar boleh berganti. `packages/shared/src/fsm.ts` disebut "shared", tetapi booth tidak memakainya dan urutannya sudah salah. Hasil async seperti render, cetak, dan pembayaran mengubah Langkah langsung tanpa lewat aturan apa pun. Kami memutuskan semua perubahan Langkah lewat satu tabel di `apps/booth`. Setiap baris memuat Langkah tujuan per event, efek yang dijalankan, Langkah saat restart, event saat timeout, tujuan Kembali, dan apakah mode bayar boleh berganti. Tabelnya murni: `(Langkah, event) → { Langkah, efek[] }`. Satu `BoothSession` menyimpan snapshot di satu kunci localStorage dan menjalankan efek lewat adapter ke backend Go. Hasil efek kembali sebagai event yang membawa id sesi, sehingga hasil milik sesi lama ditolak. Hasil `dispatch` selalu *berubah*, *sudah di sana*, atau *ditolak* (seperti ADR 0004). Event yang ditolak diabaikan.

Langkah bukan Status sesi. Backend Go tetap pemilik Status sesi (ADR 0004). Booth hanya memicu transisinya sebagai efek, misalnya Memotret saat frame dipilih dan Kedaluwarsa saat pelanggan meninggalkan sesi yang belum dibayar.

## Konsekuensi

- Langkah pindah lebih dulu, baru efeknya berjalan. Kegagalan efek, misalnya robot belum siap, menjadi event yang mengembalikan pelanggan ke Langkah sebelumnya. Satu-satunya pengecualian adalah lewati sudut: Langkah tetap di Memotret sampai foto terkumpul, karena Review tanpa foto adalah error.
- Restart setelah strip terkirim ke Go langsung menuju QR tanpa mencetak ulang. Lebih baik satu cetakan hilang, yang bisa dicetak ulang staf dari admin, daripada strip tercetak dua kali.
- Tahap kecil saat memotret dan proses render/cetak adalah data di dalam Langkah, bukan Langkah sendiri. Jumlahnya turun dari 31 state menjadi 18 Langkah.
- Robot hanya mengamati dan melaporkan. Port robot mengirim event kecil (pose berganti, rana siap, foto tiba, urutan selesai), dan `BoothSession` menulis fase memotret ke snapshot lewat tabel. Batas waktu Memotret dan Retake adalah kolom tabel, sama seperti timeout, bukan timer di dalam port.
- Suara masuk Langkah adalah kolom tabel. `BoothSession` memutarnya lewat port suara setiap kali Langkah berubah dan saat restart. Suara tombol ada di baris Langkah yang sama dan diputar saat tombol ditekan.

## Considered Options

- **Memperbaiki `fsm.ts` dan tetap menaruhnya di shared:** ditolak. Selain booth tidak ada konsumen lain. Backend Go punya tabel Status sesi sendiri, dan nama "shared" membuat orang mengira tabel itu dipakai bersama.
- **Langkah baru pindah setelah efek berhasil (perilaku lama):** ditolak. Pelanggan menatap layar yang diam sampai 18 detik selama robot dinyalakan ulang, dan kegagalannya tidak tampak di tabel.
- **Mengulang dari Pratinjau setiap kali restart di tengah output:** ditolak, karena bisa mencetak strip dua kali.
