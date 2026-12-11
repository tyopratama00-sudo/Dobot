# 03: Menyusun hasil sebagai satu Langkah

Status: ready-for-agent
Blocked by: 02

**What to build:** `RENDERING`, `PRINTING`, `PRINT_SUCCESS`, dan `PRINT_FAILED` digabung menjadi satu Langkah, Menyusun hasil (`COMPOSING`), dengan `print.status` sebagai data.
- Penahanan layar cetak 6,5 detik setelah cetak gagal menjadi efek dengan jeda sebelum event hasil siap, sehingga `holdPrintUntil` dihapus.
- Paket tanpa cetak (`quantity === 0`) menampilkan layar QR selama Langkah ini, sehingga `output-screen.ts` dan tesnya dihapus.
- Snapshot menyimpan penanda bahwa strip sudah terkirim ke Go.
- `saatRestart` untuk Menyusun hasil: kalau strip belum terkirim, ke Pratinjau. Kalau sudah terkirim, langsung ke QR tanpa mencetak ulang (ADR 0005).

- [ ] Tes restart di Menyusun hasil sebelum strip terkirim: kembali ke Pratinjau.
- [ ] Tes restart sesudah strip terkirim: langsung ke QR, dan adapter tidak menerima panggilan cetak kedua.
- [ ] Tes: cetak gagal menahan layar cetak sebelum QR, dan paket digital langsung menampilkan layar QR.
- [ ] `holdPrintUntil` dan `output-screen.ts` dihapus, dan `scripts/check.sh` lulus.
