package handlers

// boothVisibleFrame adalah aturan tampil frame di booth: frame aktif DAN Temanya
// aktif. Ini satu-satunya definisi aturan itu; daftar frame booth, angka frame
// aktif di dashboard, dan statistik "aktif" di halaman Frame admin memakainya.
// Syarat ditulis untuk tabel frames dengan alias f.
//
// Penyusunan hasil foto sengaja tidak memakai aturan ini, supaya sesi yang
// sedang berjalan tetap selesai dengan frame pilihannya.
const boothVisibleFrame = `(f.is_active = 1 AND EXISTS (
	SELECT 1 FROM themes bt WHERE bt.id = f.theme_id AND bt.is_active = 1))`
