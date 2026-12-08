-- seed_frames_2026-12-natal.sql — 7 frame Natal & Tahun Baru (2026-12-07), desain dari
-- Canva. Area foto pada PNG aslinya putih/krem; sudah dibuat transparan dan posisi
-- slot diukur dari area transparan itu. File PNG-nya ada di storage/frames/ dengan
-- nama yang sama seperti file_path di bawah.
--
-- SIFAT: SEKALI SEED SAJA (once per database), sama seperti seed_frames_2026-11.sql.
--   Diproteksi tabel penanda `seed_flags` (key = frames_2026_12_natal_v1).
--   * Belum ada penanda  -> frame di-insert, penanda diset.
--   * Sudah ada penanda  -> SELURUH blok DILEWATI, jadi frame yang dihapus atau
--                           diedit admin tidak muncul/ter-reset lagi. AMAN diulang.
--   Frame yang nama atau id-nya sudah ada tetap dilewati (tidak ditimpa).
--   sort_order 204..210: tampil setelah frame 2026-11 (101..203), urut sesuai file ini.
--   Frame masuk Tema "Natal & Tahun Baru", yang dibuat NONAKTIF kalau belum ada.
--   Kategori mengikuti jumlah slot: 1–2 slot = Group, 3+ slot = Personal.
--   Di database yang sudah menjalankan file ini sebelum ada Tema, migrasi
--   kompatibilitas di backend yang memindahkan 7 frame ini ke Temanya.
--
-- Jalankan (setelah init.sql, seed_frames.sql & seed_frames_2026-11.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/seed_frames_2026-12-natal.sql

CREATE TABLE IF NOT EXISTS seed_flags (
  key        TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $seed$
DECLARE
  v_theme BIGINT;
BEGIN
  IF EXISTS (SELECT 1 FROM seed_flags WHERE key = 'frames_2026_12_natal_v1') THEN
    RAISE NOTICE 'seed_frames_2026-12-natal: frames_2026_12_natal_v1 sudah diterapkan - dilewati (editan admin tidak di-reset).';
    RETURN;
  END IF;

  -- Seed bertema: Tema dibuat NONAKTIF kalau belum ada (dicari dengan nama, tanpa
  -- membedakan huruf besar-kecil), jadi frame baru tidak tampil di booth sebelum
  -- admin menyalakan Temanya. Status Tema yang sudah ada tidak diubah.
  INSERT INTO themes (name, is_active) VALUES ('Natal & Tahun Baru', 0) ON CONFLICT ((lower(name))) DO NOTHING;
  SELECT id INTO v_theme FROM themes WHERE lower(name) = lower('Natal & Tahun Baru');

  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-57ba6140', 'Natal Klasik - Strip 1 Foto', '/storage/frames/0d47da12-8fcc-4d3d-bd8e-8b6146ff84c6.png', '/storage/frames/0d47da12-8fcc-4d3d-bd8e-8b6146ff84c6.png', 1, 889, 2000, '[{"x":156,"y":223,"width":583,"height":1253,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-57ba6140', 'Group', 'Natal & Tahun Baru: Natal Klasik merah marun dan emas, strip 1 foto', '1.5 MB', 204, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Natal Klasik - Strip 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f0b3bb36', 'Candy Cane - Strip 2 Foto', '/storage/frames/261ba3e3-70dc-4279-baf7-30d606160e6a.png', '/storage/frames/261ba3e3-70dc-4279-baf7-30d606160e6a.png', 2, 889, 2000, '[{"x":99,"y":531,"width":689,"height":632,"shape":"rect","id":"slot-1"},{"x":100,"y":1215,"width":688,"height":642,"shape":"rect","id":"slot-2"}]'::jsonb, 1, 'frame-f0b3bb36', 'Group', 'Natal & Tahun Baru: Candy Cane "Merry & Bright", strip 2 foto', '923.8 KB', 205, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Candy Cane - Strip 2 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f470c14d', 'Winter Wonderland - Strip 3 Foto', '/storage/frames/de70e9df-0d66-46b5-846a-8550d53327ff.png', '/storage/frames/de70e9df-0d66-46b5-846a-8550d53327ff.png', 3, 889, 2000, '[{"x":138,"y":129,"width":613,"height":421,"shape":"rect","id":"slot-1"},{"x":138,"y":622,"width":613,"height":423,"shape":"rect","id":"slot-2"},{"x":138,"y":1115,"width":613,"height":415,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-f470c14d', 'Personal', 'Natal & Tahun Baru: Winter Wonderland navy dan perak, strip 3 foto', '1.5 MB', 206, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Winter Wonderland - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f89f1cc9', 'Happy New Year 2027 - Landscape 3 Foto', '/storage/frames/0682ec04-1b77-44bc-b9b1-e814f1be0a3c.png', '/storage/frames/0682ec04-1b77-44bc-b9b1-e814f1be0a3c.png', 3, 1800, 1200, '[{"x":159,"y":103,"width":862,"height":745,"shape":"rect","id":"slot-1"},{"x":1080,"y":102,"width":547,"height":351,"shape":"rect","id":"slot-2"},{"x":1080,"y":501,"width":547,"height":348,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-f89f1cc9', 'Personal', 'Natal & Tahun Baru: Tahun Baru 2027 hitam dan emas, landscape 3 foto', '1.6 MB', 207, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Happy New Year 2027 - Landscape 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-7d473b12', 'Nordic Knit - Portrait 3 Foto', '/storage/frames/a49c5539-f0bd-4ff1-b586-0ef22f7d9d04.png', '/storage/frames/a49c5539-f0bd-4ff1-b586-0ef22f7d9d04.png', 3, 1200, 1800, '[{"x":80,"y":366,"width":1040,"height":574,"shape":"rect","id":"slot-1"},{"x":80,"y":991,"width":497,"height":547,"shape":"rect","id":"slot-2"},{"x":626,"y":991,"width":494,"height":547,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-7d473b12', 'Personal', 'Natal & Tahun Baru: Nordic Knit "Cozy Christmas", portrait 3 foto', '1.6 MB', 208, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Nordic Knit - Portrait 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-0fc53890', 'Natal Cozy - Strip 4 Foto', '/storage/frames/3a422481-3318-423f-9b66-d711fc839bbb.png', '/storage/frames/3a422481-3318-423f-9b66-d711fc839bbb.png', 4, 889, 2000, '[{"x":101,"y":275,"width":321,"height":560,"shape":"rect","id":"slot-1"},{"x":459,"y":275,"width":323,"height":560,"shape":"rect","id":"slot-2"},{"x":101,"y":871,"width":321,"height":579,"shape":"rect","id":"slot-3"},{"x":459,"y":871,"width":323,"height":578,"shape":"rect","id":"slot-4"}]'::jsonb, 1, 'frame-0fc53890', 'Personal', 'Natal & Tahun Baru: Merry Christmas & Happy New Year 2026-2027, strip 4 foto', '1.1 MB', 209, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Natal Cozy - Strip 4 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-a97addaf', 'Gingerbread - Strip 6 Foto', '/storage/frames/f9b70747-d286-4ed2-b771-c77cd82f76e8.png', '/storage/frames/f9b70747-d286-4ed2-b771-c77cd82f76e8.png', 6, 889, 2000, '[{"x":81,"y":405,"width":334,"height":379,"shape":"rect","id":"slot-1"},{"x":473,"y":405,"width":333,"height":379,"shape":"rect","id":"slot-2"},{"x":81,"y":843,"width":334,"height":379,"shape":"rect","id":"slot-3"},{"x":473,"y":843,"width":333,"height":378,"shape":"rect","id":"slot-4"},{"x":81,"y":1282,"width":333,"height":378,"shape":"rect","id":"slot-5"},{"x":473,"y":1282,"width":333,"height":378,"shape":"rect","id":"slot-6"}]'::jsonb, 1, 'frame-a97addaf', 'Personal', 'Natal & Tahun Baru: Gingerbread "Sweet Holidays", strip 6 foto', '1.4 MB', 210, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Gingerbread - Strip 6 Foto')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO seed_flags (key) VALUES ('frames_2026_12_natal_v1');
  RAISE NOTICE 'seed_frames_2026-12-natal: frames_2026_12_natal_v1 diterapkan (7 frame).';
END
$seed$;
