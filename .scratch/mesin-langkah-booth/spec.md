# Mesin Langkah booth

Status: ready-for-agent

Istilah mengikuti `GLOSSARY.md` (Langkah, Status sesi, Registrasi). Keputusan utama dicatat di `docs/adr/0005-langkah-booth-satu-tabel.md`.

## Problem Statement

Aturan "dari Langkah ini boleh ke mana" di booth tersebar di tujuh module:

- `Api.command()` di `api/client.ts` punya switch sendiri, ditambah map `BACK`.
- `flow.ts` memegang timer, pemilihan timeout, dan percabangan Langkah yang belum dibayar.
- `timeout-flow.ts` dan `output-screen.ts` masing-masing menyimpan sepotong aturan.
- `payment-mode.ts` memegang aturan `canSwitchMode`.
- `store.ts` menentukan layar mana yang tampil.
- `packages/shared/src/fsm.ts` disebut "shared", padahal booth tidak memakai tabelnya dan urutannya sudah salah (Review → pilih frame, padahal booth memilih frame sebelum memotret).

Akibatnya ada tiga masalah. Pertama, hasil async seperti render, cetak, pembayaran, dan lewati sudut memanggil `emit({status})` langsung, tanpa lewat aturan apa pun. Kedua, aturan restart ditulis sebagai satu ternary panjang di constructor dan tidak menangani `PRINT_SUCCESS`/`PRINT_FAILED`, sehingga booth yang restart di Langkah itu macet di layar cetak. Ketiga, ada dua kunci localStorage (`pb.glambot` dan `pb.session`), dan yang kedua hanya sisa dari server Node.

Satu-satunya cara mengetes alur sekarang adalah me-`vi.mock` seluruh module dan merakit objek `api` palsu.

## Solution

Semua perubahan Langkah lewat satu tabel di `apps/booth`. Bentuknya:

- **Tabel murni.** `(Langkah, event) → { Langkah berikutnya, efek[] }`. Setiap baris juga mendeklarasikan `saatRestart`, `saatTimeout`, `kembali`, `bolehGantiMode`, dan layar.
- **`BoothSession`.** Menyimpan snapshot di satu kunci localStorage dan menerima event lewat `dispatch`. Efek dijalankan lewat port: adapter backend Go di awal, port robot dan suara di tiket akhir. Hasil efek kembali sebagai event yang membawa id sesi.
- **Hasil `dispatch`.** Selalu salah satu dari *berubah*, *sudah di sana*, atau *ditolak*. Event yang ditolak diabaikan dan dicatat di console.
- **Layar.** Cukup mengenal `dispatch` dan snapshot.

Perilaku yang dilihat pelanggan tetap sama, kecuali tiga perubahan yang disengaja:
- Saat retake dan setelah bayar, layar langsung berpindah. Kalau robot atau registrasi gagal, pelanggan dikembalikan dengan pesan.
- Restart di tengah output tidak lagi macet dan tidak mencetak dua kali.
- Event telat atau ganda tidak lagi memicu resync.

## Daftar Langkah

18 Langkah. Nama di kode berbahasa Inggris, dan nama Indonesia di bawah ini mengikuti glossary.

| Langkah | Kode lama | Restart → | Timeout → | Kembali → |
|---|---|---|---|---|
| Registrasi | REGISTRATION | tetap (kalau sudah dibayar → Lunas) | Batal | — |
| Pilih paket | SELECT_PRINT | tetap | Batal | — |
| Menunggu bayar | WAITING_PAYMENT | tetap + polling | Batal | — |
| Bayar gagal | PAYMENT_FAILED | tetap | Batal | — |
| Lunas | PAYMENT_SUCCESS | tetap | (4 detik → Pilih frame) | — |
| Pilih frame | FRAME_SELECTION | tetap | konfirmasi frame | — |
| Siap | READY | tetap | — | — |
| Memotret | ROBOT_MOVING | Siap | — (batas paket +1 menit) | — |
| Retake | RETAKE | Review | — (batas 2 menit) | — |
| Review | REVIEW | tetap | ke Pilih foto | — |
| Pilih foto | PHOTO_SELECTION | tetap | pilih otomatis | Review |
| Edit | EDITING | tetap | selesai edit | Pilih foto |
| Pratinjau | FINAL_PREVIEW | tetap | konfirmasi | Edit |
| Menyusun hasil | RENDERING, PRINTING, PRINT_SUCCESS, PRINT_FAILED | Pratinjau kalau strip belum terkirim; QR kalau sudah | — | — |
| QR | QR_READY | tetap | Selesai | — |
| Selesai | FINISHED | Welcome | Welcome | — |
| Error | ERROR | Welcome | Welcome | — |
| Batal | CANCELLED | Welcome | (langsung Welcome) | — |

