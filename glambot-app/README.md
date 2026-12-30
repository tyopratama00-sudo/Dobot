# Glambot Photo Booth

Booth foto berlengan robot. Pelanggan mengisi Registrasi, membayar (atau gratis), robot memotret dari beberapa sudut, lalu pelanggan memilih frame, mengedit, mencetak, dan mengambil hasilnya lewat QR ke Halaman Hasil. Istilah domain ada di [GLOSSARY.md](../GLOSSARY.md), keputusan arsitektur di [docs/adr/](../docs/adr/).

## Arsitektur

```
 Chrome kiosk                         PC kiosk (Windows)
┌──────────────────────┐   /api    ┌─────────────────────────┐    ┌──────────────┐
│ Booth  :5173         │──────────▶│ Backend Go  :8080       │───▶│ PostgreSQL   │
│ frontend/apps/booth  │           │ backend/                │    └──────────────┘
└──────────┬───────────┘           │  sesi, pembayaran, foto,│───▶ digiCamControl :5513 (Canon DSLR)
           │ /dobot                │  frame & Tema, Email    │───▶ layanan pembayaran & upload R2
           ▼                       │  Foto, Halaman Hasil    │    (PAYMENT_GATEWAY_URL)
┌──────────────────────┐ tuning    └─────────────────────────┘
│ Dobot  :5001         │◀─────────── /api/robot-settings          ▲ /api
│ dobot/ (Python)      │                                          │
│  lengan robot, kamera│                              ┌──────────────────────┐
│  deteksi wajah/gestur│                              │ Admin  :5174/admin/  │
└──────────────────────┘                              │ frontend/apps/admin  │
                                                      └──────────────────────┘
```

Backend Go adalah satu-satunya backend ([ADR 0003](../docs/adr/0003-backend-go-satu-satunya-backend.md)). Booth dan admin adalah frontend Vite statis yang mem-proxy `/api` ke Go.

## Struktur

```
glambot-app/
├── backend/            Go (Chi + PostgreSQL)
│   ├── handlers/       handler HTTP per fitur (session, payment, photo, robot, admin_*, …)
│   ├── services/       kamera, robot, GIF, print, Drive, R2, gateway pembayaran
│   ├── database/       koneksi, migrasi saat startup, dbtest (schema tes sekali pakai)
│   ├── migrations/     init.sql + seed frame
│   ├── routes/         daftar route
│   ├── cmd/            gdrive-token, mock-gateway, probecheck
│   └── storage/        file runtime (foto sesi di-ignore, frame & audio ter-track)
├── frontend/           npm workspace
│   ├── apps/booth/     UI kiosk (React)
│   ├── apps/admin/     dashboard admin (React)
│   ├── packages/       shared (tipe, state sesi, aturan harga), ui, camera (webcam browser)
│   └── prototype/      prototipe sekali pakai, tidak ikut build
├── dobot/              layanan Python (Flask): lengan Dobot, kamera, deteksi wajah & gestur
├── tools/              webcam_digicam.py (pengganti digiCamControl untuk tes tanpa Canon)
├── scripts/check.sh    semua pemeriksaan otomatis
└── start.ps1           launcher satu perintah (start.bat untuk double-click)
```

## Prasyarat

| Tool | Versi | Catatan |
|---|---|---|
| Go | sesuai [`backend/go.mod`](backend/go.mod) | |
| Node.js | ≥ 20.11 | npm ikut terpasang |
| Python | 3.x | untuk virtualenv `dobot/venv` |
| PostgreSQL | 14+ | |
| Windows Terminal, Chrome | | dipakai `start.ps1`; tanpa Windows Terminal, tiap service dibuka di window sendiri |
| digiCamControl | 2.1+ | untuk Canon DSLR; untuk tes tanpa Canon pakai `tools/webcam_digicam.py` |

## Instalasi

```powershell
git clone <repo-url>
cd Dobot\glambot-app

# Database kosong saja; backend menjalankan migrations/init.sql saat startup (idempotent).
psql -U postgres -c "CREATE DATABASE photobooth;"

copy backend\.env.example backend\.env      # isi DATABASE_URL, JWT_SECRET, dll.
copy dobot\.env.example dobot\.env
cd dobot; python -m venv venv; venv\Scripts\pip install -r requirements.txt; cd ..
cd frontend; npm install; cd ..
```

Konfigurasi dijelaskan oleh komentar di [`backend/.env.example`](backend/.env.example) dan [`dobot/.env.example`](dobot/.env.example). Beberapa yang perlu diketahui:

- **Pembayaran:** kalau `PAYMENT_GATEWAY_URL` terisi, QRIS lewat layanan milik owner. Untuk development, jalankan `go run ./cmd/mock-gateway` dari `backend/`. Midtrans langsung hanya dipakai kalau `PAYMENT_GATEWAY_URL` kosong.
- **Admin default** dibuat sekali dari `ADMIN_EMAIL`/`ADMIN_PASSWORD` saat tabel `admins` masih kosong. Ganti `JWT_SECRET` dan password itu di produksi.
- **Email Foto** aktif kalau `SMTP_USER` dan `SMTP_APP_PASSWORD` (App Password Google) terisi.
- **Frontend** jalan tanpa `.env`. Salin [`frontend/.env.example`](frontend/.env.example) kalau QR cadangan harus memakai IP LAN kiosk (`VITE_DOWNLOAD_PUBLIC_URL`) atau proxy perlu diarahkan ke tempat lain.

## Menjalankan

```powershell
.\start.ps1          # atau double-click start.bat
```

