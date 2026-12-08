package database

import "fmt"

// migrateFrameThemes memasukkan frame yang belum punya Tema ke Tema, lalu
// membuat Tema wajib untuk setiap frame (ADR 0002). Tabel themes dan kolom
// frames.theme_id sudah dibuat init.sql, yang selalu jalan lebih dulu.
//
// Pengisian awal hanya terjadi sekali per database, yaitu saat masih ada frame
// tanpa Tema (startup pertama sesudah fitur Tema dirilis). Sesudah kolom dibuat
// wajib, blok ini tidak melakukan apa-apa lagi, jadi frame Natal yang kemudian
// dipindah admin tidak ditarik kembali saat restart.
//
// Pada pengisian awal:
//   - 7 frame Natal & Tahun Baru (dari seed_frames_2026-12-natal.sql) masuk
//     Tema "Natal & Tahun Baru" yang aktif, supaya booth tidak berubah;
//   - frame lain masuk Tema "Umum" yang aktif.
//
// Tema dicari dengan nama tanpa membedakan huruf besar-kecil dan dibuat kalau
// belum ada. Tema "Natal & Tahun Baru" hanya dibuat kalau frame Natal-nya ada.
func migrateFrameThemes(db *DBWrapper) error {
	statements := []string{
		`DO $tema$
		DECLARE
			natal_ids TEXT[] := ARRAY['frame-57ba6140', 'frame-f0b3bb36', 'frame-f470c14d',
				'frame-f89f1cc9', 'frame-7d473b12', 'frame-0fc53890', 'frame-a97addaf'];
			target_theme_id BIGINT;
		BEGIN
			IF NOT EXISTS (SELECT 1 FROM frames WHERE theme_id IS NULL) THEN
				RETURN;
			END IF;

			IF EXISTS (SELECT 1 FROM frames WHERE theme_id IS NULL AND id = ANY (natal_ids)) THEN
				INSERT INTO themes (name, is_active) VALUES ('Natal & Tahun Baru', 1)
					ON CONFLICT ((lower(name))) DO NOTHING;
				SELECT id INTO target_theme_id FROM themes WHERE lower(name) = lower('Natal & Tahun Baru');
				UPDATE frames SET theme_id = target_theme_id WHERE theme_id IS NULL AND id = ANY (natal_ids);
			END IF;

			INSERT INTO themes (name, is_active) VALUES ('Umum', 1)
				ON CONFLICT ((lower(name))) DO NOTHING;
			SELECT id INTO target_theme_id FROM themes WHERE lower(name) = 'umum';
			UPDATE frames SET theme_id = target_theme_id WHERE theme_id IS NULL;
		END
		$tema$`,
		`ALTER TABLE frames ALTER COLUMN theme_id SET NOT NULL`,
	}
	for _, statement := range statements {
		if _, err := db.inner.Exec(statement); err != nil {
			return fmt.Errorf("migrate frame themes: %w", err)
		}
	}
	return nil
}
