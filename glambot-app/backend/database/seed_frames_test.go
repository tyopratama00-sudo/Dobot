package database

import (
	"os"
	"testing"
)

// runSeed menjalankan satu file seed SQL seperti psql -f.
func runSeed(t *testing.T, file string) {
	t.Helper()
	b, err := os.ReadFile("migrations/" + file)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := DB.inner.Exec(string(b)); err != nil {
		t.Fatalf("%s: %v", file, err)
	}
}

func countFramesInTheme(t *testing.T, tema string) int {
	t.Helper()
	var n int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM frames f JOIN themes t ON t.id = f.theme_id WHERE t.name = ?`, tema).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func themeActiveByName(t *testing.T, tema string) int {
	t.Helper()
	var active int
	if err := DB.QueryRow(`SELECT is_active FROM themes WHERE name = ?`, tema).Scan(&active); err != nil {
		t.Fatalf("tema %s: %v", tema, err)
	}
	return active
}

func TestSeedFilesRunOnEmptyDatabase(t *testing.T) {
	freshDB(t)
	for _, f := range []string{"seed_frames.sql", "seed_frames_2026-11.sql", "seed_frames_2026-12-natal.sql"} {
		runSeed(t, f)
	}

	var total int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM frames`).Scan(&total); err != nil {
		t.Fatal(err)
	}
	if n := countFramesInTheme(t, "Umum"); n != total-7 || n < 100 {
		t.Errorf("frame di Umum = %d dari %d frame, mau semua kecuali 7 frame Natal", n, total)
	}
	if n := countFramesInTheme(t, "Natal & Tahun Baru"); n != 7 {
		t.Errorf("frame di Natal & Tahun Baru = %d, mau 7", n)
	}
	if a := themeActiveByName(t, "Natal & Tahun Baru"); a != 0 {
		t.Errorf("Tema dari seed bertema harus nonaktif, is_active = %d", a)
	}
	restart(t) // migrasi sesudah seed tidak menyalakan Tema seed
	if a := themeActiveByName(t, "Natal & Tahun Baru"); a != 0 {
		t.Errorf("restart menyalakan Tema seed")
	}
	if a := themeActiveByName(t, "Umum"); a != 1 {
		t.Errorf("Umum harus aktif, is_active = %d", a)
	}
}

func TestNatalSeedUsesExistingTemaWithoutChangingItsStatus(t *testing.T) {
	freshDB(t)
	exec(t, `INSERT INTO themes (name, is_active) VALUES ('NATAL & tahun baru', 1)`)

	runSeed(t, "seed_frames_2026-12-natal.sql")
	runSeed(t, "seed_frames_2026-12-natal.sql") // aman dijalankan ulang

	if n := countFramesInTheme(t, "NATAL & tahun baru"); n != 7 {
		t.Errorf("frame di Tema yang sudah ada = %d, mau 7", n)
	}
	if a := themeActiveByName(t, "NATAL & tahun baru"); a != 1 {
		t.Errorf("seed mengubah status Tema yang sudah ada: is_active = %d", a)
	}
	var themes int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM themes`).Scan(&themes); err != nil {
		t.Fatal(err)
	}
	if themes != 2 {
		t.Errorf("jumlah Tema = %d, mau 2 (Umum dan Natal)", themes)
	}
}

// Kategori frame Natal mengikuti jumlah slot: 1–2 slot = Group, 3+ = Personal.
func TestNatalSeedCategoryFollowsSlotCount(t *testing.T) {
	freshDB(t)
	runSeed(t, "seed_frames_2026-12-natal.sql")

	rows, err := DB.Query(`SELECT id, photo_slots, category FROM frames WHERE id IN
		('frame-57ba6140', 'frame-f0b3bb36', 'frame-f470c14d', 'frame-f89f1cc9',
		 'frame-7d473b12', 'frame-0fc53890', 'frame-a97addaf')`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	n := 0
	for rows.Next() {
		var id, category string
		var slots int
		if err := rows.Scan(&id, &slots, &category); err != nil {
			t.Fatal(err)
		}
		n++
		want := "Personal"
		if slots <= 2 {
			want = "Group"
		}
		if category != want {
			t.Errorf("%s (%d slot): Kategori = %s, mau %s", id, slots, category, want)
		}
	}
	if n != 7 {
		t.Fatalf("frame Natal = %d, mau 7", n)
	}
}
