# 06: Langkah pindah dulu, efek yang gagal menjadi event

Status: done
Blocked by: 02

**What to build:** Retake langsung berpindah ke Langkah Retake, lalu robot dinyalakan dengan retry yang sama seperti sekarang. Kalau robot tetap tidak siap, `ROBOT_UNAVAILABLE` mengembalikan pelanggan ke Review dengan pesan "Robot belum siap", dan jatah retake untuk sudut itu tidak terpakai.

Setelah Lunas, `begin` langsung berpindah ke Pilih frame. Registrasi tertunda dikirim sebagai efek, dan kalau gagal, pengiriman diulang oleh heartbeat seperti sekarang.

Pengecualiannya lewati sudut: Langkah tetap di Memotret sampai robot dimatikan dan foto terkumpul, baru pindah ke Review (ADR 0005).

- [x] Tes: retake dengan robot siap, dan retake dengan robot tidak siap (kembali ke Review, jatah retake tidak berkurang).
- [x] Tes: begin berpindah ke Pilih frame walaupun backend registrasi lambat atau gagal.
- [x] Tes: lewati sudut tidak masuk Review sebelum foto terkumpul.
- [ ] `scripts/check.sh` lulus (sudah). Cek manual: retake dengan dobot mati (belum, lihat Comments).

## Comments

- Cek manual "retake dengan dobot mati" belum dilakukan (tidak ada dobot di lingkungan agen). Yang diharapkan: layar langsung ke pemotretan, sekitar 18 detik kemudian kembali ke Review dengan "Robot belum siap. Coba lagi sebentar.", dan retake sudut itu masih bisa ditekan.
- Pesan efek yang gagal disimpan di `SessionSnapshot.notice` (field opsional baru di shared) dan hilang saat Langkah berikutnya berubah. `flow.ts` menampilkannya seperti pesan `guard`, dan menghentikan pengamatan robot (`tok++`) saat Retake kembali ke Review karena robot tidak siap.
- Lewati sudut sekarang event `skip_angles` di tabel (Langkah tetap) dengan efek `skipAngles`: `disableRobot` dan `collectPhotos` (BackendPort baru; `collectPhotos` memakai `Api.refreshPhotos`), lalu `angles_skipped`. Kolom `before` di `Transition` dihapus karena tidak dipakai lagi.
