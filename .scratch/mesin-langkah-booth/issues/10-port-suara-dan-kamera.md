# 10: Port suara, hapus kamera browser

Status: done
Blocked by: 09 (done)

**What to build:** Suara yang terikat ke Langkah diputar oleh `BoothSession` lewat `VoicePort` yang disuntikkan, sehingga tes `dispatch` bisa memeriksa suara per Langkah dengan port palsu, tanpa `vi.mock('./voice')`. Kamera mode `browser` dan `mock` dihapus karena kode mati. Ini sisa kandidat 7.

Semua path di bawah relatif ke `glambot-app/frontend/apps/booth/src/`.

## Keputusan (grilling 2026-12-28)

### Kamera: hapus, tanpa port
- `api/client.ts:381` selalu mengisi `camera.mode: 'server'`. Tidak ada tempat lain yang mengisi `'browser'` atau `'mock'`, dan `ServerCamera` selalu berstatus `ready`.
- Hapus semua yang tidak terpakai:
  - `BrowserCamera`;
  - `getCamera` dan `cameraInstance`, kalau tidak ada lagi yang membutuhkannya;
  - `cameraState` dan `cameraError` di `store.ts`;
  - cabang `mode === 'browser'` dan `'mock'` di `flow.ts` (sekitar baris 80-123), `App.tsx:267`, dan `components/Cam.tsx`;
  - `camera` di payload heartbeat;
  - `setFault`;
  - tipe `camera.mode` yang tidak terpakai di `BoothConfig` (shared).
- `Cam.tsx` cukup menampilkan live view dari server.

### Suara: tiga jenis
1. **Suara masuk Langkah:** sekarang `SCREEN_VOICE` dan `useScreenVoice` di `App.tsx`. Pindah ke port.
2. **Suara tombol:** `BUTTONS[...].voice` di `flow.ts`. Dipakai saat pelanggan menekan tombol, dan saat timeout menekankan tombol (`session.ts`, kira-kira baris 233). Pindah ke port.
3. **Suara interaksi lokal:** tetap memanggil `voice()` langsung dari UI. Jenis ini mencakup:
   - `welcome_maint`, karena bukan Langkah;
   - `welcome_start`, karena diputar sebelum sesi ada;
   - `tellCustomer` (`err_general` untuk kegagalan lokal);
   - suara di dalam layar pembayaran dan voucher: `pay_busy`, `pay_digital`/`pay_print`, `voucher_*`, `pay_method`;
   - suara pick dan edit;
   - suara `capture-view.ts`, termasuk 3-2-1;
   - tap robot, `reg_typo`, `tpl_group`;
   - peringatan idle dan `err_reconnect`;
   - suara pose dan sudut saat memotret (`App.tsx`, sekitar baris 70-95).

### Bentuk port
- `VoicePort.play(cues: string[], { cut: boolean })`.
- Adapter produksi:
  - `cut: true` meneruskan ke `voice(cues)`, yang memotong klip yang sedang diputar;
  - `cut: false` meneruskan ke `voiceOnScreen(cues)`, yang menunggu klip sekarang selesai.
- Adapter tidak dites sendiri.

### Kolom `voice` di tabel Langkah
- Bentuknya `voice?: (snapshot, { free }) => { cues: string[]; cut?: boolean } | null`.
- `BoothSession` menerima opsi getter `free: () => boolean`, diisi dari `isFreeMode(config)`.
- Kolom diputar setiap kali Langkah berubah, dan juga saat restart, yaitu reload di tengah sesi. Perilaku sekarang memang memutar ulang suara saat booth dimuat.
- **Tidak boleh ada perubahan yang terdengar oleh pelanggan.** Isi kolom meniru perilaku `useScreenVoice` sekarang:
  - Suara layar hanya diputar saat layar berubah. Langkah yang memakai layar sama dengan Langkah sebelumnya tetap diam; misalnya WAITING_PAYMENT setelah SELECT_PRINT. Perhatikan urutan Langkah yang sebenarnya.
  - Mode gratis di layar `pay` memutar `pay_free`, hanya saat layar berubah.
  - PAYMENT_SUCCESS memutar `pay_ok` (cut).
  - PAYMENT_FAILED memutar `pay_qr_expired` kalau `payment.status === 'EXPIRED'`, selain itu `pay_retry` (cut).
  - READY memutar `countdown` (cut), karena harus mulai bersamaan dengan angka di layar.
  - REVIEW tanpa foto aktif memutar `err_general` (cut), menggantikan `flow.ts:202`. Selain itu REVIEW memutar `review_show`. Timer reset 4 detik tetap di `flow.ts`.
  - Langkah lain memakai isi `SCREEN_VOICE` untuk layarnya, diantre.
- Kalau saat mengisi tabel ketemu perilaku lama yang aneh, catat di bagian Comments tiket ini. Jangan diubah diam-diam.

