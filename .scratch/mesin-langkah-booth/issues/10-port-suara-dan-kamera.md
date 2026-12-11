# 10: Port suara dan kamera

Status: needs-triage
Blocked by: 09

**What to build:** Panggilan `voice(...)` dari `flow.ts` dan status kamera (`camera/service.ts`) masuk lewat port yang disuntikkan ke `BoothSession`, sehingga tes `dispatch` bisa memeriksa suara yang diputar per Langkah tanpa `vi.mock('./voice')`. Ini sisa kandidat 7.

Pertanyaan terbuka (perlu grilling singkat):
- Suara menjadi kolom tabel (suara saat masuk Langkah), atau tetap efek yang ditulis per event?
- Kamera browser (`camera.mode === 'browser'`) masih dipakai di produksi? Kalau tidak, cukup dihapus dan tidak perlu port.
