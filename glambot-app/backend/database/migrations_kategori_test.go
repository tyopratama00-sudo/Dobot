package database

import "testing"

func insertFrame(t *testing.T, id string, slots int, category string) {
	t.Helper()
	exec(t, `INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, category, theme_id)
		VALUES (?, ?, '', '', ?, ?, (SELECT id FROM themes WHERE name = 'Umum'))`, id, id, slots, category)
}

func frameCategory(t *testing.T, id string) string {
	t.Helper()
	var c string
	if err := DB.QueryRow(`SELECT category FROM frames WHERE id = ?`, id).Scan(&c); err != nil {
		t.Fatalf("%s: %v", id, err)
	}
	return c
}

// Database lama sebelum rilis: label ulang belum pernah jalan.
func beforeRelabel(t *testing.T) {
	t.Helper()
	exec(t, `DELETE FROM seed_flags WHERE key = 'frame_category_relabel_v1'`)
}

// Saat rilis, Kategori frame lama diberi label ulang dari jumlah slot,
// apa pun label sebelumnya: 1–2 slot = Group, 3+ slot = Personal.
func TestRelabelFrameCategoryBySlotCount(t *testing.T) {
	freshDB(t)
	beforeRelabel(t)
	insertFrame(t, "satu", 1, "Personal")
	insertFrame(t, "dua", 2, "Personal")
	insertFrame(t, "tiga", 3, "Group")
	insertFrame(t, "enam", 6, "Group")

	restart(t)

	for id, want := range map[string]string{"satu": "Group", "dua": "Group", "tiga": "Personal", "enam": "Personal"} {
		if got := frameCategory(t, id); got != want {
			t.Errorf("%s: category = %q, mau %q", id, got, want)
		}
	}
}

// Setelah label ulang, Kategori dipilih admin dan tidak ditimpa saat restart.
func TestAdminCategoryAfterRelabelSurvivesRestart(t *testing.T) {
	freshDB(t)
	beforeRelabel(t)
	insertFrame(t, "enam", 6, "Group")
	restart(t)

	exec(t, `UPDATE frames SET category = 'Group' WHERE id = 'enam'`)
	restart(t)
	restart(t) // migrasi aman dijalankan ulang

	if got := frameCategory(t, "enam"); got != "Group" {
		t.Fatalf("restart menimpa Kategori pilihan admin: %q", got)
	}
}