### Suara tombol
- `review_ok`, `pick_ok`, dan `edit_ok` pindah ke tabel Langkah, di samping event tombolnya. `BoothSession` memutarnya lewat port dengan `cut: true`.
- Jalurnya satu untuk pelanggan yang menekan tombol dan untuk timeout yang menekankan tombol.
- `say` dan pose robot (`rbNav`) tetap di `BUTTONS` di `flow.ts`, karena itu tampilan.

### `print_done`
- `print_done` diputar sebagai efek event hasil cetak selesai, lewat port, mengikuti `printDoneCue(quantity)`. Sekarang ia dipicu di `App.tsx:64`, saat `COMPOSING` dan `print.status === 'COMPLETED'`.

## Acceptance criteria
- [x] Kamera `browser` dan `mock` beserta state-nya terhapus. Booth tetap menampilkan live view server.
- [x] `VoicePort` disuntikkan ke `BoothSession`. Adapter produksi memakai `voice` dan `voiceOnScreen`.
- [x] Kolom `voice` di tabel Langkah menggantikan `SCREEN_VOICE` dan cabang status di `useScreenVoice`. `welcome_maint` tetap di `App.tsx`.
- [x] Suara tombol diputar oleh `BoothSession`, baik saat pelanggan menekan maupun saat timeout.
- [x] `print_done` lewat port.
- [x] Tes di seam `dispatch` dengan `VoicePort` palsu, tanpa `vi.mock`, mencakup:
  - suara masuk Langkah, termasuk mode gratis dan QR kedaluwarsa;
  - Langkah dengan layar sama yang tetap diam;
  - potong lawan antre;
  - tombol pelanggan dan tombol timeout;
  - `print_done`;
  - restart;
  - REVIEW tanpa foto.
- [x] ADR 0005 mendapat satu baris: suara masuk Langkah adalah kolom tabel.
- [x] `glambot-app/scripts/check.sh` lulus.

## Comments

> *This was generated by AI during implementation.*

### Implementasi 2026-12-28

Keputusan yang diambil saat mengerjakan:

1. **Suara tombol diputar saat ditekan, bukan saat `dispatch`** (disetujui maintainer). Event tombol baru dikirim setelah robot melesat (`rbNav`, 780 ms). Kalau suaranya ikut `dispatch`, setiap `review_ok`/`pick_ok`/`edit_ok` akan terdengar 780 ms lebih lambat. Karena itu baris Langkah punya kolom `buttonVoice`, dan `flow.press()` memanggil `BoothSession.pressed(type)`. Pelanggan dan timeout memakai jalur yang sama. Tes timeout memanggil `pressed(timeoutEvent().type)`.
2. **Suara restart diputar oleh `BoothSession.resume()`, yang dipanggil `recover()` saat boot.** `BoothSession` dibuat saat modul `api/client` dimuat. Pada saat itu daftar klip unggahan admin belum dimuat, dan mode pratinjau (`?preview=`) tidak menampilkan sesi. Suara yang diputar di constructor bisa memakai klip bawaan, bukan klip admin.
3. **Kunjungan baru dibuat setelah animasi welcome (1,9 detik), bukan sebelumnya.** `start()` memutar suara Langkah pertama. Dulu suara itu baru terdengar saat animasi selesai. Di mode gratis `pay_free` memotong, jadi kalau diputar lebih awal, `welcome_start` akan terpotong sejak awal.
4. **Suara masuk Langkah diputar setelah subscriber menerima snapshot baru**, sama seperti efek React yang lama. Suara yang diputar `flow` saat menerapkan snapshot (misalnya `tellCustomer`) tetap terdengar lebih dulu, dan suara layar menyusul.

Perilaku lama yang aneh:

- **REVIEW tanpa foto memutar `err_general` dua kali.** `flow.ts` memutarnya (cut), lalu layar `error` dari `clientError` mengantrekan `err_general` lagi lewat `SCREEN_VOICE`. Sekarang hanya sekali (cut), sesuai keputusan tiket.
- **Di mode gratis, Lunas dan QR gagal di layar `pay` tidak bersuara.** Cabang `pay_free` lebih dulu dicek daripada `pay_ok`/`pay_retry`. Perilaku ini dipertahankan (`payVoice`).
- **Pratinjau admin (`?preview=<tab>`) dulu memutar `SCREEN_VOICE` tab itu**, bertumpuk dengan audio overlay pratinjau. Tanpa sesi tidak ada Langkah, jadi sekarang diam. Yang terdengar tinggal audio overlay. Ini bukan layar pelanggan.
- **Timer reset NO_PHOTOS sebenarnya 8 detik** (`NO_PHOTOS_RESET_MS`), bukan 4 detik seperti yang ditulis di tiket. Tidak diubah.

Sisa: workspace `@photobooth/camera` dan dependensinya di `apps/booth/package.json` tidak dipakai lagi. Keduanya belum dihapus karena perlu mengubah `package-lock.json`.
