# Transisi Status sesi lewat satu tabel aturan

Status sesi dulu diubah di tujuh tempat di backend Go, dan masing-masing punya syarat sendiri. Banyak yang memakai pola baca → cek → tulis, sehingga ada celah di antara cek dan tulis. Lewat celah itu, sesi Kedaluwarsa bisa hidup lagi sebagai Lunas gratis, dan pelanggan yang sudah bayar bisa tertimpa jadi Kedaluwarsa. Selain itu, endpoint publik boleh meng-expire sesi yang sudah punya foto. Karena cleanup hanya memproses sesi yang belum Kedaluwarsa, foto sesi seperti itu tidak pernah dihapus. Kami memutuskan semua perubahan status lewat satu tabel aturan *dari → ke*. Setiap perubahan ditulis sebagai satu `UPDATE ... WHERE status IN (<asal yang sah>)`, sehingga cek dan tulis tidak bisa disela.

| Ke | Dari | Siapa |
|---|---|---|
| Lunas | Menunggu bayar, Kedaluwarsa | Pembayaran QRIS yang dikonfirmasi penyedia |
| Lunas | Menunggu bayar | Jalur gratis (voucher 100%) dan tombol tes pembayaran |
| Memotret | Lunas | Foto pertama (manual, robot, atau booth) |
| Selesai | Lunas, Memotret, Selesai | Compose strip |
| Kedaluwarsa | Menunggu bayar, Lunas | Booth meninggalkan sesi lewat endpoint publik |
| Kedaluwarsa | semua status lain | Cleanup saat masa simpan habis |

Hasil sebuah transisi selalu salah satu dari tiga: *berubah*, *sudah di sana*, atau *ditolak*. Pemanggil yang memutuskan responsnya. Contohnya, webhook yang datang untuk sesi yang sudah Memotret tetap menandai transaksinya lunas dan tetap membalas sukses ke penyedia, tetapi status sesinya tidak diubah.

## Considered Options

- **QRIS yang telat tidak boleh menghidupkan sesi Kedaluwarsa:** ditolak. Uang pelanggan sudah masuk, dan sesi yang Kedaluwarsa sebelum memotret belum punya foto yang terhapus. Jalur gratis tidak mendapat pengecualian ini karena tidak ada uang yang perlu dihormati.
- **Endpoint publik boleh meng-expire dari status apa pun, lalu cleanup yang diubah:** ditolak. Endpoint itu bisa dipanggil siapa saja. Lebih aman kalau sesi yang sudah punya foto hanya bisa berakhir lewat masa simpan, karena jalur itu memang menghapus fotonya.
