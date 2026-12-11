# Backend Go satu-satunya backend

Booth dan admin adalah frontend statis (Vite) yang bicara ke backend Go di `glambot-app/backend`, ditambah layanan dobot untuk lengan robot. Repo ini pernah juga berisi server Node (`frontend/apps/server`) beserta paket driver robot, kamera DSLR, printer, pembayaran, penyimpanan, dan database Prisma. Server itu tidak pernah dijalankan oleh `start.ps1`, tetapi tetap ikut di-typecheck, dites, dan sesekali diedit, sehingga booth membawa interface yang meniru protokolnya. Kami menghapusnya. Semua aturan sesi, pembayaran, foto, dan Registrasi tinggal di backend Go. Kode lamanya tersedia di tag git `arsip/server-node` kalau perlu dibaca.

## Considered Options

- **Menjalankan server Node sebagai pengganti Go:** ditolak. Semua fitur sejak Oktober 2026 (Registrasi, Email Foto, Halaman Hasil, Tema) dibangun di Go, dan dua backend untuk satu booth berarti setiap aturan ditulis dua kali.
- **Menyimpan server Node di folder arsip dalam repo:** ditolak. Kode di repo tetap terbaca grep dan agent, dan tetap tampak seperti pilihan yang hidup. Tag git cukup sebagai referensi.
