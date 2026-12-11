# 06: Langkah pindah dulu, efek yang gagal menjadi event

Status: ready-for-agent
Blocked by: 02

**What to build:** Retake langsung berpindah ke Langkah Retake, lalu robot dinyalakan dengan retry yang sama seperti sekarang. Kalau robot tetap tidak siap, `ROBOT_UNAVAILABLE` mengembalikan pelanggan ke Review dengan pesan "Robot belum siap", dan jatah retake untuk sudut itu tidak terpakai.

Setelah Lunas, `begin` langsung berpindah ke Pilih frame. Registrasi tertunda dikirim sebagai efek, dan kalau gagal, pengiriman diulang oleh heartbeat seperti sekarang.

Pengecualiannya lewati sudut: Langkah tetap di Memotret sampai robot dimatikan dan foto terkumpul, baru pindah ke Review (ADR 0005).

- [ ] Tes: retake dengan robot siap, dan retake dengan robot tidak siap (kembali ke Review, jatah retake tidak berkurang).
- [ ] Tes: begin berpindah ke Pilih frame walaupun backend registrasi lambat atau gagal.
- [ ] Tes: lewati sudut tidak masuk Review sebelum foto terkumpul.
- [ ] `scripts/check.sh` lulus. Cek manual: retake dengan dobot mati.
