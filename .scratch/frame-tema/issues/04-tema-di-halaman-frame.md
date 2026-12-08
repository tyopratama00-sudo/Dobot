# 04: Tema di halaman Frame

**What to build:** Di halaman Frame admin, setiap frame menampilkan Temanya, dan daftar frame bisa difilter serta diurutkan per Tema. Frame yang aktif tapi Temanya nonaktif ditandai "Aktif · Tema nonaktif" dengan warna redup, supaya admin tahu kenapa frame itu tidak muncul di booth. Form tambah frame mewajibkan admin memilih Tema dari Tema yang sudah ada, dan form edit frame bisa mengganti Tema.

Keputusan (lihat spec):
- Daftar frame admin menyertakan Tema tiap frame (id, nama, status aktif) dan menerima filter Tema. Pengurutan berdasarkan Tema tersedia, sama seperti Kategori.
- Filter status tetap berdasarkan status frame sendiri: "Aktif" juga memuat frame aktif yang Temanya nonaktif.
- Upload frame tanpa Tema, atau dengan Tema yang tidak dikenal, ditolak. Tema tidak bisa dibuat dari form upload; Tema dibuat di halaman Tema.
- Filter Kategori tetap ada dan bisa digabung dengan filter Tema.

Spec: `.scratch/frame-tema/spec.md`. Glossary: Tema, Kategori.

**Blocked by:** 01 (Tema di database dan booth)

**Status:** ready-for-agent

- [ ] Daftar frame admin menyertakan Tema tiap frame, bisa difilter per Tema, dan bisa diurutkan berdasarkan Tema.
- [ ] Filter Tema digabung filter Kategori hanya mengembalikan frame yang cocok dengan keduanya.
- [ ] Filter status "Aktif" memuat frame aktif yang Temanya nonaktif.
- [ ] Upload frame tanpa Tema atau dengan Tema yang tidak dikenal ditolak. Upload dengan Tema yang valid memasukkan frame ke Tema itu.
- [ ] Edit frame bisa mengganti Tema. Tema yang tidak dikenal ditolak.
- [ ] Di UI admin: kolom dan filter Tema, isian Tema wajib di form tambah/edit, dan label "Aktif · Tema nonaktif" yang diredupkan. Dicek manual di browser.