Ganti mode bayar (gratis, berbayar, atau registrasi) hanya boleh di Registrasi, Pilih paket, dan Bayar gagal, dan hanya selama tidak ada permintaan pembayaran yang sedang berjalan.

## User Stories

1. Sebagai pelanggan, saya ingin alur booth berjalan seperti sekarang: registrasi kalau diaktifkan, pilih paket, bayar atau voucher, pilih frame, memotret, review, pilih foto, edit, pratinjau, cetak, lalu QR.
2. Sebagai pelanggan, saya ingin tombol yang saya tekan dua kali, atau tombol yang sudah basi, tidak merusak alur dan tidak membuat layar berkedip.
3. Sebagai pelanggan yang menekan retake, saya ingin layar langsung pindah ke pemotretan. Kalau robot belum siap, saya ingin kembali ke Review dengan pesan yang jelas, bukan menatap layar diam sampai 18 detik.
4. Sebagai pelanggan yang sudah bayar, saya ingin sesi saya berlanjut setelah booth restart di Langkah mana pun.
5. Sebagai pelanggan, saya ingin strip saya tidak tercetak dua kali walaupun booth restart saat mencetak.
6. Sebagai pelanggan yang diam terlalu lama, saya ingin booth meneruskan sesi saya kalau sudah bayar, dan membatalkan kunjungan kalau belum bayar, sama seperti sekarang.
7. Sebagai staf, saya ingin booth yang restart di tengah output tidak macet di layar cetak.
8. Sebagai staf, saya ingin perubahan mode bayar dari admin tidak memotong pelanggan yang sedang memindai QR atau yang sudah bayar.
9. Sebagai staf, saya ingin booth yang sedang dipakai pelanggan saat versi ini dirilis tetap meneruskan sesi yang tersimpan dengan format lama.
10. Sebagai developer, saya ingin aturan "dari Langkah ini, event ini, ke mana" ada di satu tabel, supaya mengubah alur cukup mengubah satu baris.
11. Sebagai developer, saya ingin mengetes alur lewat `dispatch` dengan adapter palsu dan jam palsu, tanpa `vi.mock` module.
12. Sebagai developer, saya ingin hasil async dari sesi lama tidak bisa mengubah sesi baru.
13. Sebagai developer, saya ingin tidak ada lagi tabel state "shared" yang tidak dipakai siapa pun.

## Implementation Decisions

