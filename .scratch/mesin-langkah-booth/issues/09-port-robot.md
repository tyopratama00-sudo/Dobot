# 09: Port robot untuk sesi foto

Status: needs-triage
Blocked by: 06, 08

**What to build:** `runSession`/`runCapture` (sekitar 150 baris di `flow.ts`, ditambah timer di level module) dipindah ke balik port robot yang disuntikkan ke `BoothSession`. Efek "jalankan sesi foto" memakai port ini, dan port mengirim hasilnya sebagai event (foto selesai, robot tidak siap, batas waktu). Tes alur pemotretan memakai port robot palsu, bukan `vi.mock`. Ini kandidat 7 dari tinjauan arsitektur.

Pertanyaan terbuka (perlu grilling singkat):
- Fase pemotretan (`capture.phase`, hitung mundur, foto "nice") ditulis oleh port, atau oleh `BoothSession` dari event kecil yang dikirim port?
- `robot/floating.ts` (448 baris) ikut masuk port, atau tetap jadi bagian tampilan?
- Batas waktu Memotret (durasi paket + 1 menit) dan Retake (2 menit) menjadi kolom tabel, atau tetap urusan port?
