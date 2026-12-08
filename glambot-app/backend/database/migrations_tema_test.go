package database

import "testing"

var natalFrameIDs = []string{
	"frame-57ba6140", "frame-f0b3bb36", "frame-f470c14d", "frame-f89f1cc9",
	"frame-7d473b12", "frame-0fc53890", "frame-a97addaf",
}

// Database sebelum fitur Tema: belum ada tabel Tema dan frame belum punya Tema.
func preTemaDB(t *testing.T, frameIDs ...string) {
	t.Helper()
	freshDB(t)
	exec(t, `ALTER TABLE frames DROP COLUMN theme_id`)
	exec(t, `DROP TABLE themes`)
	exec(t, `DELETE FROM frames`)
	for _, id := range frameIDs {
		exec(t, `INSERT INTO frames (id, name, file_path, thumb_url, photo_slots) VALUES (?, ?, '', '', 2)`, id, id)
	}
}

type frameTema struct {
	name   string
	active int
}

func temaOf(t *testing.T, frameID string) frameTema {
	t.Helper()
	var got frameTema
	if err := DB.QueryRow(`SELECT t.name, t.is_active FROM frames f JOIN themes t ON t.id = f.theme_id WHERE f.id = ?`, frameID).
		Scan(&got.name, &got.active); err != nil {
		t.Fatalf("tema %s: %v", frameID, err)
	}
	return got
}

func TestTemaMigrationPutsExistingFramesInUmumAndNatalInNatal(t *testing.T) {
	preTemaDB(t, append([]string{"frame-lama-1", "frame-lama-2"}, natalFrameIDs...)...)
	restart(t)

	for _, id := range []string{"frame-lama-1", "frame-lama-2", "frame-164"} {
		if got := temaOf(t, id); got != (frameTema{"Umum", 1}) {
			t.Errorf("%s: tema = %+v, mau Umum aktif", id, got)
		}
	}
	for _, id := range natalFrameIDs {
		if got := temaOf(t, id); got != (frameTema{"Natal & Tahun Baru", 1}) {
			t.Errorf("%s: tema = %+v, mau Natal & Tahun Baru aktif", id, got)
		}
	}
}

func TestTemaMigrationDoesNotPullBackMovedNatalFrameOnRestart(t *testing.T) {
	preTemaDB(t, natalFrameIDs...)
	restart(t)

	exec(t, `INSERT INTO themes (name, is_active) VALUES ('Musim Dingin', 0)`)
	exec(t, `UPDATE frames SET theme_id = (SELECT id FROM themes WHERE name = 'Musim Dingin') WHERE id = ?`, natalFrameIDs[0])
	restart(t)
	restart(t)

	if got := temaOf(t, natalFrameIDs[0]); got != (frameTema{"Musim Dingin", 0}) {
		t.Errorf("frame yang dipindah admin ditarik ke %+v", got)
	}
	if got := temaOf(t, natalFrameIDs[1]); got != (frameTema{"Natal & Tahun Baru", 1}) {
		t.Errorf("frame Natal lain: tema = %+v", got)
	}
}

func TestTemaMigrationWithoutNatalFramesPutsAllInUmum(t *testing.T) {
	preTemaDB(t, "frame-lama-1")
	restart(t)

	var natal, noTema int
	if err := DB.QueryRow(`SELECT COUNT(*) FROM themes WHERE lower(name) = lower('Natal & Tahun Baru')`).Scan(&natal); err != nil {
		t.Fatal(err)
	}
	if natal != 0 {
		t.Errorf("Tema Natal dibuat padahal tidak ada frame Natal")
	}
	if got := temaOf(t, "frame-lama-1"); got != (frameTema{"Umum", 1}) {
		t.Errorf("tema = %+v, mau Umum aktif", got)
	}
	if err := DB.QueryRow(`SELECT COUNT(*) FROM frames WHERE theme_id IS NULL`).Scan(&noTema); err != nil {
		t.Fatal(err)
	}
	if noTema != 0 {
		t.Errorf("%d frame tanpa Tema", noTema)
	}
}

// Setelah migrasi, frame tanpa Tema ditolak database dan Tema yang masih berisi
// frame tidak bisa dihapus.
func TestTemaIsRequiredAndCannotBeDeletedWhileUsed(t *testing.T) {
	freshDB(t)
	if _, err := DB.Exec(`INSERT INTO frames (id, name, file_path, thumb_url) VALUES ('x', 'x', '', '')`); err == nil {
		t.Error("frame tanpa Tema diterima")
	}
	if _, err := DB.Exec(`DELETE FROM themes WHERE name = 'Umum'`); err == nil {
		t.Error("Tema yang masih berisi frame terhapus")
	}
	if _, err := DB.Exec(`INSERT INTO themes (name) VALUES ('UMUM')`); err == nil {
		t.Error("nama Tema kembar beda huruf besar-kecil diterima")
	}
}
