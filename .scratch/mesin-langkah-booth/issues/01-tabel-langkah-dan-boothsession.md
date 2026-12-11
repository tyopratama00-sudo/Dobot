# 01: Tabel Langkah dan BoothSession untuk perintah pelanggan

Status: ready-for-agent
Blocked by: None

**What to build:** Satu tabel Langkah murni, `(Langkah, event) → { Langkah, efek[] }`, dan satu `BoothSession` dengan `dispatch(event)` dan snapshot. Untuk tiket ini, isi tabel cukup perintah pelanggan yang sekarang ditangani switch `Api.command()`: begin, register, frame, retake, choose_frame, photos, edit_done, back, confirm, auto_complete, finish, cancel, dan retry_payment. `Api.command()` mendelegasikan ke `BoothSession`, sehingga layar dan `flow.ts` tidak berubah. Efek ke backend Go berjalan lewat satu adapter (port backend) yang bisa diganti dengan versi palsu di tes.

Nama Langkah memakai kode status yang sekarang, dan penggabungan baru dilakukan di tiket 03. Kolom `kembali` menggantikan map `BACK`. Event yang ditolak diabaikan dan dicatat di console: `INVALID_TRANSITION` 409 beserta resync-nya dihapus untuk perintah ini. Hasil `dispatch` adalah *berubah*, *sudah di sana*, atau *ditolak*.

Tiket ini juga membuat titik uji baru: tes lewat `dispatch` dengan adapter Go palsu dan jam palsu, yang menjadi jaring pengaman untuk tiket-tiket berikutnya.

Spec: `.scratch/mesin-langkah-booth/spec.md`. ADR: `docs/adr/0005-langkah-booth-satu-tabel.md`. Glossary: Langkah.

- [ ] Tabel dan `BoothSession` ada di `apps/booth`, dan tidak ada `vi.mock` module di tesnya.
- [ ] Tes `dispatch` untuk alur utama: registrasi → paket → (bayar lunas) → frame → retake → pilih foto → edit → pratinjau → konfirmasi, ditambah Kembali di Pilih foto, Edit, dan Pratinjau.
- [ ] Double tap dan tombol basi menghasilkan *sudah di sana* atau *ditolak*, tanpa resync dan tanpa error di layar.
- [ ] Map `BACK` dan switch status di `Api.command()` dihapus.
- [ ] Booth berjalan seperti sebelumnya, dan `scripts/check.sh` lulus.