- **Letak module.** Tabel dan `BoothSession` tinggal di `apps/booth`. `packages/shared/src/fsm.ts` dan tesnya dihapus. Yang masih dipakai booth (`UNPAID_STATES` di App dan System, serta pemetaan layar) digantikan kolom tabel.
- **Langkah dan Status sesi terpisah.** Backend Go tetap pemilik Status sesi (ADR 0004). Booth memicu transisi Status sesi hanya sebagai efek, misalnya `PATCH status shooting` saat frame dipilih dan `expired` saat kunjungan yang belum dibayar ditinggalkan.
- **Tahap kecil di dalam Langkah adalah data, bukan Langkah.** Fase memotret disimpan di `capture.phase`, dan fase output (render, cetak, berhasil, gagal) di `print.status`. Sembilan state yang tidak pernah ditulis booth dibuang.
- **Pindah dulu, baru efek.** Langkah berpindah, lalu efek berjalan. Kalau efeknya gagal, kegagalan itu dikirim sebagai event, misalnya `ROBOT_UNAVAILABLE` di Retake yang mengembalikan pelanggan ke Review dengan pesan. Pengecualiannya lewati sudut: Langkah tetap di Memotret sampai event bahwa foto sudah terkumpul, karena Review tanpa foto adalah error NO_PHOTOS.
- **Menyusun hasil.** Layar `print` ditahan 6,5 detik setelah cetak gagal (pengganti `holdPrintUntil`). Ini dibuat sebagai efek dengan jeda sebelum event hasil siap. Paket tanpa cetak (`quantity === 0`) menampilkan layar QR selama Langkah ini (pengganti `output-screen.ts`). Snapshot menyimpan penanda bahwa strip sudah terkirim ke Go, dan penanda ini dipakai `saatRestart`.
- **Persistensi.** Hanya ada satu kunci, `pb.glambot`, berisi snapshot, goId, orderId, dan registrasi tertunda, dan hanya `BoothSession` yang menulisnya. `pb.session` beserta `saveSession`/`loadSaved` dihapus. Loader menerjemahkan nama Langkah lama satu kali. Nama yang tidak dikenal diperlakukan begini: sesi yang belum dibayar kembali ke Welcome, sedangkan sesi yang sudah dibayar kembali ke Pilih frame.
- **Timeout.** Penghitung waktu halaman tetap di `App.tsx` dan mengirim event timeout. Tabel menentukan apa artinya. `timeout-flow.ts` dan switch di `onIdleTimeout` dihapus.
- **Event yang ditolak.** Kode `INVALID_TRANSITION` 409 dan `resync()` khusus kasus itu dihapus.
- **Loop robot.** `runCapture` tetap menjadi efek "jalankan sesi foto" yang dipanggil dari Siap dan Retake, dan hasilnya dikirim sebagai event. Port robot dan port suara dikerjakan di tiket-tiket akhir (kandidat 7).
- **Nama di kode** berbahasa Inggris, misalnya `BoothStep`, `'composing'`, dan `ROBOT_UNAVAILABLE`.

## Testing Decisions

Tes yang baik memeriksa perilaku lewat interface `BoothSession`: kirim event lewat `dispatch`, lalu periksa Langkah, layar, snapshot, dan daftar panggilan ke adapter Go palsu. Tes tidak memeriksa isi tabel baris per baris, dan tidak me-`vi.mock` module.

- **Adapter Go palsu dan jam palsu** (`vi.useFakeTimers`). Tidak memakai robot, kamera, atau database.
- **Alur utama:** mode gratis, voucher, bayar QRIS (terkonfirmasi, gagal, telat terkonfirmasi), registrasi sebelum paket, retake (berhasil dan robot tidak siap), lewati sudut, Kembali, timeout di setiap Langkah, cetak gagal, dan paket digital saja.
- **Restart di setiap Langkah:** buat snapshot tersimpan, buat `BoothSession` baru, lalu periksa Langkahnya. Ini termasuk restart di Menyusun hasil sebelum dan sesudah strip terkirim (tidak ada panggilan cetak kedua) dan snapshot dengan nama lama.
- **Event basi:** hasil render atau pembayaran dari sesi lama tidak mengubah sesi baru, dan event ganda menghasilkan *sudah di sana* atau *ditolak*.
- Tes lama yang me-`vi.mock` `./api/client` (`free-mode-payment`, `registration-flow`, `qr-timeout`, `no-photos`, `timeout-flow`, `output-screen`, `payment-mode`) dipindah ke tes `dispatch` di tiket yang menghapus kode yang mereka uji.
- Tiket e2e booth melawan Go (`.scratch/e2e-booth-go/`) tetap terpisah dan tidak menghalangi spec ini.

## Out of Scope

- Mengubah Status sesi atau tabel transisinya di backend Go.
- Mengubah tampilan layar atau urutan alur yang dilihat pelanggan, selain tiga perubahan yang disengaja di atas.
- Pencetakan ulang otomatis strip yang tertunda karena restart. Staf mencetak ulang dari admin.
- Tes e2e di browser.
- Memecah `booth.css` dan merapikan klien API admin.

## Further Notes

- Pengerjaannya bertahap. Booth harus tetap berjalan di setiap tiket, dan setiap tiket menghapus satu file atau satu tambalan lama.
- Worktree otomatis gagal di mesin ini karena beda huruf drive. Buat worktree secara manual di `Dobot-wt`.
