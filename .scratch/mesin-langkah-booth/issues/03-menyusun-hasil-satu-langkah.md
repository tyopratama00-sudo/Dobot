# 03: Menyusun hasil sebagai satu Langkah

Status: done
Blocked by: 02

**What to build:** `RENDERING`, `PRINTING`, `PRINT_SUCCESS`, dan `PRINT_FAILED` digabung menjadi satu Langkah, Menyusun hasil (`COMPOSING`), dengan `print.status` sebagai data.
- Penahanan layar cetak 6,5 detik setelah cetak gagal menjadi efek dengan jeda sebelum event hasil siap, sehingga `holdPrintUntil` dihapus.
- Paket tanpa cetak (`quantity === 0`) menampilkan layar QR selama Langkah ini, sehingga `output-screen.ts` dan tesnya dihapus.
- Snapshot menyimpan penanda bahwa strip sudah terkirim ke Go.
- `saatRestart` untuk Menyusun hasil: kalau strip belum terkirim, ke Pratinjau. Kalau sudah terkirim, langsung ke QR tanpa mencetak ulang (ADR 0005).

- [x] Tes restart di Menyusun hasil sebelum strip terkirim: kembali ke Pratinjau.
- [x] Tes restart sesudah strip terkirim: langsung ke QR, dan adapter tidak menerima panggilan cetak kedua.
- [x] Tes: cetak gagal menahan layar cetak sebelum QR, dan paket digital langsung menampilkan layar QR.
- [x] `holdPrintUntil` dan `output-screen.ts` dihapus, dan `scripts/check.sh` lulus.

## Comments

- Nama lama (`RENDERING` → Pratinjau; `PRINTING`, `PRINT_SUCCESS`, `PRINT_FAILED` → strip sudah terkirim, jadi QR) diterjemahkan sementara di constructor `Api`, karena tiket ini menghapus nama-nama itu. Tiket 04 memindahkannya ke loader `BoothSession` dan menambahkan tesnya.
- Kolom `restart` baru diisi untuk Menyusun hasil; aturan restart lain masih di constructor `Api` sampai tiket 04.