Untuk shortcut "Glambot Booth" di Desktop (sekali per mesin, dijalankan ulang kalau clone pindah folder): `powershell -ExecutionPolicy Bypass -File tools\install-shortcut.ps1`.

`start.ps1` berjalan dalam urutan ini:

1. Menyalakan hook git untuk clone ini, lalu menarik update dari `origin/main`. Langkah ini selalu fail-soft: kalau offline, ada perubahan lokal, atau merge bentrok, skrip hanya memberi peringatan lalu jalan dengan kode lokal.
2. Mengecek prasyarat (`go`, `npm`, `backend/.env`, `dobot/.env`, `dobot/venv`).
3. Mematikan proses yang masih memegang port 8080, 5173, 5001, dan 5174.
4. Menyalakan empat service di satu window Windows Terminal, lalu membuka Chrome kiosk ke booth dengan profil browser baru.

| Flag | Efek |
|---|---|
| `-Dev` | booth memakai Vite dev (HMR), bukan build + preview |
| `-Rebuild` / `-Clean` | build booth ulang / hapus `apps/booth/dist` dulu |
| `-NoRobot` | dobot jalan tanpa hardware (`--no-robot`) |
| `-NoBrowser` | tidak membuka Chrome |
| `-NoPull` | tidak menarik update dari `main` |

Port dibaca dari `APP_PORT` (`backend/.env`) dan `PORT` (`dobot/.env`).

**Urutan start.** Backend langsung jalan. Dobot menunggu backend karena saat boot ia menarik tuning robot dari `/api/robot-settings`, dan nilainya baru berasal dari DB kalau backend sudah siap. Booth menunggu backend dan dobot supaya halaman pertama kiosk tidak menemui API yang belum listen. Admin langsung jalan. Kalau sebuah service tidak nyala sampai batas waktu, service berikutnya tetap dinyalakan dengan peringatan: kiosk yang nyala dengan satu fitur error lebih mudah didiagnosa daripada kiosk yang blank.

**Mematikan.** Tutup kiosk dengan `Alt+F4`. Setelah itu tekan `Ctrl+C` di tiap pane sebelum menutup window. Backend menunggu request yang sedang berjalan selesai (misalnya compose foto) lalu menutup koneksi DB. Dobot melepas kamera dan men-disable lengan robot. Kalau dikill paksa, kamera bisa terkunci di start berikutnya dan lengan ditinggal dalam keadaan enabled.

**Admin** ada di `http://localhost:5174/admin/`.

**Jaringan.** Booth dan dobot hanya boleh dibuka di mesin kiosk (`127.0.0.1`). Proxy `/dobot` dan port 5001 menerima perintah robot tanpa login.

### Menjalankan satu service saja

```bash
cd backend && go run .                         # :8080
cd frontend && npm run dev -w @photobooth/booth  # :5173
cd frontend && npm run dev -w @photobooth/admin  # :5174/admin/
```

## Tes dan pemeriksaan

[`scripts/check.sh`](scripts/check.sh) menjalankan semua pemeriksaan otomatis:

- file ter-track yang di-ignore;
- gofmt, `go build` + `go vet`;
- tes Go;
- lockfile frontend dan typecheck;
- tes unit frontend.

Output sebuah langkah hanya dicetak kalau langkah itu gagal. `--fast` melewati tes Go, dan `-v` mencetak output semua langkah. Hook di [`.githooks/`](../.githooks/) menjalankannya otomatis: `pre-commit` memakai `--fast`, `pre-push` menjalankan versi lengkap. `start.ps1` menyalakan hook ini. Tanpa `start.ps1`, nyalakan sekali per clone dengan `git config core.hooksPath .githooks`. Di Windows, jalankan skripnya dari Git Bash.

Tes Go yang memakai database berjalan di schema sekali pakai (`dbtest.Schema`, lewat `isolatedDB` atau `freshDB`) di database berakhiran `_test`, jadi tidak pernah menyentuh database booth:

```bash
psql -U postgres -c "CREATE DATABASE photobooth_test"   # sekali saja
backend/scripts/test.sh                        # semua paket
backend/scripts/test.sh ./handlers -run Tema   # argumen diteruskan ke go test
```

`test.sh` menurunkan `TEST_DATABASE_URL` dari `DATABASE_URL` di `backend/.env`, dengan nama database diganti `photobooth_test`. Booth belum punya tes e2e ([tiket](../.scratch/e2e-booth-go/issues/01-e2e-booth-melawan-backend-go.md)).

## Troubleshooting

- **Backend gagal "init database":** cek `DATABASE_URL` di `backend/.env` dan pastikan PostgreSQL jalan (`pg_isready -h localhost`).
- **Pane `go`/`npm` tidak dikenali padahal terpasang:** `start.ps1` sudah membaca ulang PATH dari registry. Kalau masih gagal, tutup semua window Windows Terminal lalu start ulang.
- **Update dari main selalu dibatalkan, dan `git merge origin/main` menolak dengan "unrelated histories":** riwayat `main` pernah ditulis ulang (Desember 2026, untuk membuang foto pelanggan). Clone lama harus diganti: commit atau salin dulu perubahan lokal yang perlu disimpan, lalu clone ulang, atau jalankan `git fetch origin && git reset --hard origin/main`.
- **Port masih terpakai setelah ditutup paksa:** `start.ps1` mematikannya saat start. Untuk mengecek manual:
  ```powershell
  Get-NetTCPConnection -LocalPort 8080,5173,5001,5174 -State Listen -ErrorAction SilentlyContinue |
      Select-Object LocalPort, @{n='Proses';e={(Get-Process -Id $_.OwningProcess).ProcessName}}
  ```
