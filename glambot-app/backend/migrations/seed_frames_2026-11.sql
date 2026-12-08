-- seed_frames_2026-11.sql — 103 frame baru (2026-11-30): Frame 01–10 versi Blank
-- (40) dan Frame 11 Graduation/Wedding tanpa teks nama & tanggal (63). File PNG-nya
-- ada di storage/frames/ dengan nama yang sama seperti file_path di bawah.
--
-- SIFAT: SEKALI SEED SAJA (once per database), sama seperti seed_frames.sql.
--   Diproteksi tabel penanda `seed_flags` (key = frames_2026_11_v1).
--   * Belum ada penanda  -> frame di-insert, penanda diset.
--   * Sudah ada penanda  -> SELURUH blok DILEWATI, jadi frame yang dihapus atau
--                           diedit admin tidak muncul/ter-reset lagi. AMAN diulang.
--   Frame yang nama atau id-nya sudah ada tetap dilewati (tidak ditimpa).
--   sort_order 101..203: frame baru tampil setelah frame lama, urut sesuai file ini.
--   Frame masuk Tema "Umum" (aktif), yang dibuat kalau belum ada.
--
-- Jalankan (setelah init.sql & seed_frames.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/seed_frames_2026-11.sql

CREATE TABLE IF NOT EXISTS seed_flags (
  key        TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $seed$
DECLARE
  v_theme BIGINT;
BEGIN
  IF EXISTS (SELECT 1 FROM seed_flags WHERE key = 'frames_2026_11_v1') THEN
    RAISE NOTICE 'seed_frames_2026-11: frames_2026_11_v1 sudah diterapkan - dilewati (editan admin tidak di-reset).';
    RETURN;
  END IF;

  -- Frame masuk Tema "Umum" (aktif), dibuat kalau belum ada. Nama Tema dicari
  -- tanpa membedakan huruf besar-kecil.
  INSERT INTO themes (name, is_active) VALUES ('Umum', 1) ON CONFLICT ((lower(name))) DO NOTHING;
  SELECT id INTO v_theme FROM themes WHERE lower(name) = lower('Umum');

  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-0d976a8b', 'Satin Ivory - Landscape 1 Foto', '/storage/frames/48f37fd4-dee7-4f22-98d1-342d8bb88891.png', '/storage/frames/48f37fd4-dee7-4f22-98d1-342d8bb88891.png', 1, 1448, 1086, '[{"x":127,"y":87,"width":1195,"height":745,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-0d976a8b', 'Group', 'Frame 01 (Satin Ivory), landscape 1 foto', '1.4 MB', 101, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Satin Ivory - Landscape 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-816ccff2', 'Satin Ivory - Landscape 3 Foto', '/storage/frames/1b0cf847-6159-453a-90c3-0b77470947ec.png', '/storage/frames/1b0cf847-6159-453a-90c3-0b77470947ec.png', 3, 1448, 1086, '[{"x":773,"y":84,"width":547,"height":401,"shape":"rect","id":"slot-1"},{"x":135,"y":537,"width":559,"height":412,"shape":"rect","id":"slot-2"},{"x":773,"y":537,"width":557,"height":412,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-816ccff2', 'Personal', 'Frame 01 (Satin Ivory), landscape 3 foto', '1.9 MB', 102, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Satin Ivory - Landscape 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-d297595c', 'Satin Ivory - Portrait 1 Foto', '/storage/frames/d5ce9611-da94-461a-9702-006cc3cdc51e.png', '/storage/frames/d5ce9611-da94-461a-9702-006cc3cdc51e.png', 1, 1122, 1402, '[{"x":110,"y":81,"width":865,"height":1046,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-d297595c', 'Group', 'Frame 01 (Satin Ivory), portrait 1 foto', '1.4 MB', 103, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Satin Ivory - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-46938aa6', 'Satin Ivory - Portrait 2 Foto', '/storage/frames/c7562841-554c-45ca-825b-50b4497a8481.png', '/storage/frames/c7562841-554c-45ca-825b-50b4497a8481.png', 2, 1122, 1402, '[{"x":97,"y":76,"width":928,"height":469,"shape":"rect","id":"slot-1"},{"x":97,"y":608,"width":928,"height":469,"shape":"rect","id":"slot-2"}]'::jsonb, 1, 'frame-46938aa6', 'Group', 'Frame 01 (Satin Ivory), portrait 2 foto', '1.5 MB', 104, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Satin Ivory - Portrait 2 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-7ee81b71', 'Satin Ivory - Strip 3 Foto', '/storage/frames/a5c08101-e0eb-42bf-9bf5-6c72c3fd6e4c.png', '/storage/frames/a5c08101-e0eb-42bf-9bf5-6c72c3fd6e4c.png', 3, 941, 1672, '[{"x":113,"y":97,"width":716,"height":381,"shape":"rect","id":"slot-1"},{"x":113,"y":557,"width":716,"height":357,"shape":"rect","id":"slot-2"},{"x":113,"y":981,"width":716,"height":366,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-7ee81b71', 'Personal', 'Frame 01 (Satin Ivory), strip 3 foto', '1.6 MB', 105, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Satin Ivory - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-2ff91588', 'Red Peony - Landscape 1 Foto', '/storage/frames/10c3e028-7a9b-4c85-bc6b-708cfd1cf944.png', '/storage/frames/10c3e028-7a9b-4c85-bc6b-708cfd1cf944.png', 1, 2400, 1610, '[{"x":290,"y":186,"width":1823,"height":918,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-2ff91588', 'Group', 'Frame 02 (Red Peony), landscape 1 foto', '4.5 MB', 106, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Red Peony - Landscape 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-7196651a', 'Red Peony - Landscape 3 Foto', '/storage/frames/be7faba5-bd80-4d86-971c-3eef96ae4445.png', '/storage/frames/be7faba5-bd80-4d86-971c-3eef96ae4445.png', 3, 2400, 1610, '[{"x":177,"y":146,"width":953,"height":593,"shape":"rect","id":"slot-1"},{"x":177,"y":870,"width":954,"height":574,"shape":"rect","id":"slot-2"},{"x":1272,"y":870,"width":954,"height":574,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-7196651a', 'Personal', 'Frame 02 (Red Peony), landscape 3 foto', '4.5 MB', 107, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Red Peony - Landscape 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-01bd59e1', 'Red Peony - Portrait 1 Foto', '/storage/frames/e11ec8ee-6490-4ce0-be1e-6e6cf0fe16db.png', '/storage/frames/e11ec8ee-6490-4ce0-be1e-6e6cf0fe16db.png', 1, 1792, 2400, '[{"x":275,"y":201,"width":1242,"height":1465,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-01bd59e1', 'Group', 'Frame 02 (Red Peony), portrait 1 foto', '5.2 MB', 108, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Red Peony - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-3baf4acc', 'Red Peony - Portrait 2 Foto', '/storage/frames/83cb884a-83c6-4c51-a87d-b8a373df8e70.png', '/storage/frames/83cb884a-83c6-4c51-a87d-b8a373df8e70.png', 2, 1792, 2400, '[{"x":245,"y":154,"width":1302,"height":781,"shape":"rect","id":"slot-1"},{"x":245,"y":1098,"width":1302,"height":782,"shape":"rect","id":"slot-2"}]'::jsonb, 1, 'frame-3baf4acc', 'Group', 'Frame 02 (Red Peony), portrait 2 foto', '4.7 MB', 109, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Red Peony - Portrait 2 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-6c408206', 'Red Peony - Portrait 3 Foto Susun', '/storage/frames/a5143fdb-8693-4b9a-b214-abacf80dfc49.png', '/storage/frames/a5143fdb-8693-4b9a-b214-abacf80dfc49.png', 3, 1792, 2400, '[{"x":464,"y":191,"width":864,"height":465,"shape":"rect","id":"slot-1"},{"x":464,"y":763,"width":864,"height":465,"shape":"rect","id":"slot-2"},{"x":464,"y":1335,"width":864,"height":465,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-6c408206', 'Personal', 'Frame 02 (Red Peony), portrait 3 foto', '4.5 MB', 110, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Red Peony - Portrait 3 Foto Susun')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-4dedf9e0', 'Minimalist White - Kolase 4 Foto', '/storage/frames/fb3bfd10-ab60-4912-9da1-e1bd94415cdb.png', '/storage/frames/fb3bfd10-ab60-4912-9da1-e1bd94415cdb.png', 4, 1200, 1800, '[{"x":43,"y":110,"width":543,"height":648,"shape":"rect","id":"slot-1"},{"x":615,"y":110,"width":543,"height":648,"shape":"rect","id":"slot-2"},{"x":43,"y":790,"width":543,"height":648,"shape":"rect","id":"slot-3"},{"x":615,"y":790,"width":543,"height":648,"shape":"rect","id":"slot-4"}]'::jsonb, 1, 'frame-4dedf9e0', 'Personal', 'Frame 03 (Minimalist White), kolase 4 foto', '16.5 KB', 111, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Minimalist White - Kolase 4 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-172b437b', 'Minimalist White - Portrait 1 Foto', '/storage/frames/5ecc7de9-bccc-4665-ac5d-c5a5d25183d9.png', '/storage/frames/5ecc7de9-bccc-4665-ac5d-c5a5d25183d9.png', 1, 1200, 1800, '[{"x":110,"y":125,"width":981,"height":1316,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-172b437b', 'Group', 'Frame 03 (Minimalist White), portrait 1 foto', '15.2 KB', 112, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Minimalist White - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-4f4a05f9', 'Minimalist White - Strip 3 Foto', '/storage/frames/ca15f6bf-dd97-4514-a858-14170aa5763f.png', '/storage/frames/ca15f6bf-dd97-4514-a858-14170aa5763f.png', 3, 800, 2400, '[{"x":60,"y":121,"width":680,"height":573,"shape":"rect","id":"slot-1"},{"x":60,"y":734,"width":680,"height":573,"shape":"rect","id":"slot-2"},{"x":60,"y":1348,"width":680,"height":573,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-4f4a05f9', 'Personal', 'Frame 03 (Minimalist White), strip 3 foto', '16.7 KB', 113, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Minimalist White - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e12073a9', 'Ribbon Line Art - Landscape 3 Foto', '/storage/frames/cd5384b6-f8ed-4b4f-ada9-a5bd0bd0aa3a.png', '/storage/frames/cd5384b6-f8ed-4b4f-ada9-a5bd0bd0aa3a.png', 3, 2400, 1610, '[{"x":165,"y":193,"width":1682,"height":569,"shape":"rect","id":"slot-1"},{"x":165,"y":849,"width":823,"height":568,"shape":"rect","id":"slot-2"},{"x":1099,"y":849,"width":792,"height":568,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-e12073a9', 'Personal', 'Frame 04 (Ribbon Line Art), landscape 3 foto', '1.7 MB', 114, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Ribbon Line Art - Landscape 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-8c5b62d3', 'Ribbon Line Art - Portrait 1 Foto', '/storage/frames/9deda424-1959-4d7e-b6f4-da625fe2e8de.png', '/storage/frames/9deda424-1959-4d7e-b6f4-da625fe2e8de.png', 1, 1610, 2400, '[{"x":177,"y":435,"width":1035,"height":1372,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-8c5b62d3', 'Group', 'Frame 04 (Ribbon Line Art), portrait 1 foto', '1.6 MB', 115, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Ribbon Line Art - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-b4341931', 'Ribbon Line Art - Portrait 1 Foto v2', '/storage/frames/d51580a9-ffb7-4f47-b9df-500f6c58856b.png', '/storage/frames/d51580a9-ffb7-4f47-b9df-500f6c58856b.png', 1, 1610, 2400, '[{"x":169,"y":442,"width":1273,"height":1779,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-b4341931', 'Group', 'Frame 04 (Ribbon Line Art), portrait 1 foto', '1.6 MB', 116, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Ribbon Line Art - Portrait 1 Foto v2')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-d4febb7a', 'Ribbon Line Art - Strip 3 Foto', '/storage/frames/65eda481-e029-46f3-9bc1-909524fefc73.png', '/storage/frames/65eda481-e029-46f3-9bc1-909524fefc73.png', 3, 793, 2400, '[{"x":76,"y":467,"width":644,"height":536,"shape":"rect","id":"slot-1"},{"x":76,"y":1100,"width":644,"height":536,"shape":"rect","id":"slot-2"},{"x":76,"y":1731,"width":644,"height":538,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-d4febb7a', 'Personal', 'Frame 04 (Ribbon Line Art), strip 3 foto', '660.1 KB', 117, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Ribbon Line Art - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-28d082eb', 'Blue Leaf Sketch - Landscape 1 Foto', '/storage/frames/841ae092-233c-4c58-ab5a-55771594af91.png', '/storage/frames/841ae092-233c-4c58-ab5a-55771594af91.png', 1, 2400, 1510, '[{"x":160,"y":190,"width":2080,"height":980,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-28d082eb', 'Group', 'Frame 05 (Blue Leaf Sketch), landscape 1 foto', '141.8 KB', 118, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Leaf Sketch - Landscape 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-3225ba7b', 'Blue Leaf Sketch - Portrait 1 Foto', '/storage/frames/6aa8eec6-06d1-487c-9bc0-1200256c07e6.png', '/storage/frames/6aa8eec6-06d1-487c-9bc0-1200256c07e6.png', 1, 1200, 1600, '[{"x":115,"y":170,"width":970,"height":1000,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-3225ba7b', 'Group', 'Frame 05 (Blue Leaf Sketch), portrait 1 foto', '98.1 KB', 119, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Leaf Sketch - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-b0f0047e', 'Blue Leaf Sketch - Portrait 3 Foto', '/storage/frames/6e902e34-c0d4-4022-a848-589d333c149d.png', '/storage/frames/6e902e34-c0d4-4022-a848-589d333c149d.png', 3, 1500, 2100, '[{"x":115,"y":205,"width":1270,"height":850,"shape":"rect","id":"slot-1"},{"x":115,"y":1090,"width":616,"height":400,"shape":"rect","id":"slot-2"},{"x":768,"y":1090,"width":617,"height":400,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-b0f0047e', 'Personal', 'Frame 05 (Blue Leaf Sketch), portrait 3 foto', '145.9 KB', 120, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Leaf Sketch - Portrait 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-c0d90302', 'Blue Leaf Sketch - Strip 3 Foto', '/storage/frames/3280c1fc-6b4c-4e44-81cb-5beaddcf5d01.png', '/storage/frames/3280c1fc-6b4c-4e44-81cb-5beaddcf5d01.png', 3, 900, 2400, '[{"x":90,"y":190,"width":720,"height":535,"shape":"rect","id":"slot-1"},{"x":90,"y":770,"width":720,"height":535,"shape":"rect","id":"slot-2"},{"x":90,"y":1350,"width":720,"height":535,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-c0d90302', 'Personal', 'Frame 05 (Blue Leaf Sketch), strip 3 foto', '70.7 KB', 121, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Leaf Sketch - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-04792058', 'Burgundy Gold Chain - Landscape 1 Foto', '/storage/frames/63b5b5bc-8cba-414d-8265-536e05de5a3b.png', '/storage/frames/63b5b5bc-8cba-414d-8265-536e05de5a3b.png', 1, 1536, 1024, '[{"x":135,"y":114,"width":1267,"height":653,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-04792058', 'Group', 'Frame 06 (Burgundy Gold Chain), landscape 1 foto', '2.0 MB', 122, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Burgundy Gold Chain - Landscape 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-823e0bab', 'Burgundy Gold Chain - Landscape 4 Foto', '/storage/frames/718bda8a-ce9e-449c-9835-0cf7baeb059b.png', '/storage/frames/718bda8a-ce9e-449c-9835-0cf7baeb059b.png', 4, 1536, 1024, '[{"x":699,"y":72,"width":763,"height":530,"shape":"rect","id":"slot-1"},{"x":65,"y":645,"width":440,"height":305,"shape":"rect","id":"slot-2"},{"x":544,"y":645,"width":439,"height":305,"shape":"rect","id":"slot-3"},{"x":1024,"y":647,"width":440,"height":305,"shape":"rect","id":"slot-4"}]'::jsonb, 1, 'frame-823e0bab', 'Personal', 'Frame 06 (Burgundy Gold Chain), landscape 4 foto', '1.8 MB', 123, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Burgundy Gold Chain - Landscape 4 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-a83b0867', 'Burgundy Gold Chain - Portrait 1 Foto', '/storage/frames/b4690aea-3284-4c6b-a895-02addf90f0ed.png', '/storage/frames/b4690aea-3284-4c6b-a895-02addf90f0ed.png', 1, 1024, 1536, '[{"x":97,"y":120,"width":853,"height":1012,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-a83b0867', 'Group', 'Frame 06 (Burgundy Gold Chain), portrait 1 foto', '1.7 MB', 124, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Burgundy Gold Chain - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-088ef883', 'Burgundy Gold Chain - Portrait 3 Foto', '/storage/frames/1843f0fb-5ca2-4c78-8974-c21399245a1a.png', '/storage/frames/1843f0fb-5ca2-4c78-8974-c21399245a1a.png', 3, 1024, 1536, '[{"x":85,"y":108,"width":855,"height":598,"shape":"rect","id":"slot-1"},{"x":81,"y":765,"width":403,"height":417,"shape":"rect","id":"slot-2"},{"x":540,"y":765,"width":403,"height":417,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-088ef883', 'Personal', 'Frame 06 (Burgundy Gold Chain), portrait 3 foto', '1.9 MB', 125, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Burgundy Gold Chain - Portrait 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-cbe19357', 'Burgundy Gold Chain - Strip 3 Foto', '/storage/frames/a9dd4dbd-ce2f-4c6f-ad7d-3a0d2bc69e34.png', '/storage/frames/a9dd4dbd-ce2f-4c6f-ad7d-3a0d2bc69e34.png', 3, 841, 1870, '[{"x":68,"y":119,"width":639,"height":500,"shape":"rect","id":"slot-1"},{"x":69,"y":699,"width":636,"height":498,"shape":"rect","id":"slot-2"},{"x":69,"y":1276,"width":635,"height":297,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-cbe19357', 'Personal', 'Frame 06 (Burgundy Gold Chain), strip 3 foto', '1.6 MB', 126, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Burgundy Gold Chain - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-43b7df21', 'Greenery - Landscape 1 Foto', '/storage/frames/21e5eb03-e529-4846-9004-3f58208cab1d.png', '/storage/frames/21e5eb03-e529-4846-9004-3f58208cab1d.png', 1, 2048, 1373, '[{"x":181,"y":138,"width":1684,"height":941,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-43b7df21', 'Group', 'Frame 07 (Greenery), landscape 1 foto', '1.4 MB', 127, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Greenery - Landscape 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-9111f735', 'Greenery - Landscape 3 Foto', '/storage/frames/cac772d5-f4bb-4641-91ec-4e8101011d75.png', '/storage/frames/cac772d5-f4bb-4641-91ec-4e8101011d75.png', 3, 2048, 1373, '[{"x":1063,"y":109,"width":828,"height":545,"shape":"rect","id":"slot-1"},{"x":165,"y":721,"width":828,"height":541,"shape":"rect","id":"slot-2"},{"x":1063,"y":721,"width":828,"height":541,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-9111f735', 'Personal', 'Frame 07 (Greenery), landscape 3 foto', '1.6 MB', 128, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Greenery - Landscape 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e30c07ba', 'Greenery - Strip 3 Foto', '/storage/frames/2787ad3e-d84d-4afd-9cea-263db7d2440b.png', '/storage/frames/2787ad3e-d84d-4afd-9cea-263db7d2440b.png', 3, 676, 2048, '[{"x":55,"y":128,"width":580,"height":446,"shape":"rect","id":"slot-1"},{"x":55,"y":649,"width":579,"height":453,"shape":"rect","id":"slot-2"},{"x":55,"y":1177,"width":579,"height":448,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-e30c07ba', 'Personal', 'Frame 07 (Greenery), strip 3 foto', '794.1 KB', 129, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Greenery - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-82c12ee6', 'Cinema Filmstrip - Filmstrip 2 Foto', '/storage/frames/4b2e3105-7da6-419a-a557-dcc884bd070b.png', '/storage/frames/4b2e3105-7da6-419a-a557-dcc884bd070b.png', 2, 1599, 2400, '[{"x":122,"y":55,"width":1355,"height":904,"shape":"rect","id":"slot-1"},{"x":122,"y":1000,"width":1355,"height":909,"shape":"rect","id":"slot-2"}]'::jsonb, 1, 'frame-82c12ee6', 'Group', 'Frame 08 (Cinema Filmstrip), filmstrip 2 foto', '346.8 KB', 130, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Cinema Filmstrip - Filmstrip 2 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-99f13652', 'Cinema Filmstrip - Filmstrip 3 Foto', '/storage/frames/501c8932-5567-4661-8d30-55ddb082c926.png', '/storage/frames/501c8932-5567-4661-8d30-55ddb082c926.png', 3, 800, 2400, '[{"x":80,"y":67,"width":638,"height":427,"shape":"rect","id":"slot-1"},{"x":80,"y":538,"width":638,"height":432,"shape":"rect","id":"slot-2"},{"x":80,"y":1009,"width":638,"height":432,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-99f13652', 'Personal', 'Frame 08 (Cinema Filmstrip), filmstrip 3 foto', '263.5 KB', 131, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Cinema Filmstrip - Filmstrip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-b5366f4d', 'Cream Floral - Landscape 1 Foto', '/storage/frames/f7def08e-a2f5-4e40-a6f6-21577a73b938.png', '/storage/frames/f7def08e-a2f5-4e40-a6f6-21577a73b938.png', 1, 2400, 1610, '[{"x":142,"y":145,"width":2109,"height":990,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-b5366f4d', 'Group', 'Frame 09 (Cream Floral), landscape 1 foto', '3.0 MB', 132, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Cream Floral - Landscape 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e4e886e1', 'Cream Floral - Landscape 3 Foto', '/storage/frames/ce3ef4f8-cb41-460a-b45a-ff6445fb9863.png', '/storage/frames/ce3ef4f8-cb41-460a-b45a-ff6445fb9863.png', 3, 2400, 1610, '[{"x":103,"y":95,"width":1056,"height":668,"shape":"rect","id":"slot-1"},{"x":103,"y":843,"width":1057,"height":655,"shape":"rect","id":"slot-2"},{"x":1243,"y":843,"width":1057,"height":655,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-e4e886e1', 'Personal', 'Frame 09 (Cream Floral), landscape 3 foto', '3.0 MB', 133, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Cream Floral - Landscape 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-6d725df1', 'Cream Floral - Portrait 1 Foto', '/storage/frames/1b44d089-9c44-4f80-87ed-136b93e2a083.png', '/storage/frames/1b44d089-9c44-4f80-87ed-136b93e2a083.png', 1, 1792, 2400, '[{"x":157,"y":141,"width":1477,"height":1596,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-6d725df1', 'Group', 'Frame 09 (Cream Floral), portrait 1 foto', '3.2 MB', 134, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Cream Floral - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-47938943', 'Cream Floral - Portrait 3 Foto', '/storage/frames/a1ff6b8c-4c30-4783-b78a-00391822b2d1.png', '/storage/frames/a1ff6b8c-4c30-4783-b78a-00391822b2d1.png', 3, 1610, 2400, '[{"x":123,"y":107,"width":1359,"height":823,"shape":"rect","id":"slot-1"},{"x":123,"y":1045,"width":628,"height":648,"shape":"rect","id":"slot-2"},{"x":853,"y":1045,"width":628,"height":648,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-47938943', 'Personal', 'Frame 09 (Cream Floral), portrait 3 foto', '2.8 MB', 135, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Cream Floral - Portrait 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-73b27332', 'Cream Floral - Strip 3 Foto', '/storage/frames/61f56a26-446d-4454-8364-ae7f807b0624.png', '/storage/frames/61f56a26-446d-4454-8364-ae7f807b0624.png', 3, 793, 2400, '[{"x":79,"y":83,"width":633,"height":570,"shape":"rect","id":"slot-1"},{"x":79,"y":719,"width":633,"height":573,"shape":"rect","id":"slot-2"},{"x":79,"y":1358,"width":633,"height":581,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-73b27332', 'Personal', 'Frame 09 (Cream Floral), strip 3 foto', '1.1 MB', 136, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Cream Floral - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-5de4c7a3', 'Blue Roses - Landscape 1 Foto', '/storage/frames/7184bbb5-43fa-4388-ade8-c950094c246c.png', '/storage/frames/7184bbb5-43fa-4388-ade8-c950094c246c.png', 1, 2400, 1610, '[{"x":228,"y":179,"width":1945,"height":1006,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-5de4c7a3', 'Group', 'Frame 10 (Blue Roses), landscape 1 foto', '3.3 MB', 137, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Roses - Landscape 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-cb9de583', 'Blue Roses - Landscape 3 Foto', '/storage/frames/69ead127-affa-4f30-b25e-50f3e755383d.png', '/storage/frames/69ead127-affa-4f30-b25e-50f3e755383d.png', 3, 2400, 1610, '[{"x":154,"y":141,"width":980,"height":607,"shape":"rect","id":"slot-1"},{"x":154,"y":863,"width":980,"height":581,"shape":"rect","id":"slot-2"},{"x":1263,"y":863,"width":981,"height":581,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-cb9de583', 'Personal', 'Frame 10 (Blue Roses), landscape 3 foto', '3.8 MB', 138, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Roses - Landscape 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-bdb103e8', 'Blue Roses - Portrait 1 Foto', '/storage/frames/24dd1ab9-00ba-477c-b2b0-5be8bd80db8a.png', '/storage/frames/24dd1ab9-00ba-477c-b2b0-5be8bd80db8a.png', 1, 1610, 2400, '[{"x":203,"y":249,"width":1204,"height":1569,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-bdb103e8', 'Group', 'Frame 10 (Blue Roses), portrait 1 foto', '3.5 MB', 139, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Roses - Portrait 1 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f665fa26', 'Blue Roses - Strip 3 Foto', '/storage/frames/cea29d18-e96d-4974-90eb-279bf68e8b66.png', '/storage/frames/cea29d18-e96d-4974-90eb-279bf68e8b66.png', 3, 793, 2400, '[{"x":72,"y":99,"width":649,"height":459,"shape":"rect","id":"slot-1"},{"x":72,"y":629,"width":649,"height":458,"shape":"rect","id":"slot-2"},{"x":72,"y":1160,"width":650,"height":459,"shape":"rect","id":"slot-3"}]'::jsonb, 1, 'frame-f665fa26', 'Personal', 'Frame 10 (Blue Roses), strip 3 foto', '1.3 MB', 140, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Blue Roses - Strip 3 Foto')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-0ca2c49a', 'Graduation Bauhaus 4R', '/storage/frames/5ecf791e-f885-403a-b618-84477b2dc477.png', '/storage/frames/5ecf791e-f885-403a-b618-84477b2dc477.png', 1, 1200, 1800, '[{"x":0,"y":0,"width":1200,"height":1800,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-0ca2c49a', 'Group', 'Frame 11 Graduation, 1 foto penuh (4R)', '33.2 KB', 141, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Bauhaus 4R')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-bd2007eb', 'Graduation Classic 4R', '/storage/frames/2a0a5bcb-9ed2-48d8-8de0-6b59a863c04b.png', '/storage/frames/2a0a5bcb-9ed2-48d8-8de0-6b59a863c04b.png', 1, 1200, 1800, '[{"x":0,"y":0,"width":1200,"height":1800,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-bd2007eb', 'Group', 'Frame 11 Graduation, 1 foto penuh (4R)', '27.6 KB', 142, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Classic 4R')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f106e9a4', 'Wedding Botanical Vine 4R', '/storage/frames/c5a6cc5c-5806-476d-88a0-b76314e05703.png', '/storage/frames/c5a6cc5c-5806-476d-88a0-b76314e05703.png', 1, 1200, 1800, '[{"x":0,"y":0,"width":1200,"height":1800,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-f106e9a4', 'Group', 'Frame 11 Wedding, 1 foto penuh (4R)', '54.7 KB', 143, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Botanical Vine 4R')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-41e1979f', 'Wedding Minimalist Elegant 4R', '/storage/frames/5941dc5c-325c-499a-8478-453a487e2ae7.png', '/storage/frames/5941dc5c-325c-499a-8478-453a487e2ae7.png', 1, 1200, 1800, '[{"x":0,"y":0,"width":1200,"height":1800,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-41e1979f', 'Group', 'Frame 11 Wedding, 1 foto penuh (4R)', '26.6 KB', 144, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Minimalist Elegant 4R')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-83d88a03', 'Wedding Polaroid 4R', '/storage/frames/18501420-5929-4b33-8f8f-fbe709ae1f7f.png', '/storage/frames/18501420-5929-4b33-8f8f-fbe709ae1f7f.png', 1, 1200, 1800, '[{"x":0,"y":0,"width":1200,"height":1800,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-83d88a03', 'Group', 'Frame 11 Wedding, 1 foto penuh (4R)', '33.4 KB', 145, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Polaroid 4R')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-a1c37076', 'Graduation Boho Dreamer', '/storage/frames/3f83dcd2-6d95-4439-8510-0d448deac742.png', '/storage/frames/3f83dcd2-6d95-4439-8510-0d448deac742.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-a1c37076', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '35.0 KB', 146, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Boho Dreamer')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-213894dc', 'Graduation Chalkboard Doodles', '/storage/frames/ba76e41b-b66e-4564-ad62-25b19045ac45.png', '/storage/frames/ba76e41b-b66e-4564-ad62-25b19045ac45.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-213894dc', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '30.1 KB', 147, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Chalkboard Doodles')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-bbba184a', 'Graduation Cosmic Astronaut', '/storage/frames/0b7f4fa1-d817-4658-97ab-97549b2bd58d.png', '/storage/frames/0b7f4fa1-d817-4658-97ab-97549b2bd58d.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-bbba184a', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '31.5 KB', 148, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Cosmic Astronaut')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f914ff62', 'Graduation Cyberpunk Glitch', '/storage/frames/417873b4-7d26-46b7-9fe7-be176fa96830.png', '/storage/frames/417873b4-7d26-46b7-9fe7-be176fa96830.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-f914ff62', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '33.2 KB', 149, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Cyberpunk Glitch')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-56b2c2aa', 'Graduation Dark Academia', '/storage/frames/3326047e-4e2e-425c-8f11-2845e05bb707.png', '/storage/frames/3326047e-4e2e-425c-8f11-2845e05bb707.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-56b2c2aa', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '28.9 KB', 150, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Dark Academia')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-69f3abe5', 'Graduation Dynamic Tilted', '/storage/frames/9e542054-6b66-48a5-882e-c74ee84f7b5d.png', '/storage/frames/9e542054-6b66-48a5-882e-c74ee84f7b5d.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-69f3abe5', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '104.8 KB', 151, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Dynamic Tilted')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f701f273', 'Graduation Editorial Magazine', '/storage/frames/c4e4b62d-7a3a-47c6-ac4e-763aefe67632.png', '/storage/frames/c4e4b62d-7a3a-47c6-ac4e-763aefe67632.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-f701f273', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '25.8 KB', 152, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Editorial Magazine')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-88f61c28', 'Graduation Fantasy RPG', '/storage/frames/4df1430a-ab9b-430d-85ac-decb12f7e5cb.png', '/storage/frames/4df1430a-ab9b-430d-85ac-decb12f7e5cb.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-88f61c28', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '28.9 KB', 153, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Fantasy RPG')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-156313ee', 'Graduation Flight Ticket', '/storage/frames/ba7220eb-bdbe-4b50-b45b-d1da026d6c70.png', '/storage/frames/ba7220eb-bdbe-4b50-b45b-d1da026d6c70.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-156313ee', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '34.8 KB', 154, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Flight Ticket')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-d5552123', 'Graduation Floating Corner', '/storage/frames/9de133b5-b2cd-4714-ada9-b96f78da5db3.png', '/storage/frames/9de133b5-b2cd-4714-ada9-b96f78da5db3.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-d5552123', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '23.5 KB', 155, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Floating Corner')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e7561042', 'Graduation Kawaii Bear', '/storage/frames/523d053d-550b-4090-9cc3-9e4ce03bca2e.png', '/storage/frames/523d053d-550b-4090-9cc3-9e4ce03bca2e.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e7561042', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '35.4 KB', 156, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Kawaii Bear')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-a09e1a7f', 'Graduation Kawaii Doodle', '/storage/frames/67422fc3-036a-4fc1-a41e-c2f530d09c71.png', '/storage/frames/67422fc3-036a-4fc1-a41e-c2f530d09c71.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-a09e1a7f', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '45.4 KB', 157, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Kawaii Doodle')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-386409fc', 'Graduation Manga Action', '/storage/frames/a252b264-a556-4204-866e-02609ed2234e.png', '/storage/frames/a252b264-a556-4204-866e-02609ed2234e.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-386409fc', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '45.1 KB', 158, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Manga Action')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f63ed7d5', 'Graduation Minimalist Elegant', '/storage/frames/5a48eb04-6b96-4dd1-9076-ef92c80cfa48.png', '/storage/frames/5a48eb04-6b96-4dd1-9076-ef92c80cfa48.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-f63ed7d5', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '29.5 KB', 159, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Minimalist Elegant')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e795ad32', 'Graduation Minimalist Ribbon', '/storage/frames/4b1bc9e0-3985-414c-b33c-bb1764c0dbdf.png', '/storage/frames/4b1bc9e0-3985-414c-b33c-bb1764c0dbdf.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e795ad32', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '27.3 KB', 160, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Minimalist Ribbon')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-d55e8b54', 'Graduation Modern Bauhaus', '/storage/frames/663eb00b-5ebb-4123-9511-c9fd5dbdc80b.png', '/storage/frames/663eb00b-5ebb-4123-9511-c9fd5dbdc80b.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-d55e8b54', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '33.1 KB', 161, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Modern Bauhaus')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-2c9338ec', 'Graduation Navy Toga Stars', '/storage/frames/8d5ab00f-419f-405d-86f0-9346f912e88c.png', '/storage/frames/8d5ab00f-419f-405d-86f0-9346f912e88c.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-2c9338ec', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '45.5 KB', 162, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Navy Toga Stars')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-b2369d58', 'Graduation Neon Cyber', '/storage/frames/3e94ace9-598e-4acf-9d12-660d4437a6e4.png', '/storage/frames/3e94ace9-598e-4acf-9d12-660d4437a6e4.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-b2369d58', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '27.8 KB', 163, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Neon Cyber')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-14ba9274', 'Graduation Neon Synthwave', '/storage/frames/2dc018d0-6cd5-41ef-958d-cd21dd3773de.png', '/storage/frames/2dc018d0-6cd5-41ef-958d-cd21dd3773de.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-14ba9274', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '38.0 KB', 164, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Neon Synthwave')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e574229d', 'Graduation Newspaper', '/storage/frames/860a450c-8c1b-4d06-aa4f-02feded12b51.png', '/storage/frames/860a450c-8c1b-4d06-aa4f-02feded12b51.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e574229d', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '39.1 KB', 165, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Newspaper')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e3b77a1f', 'Graduation Offset Geometric', '/storage/frames/b4eb05bf-3592-48a0-9c75-3291631915ac.png', '/storage/frames/b4eb05bf-3592-48a0-9c75-3291631915ac.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e3b77a1f', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '24.3 KB', 166, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Offset Geometric')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-c6f26b86', 'Graduation Retro Mixtape', '/storage/frames/6b1e1745-b66b-492c-857a-df3a79345bce.png', '/storage/frames/6b1e1745-b66b-492c-857a-df3a79345bce.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-c6f26b86', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '35.1 KB', 167, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Retro Mixtape')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-4b48cc56', 'Graduation Retro Pixel', '/storage/frames/bc78259c-abe5-4b58-859d-eb60a02a2ae0.png', '/storage/frames/bc78259c-abe5-4b58-859d-eb60a02a2ae0.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-4b48cc56', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '25.5 KB', 168, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Retro Pixel')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-04213ace', 'Graduation Social Media', '/storage/frames/4b156c76-1c9c-4011-9e3c-365c0c9b2aa8.png', '/storage/frames/4b156c76-1c9c-4011-9e3c-365c0c9b2aa8.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-04213ace', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '41.0 KB', 169, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Social Media')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-5ab158ee', 'Graduation Tarot Card', '/storage/frames/1f4e6946-f346-4e45-a8e4-17417710a102.png', '/storage/frames/1f4e6946-f346-4e45-a8e4-17417710a102.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-5ab158ee', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '28.8 KB', 170, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Tarot Card')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-ab4dff48', 'Graduation Terminal Hacker', '/storage/frames/74966bbb-4080-4047-b60a-4dbbf4689c50.png', '/storage/frames/74966bbb-4080-4047-b60a-4dbbf4689c50.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-ab4dff48', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '27.4 KB', 171, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Terminal Hacker')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-c5783b6e', 'Graduation Torn Paper', '/storage/frames/e0608113-0825-4df4-8011-9b8642e2d371.png', '/storage/frames/e0608113-0825-4df4-8011-9b8642e2d371.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-c5783b6e', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '31.0 KB', 172, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Torn Paper')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-a81886ec', 'Graduation Tropical Celebration', '/storage/frames/4cbdda95-717a-4cbe-95cf-96762acfebcf.png', '/storage/frames/4cbdda95-717a-4cbe-95cf-96762acfebcf.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-a81886ec', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '49.6 KB', 173, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Tropical Celebration')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-579162cc', 'Graduation Vintage Ticket', '/storage/frames/39747f56-2fc2-4085-a535-a771f59ee9f5.png', '/storage/frames/39747f56-2fc2-4085-a535-a771f59ee9f5.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-579162cc', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '34.2 KB', 174, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Vintage Ticket')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-6ee7f99a', 'Graduation Wanted Poster', '/storage/frames/7c2c41a4-baa1-45db-836b-772415a955e9.png', '/storage/frames/7c2c41a4-baa1-45db-836b-772415a955e9.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-6ee7f99a', 'Group', 'Frame 11 Graduation, 1 foto penuh (9:16)', '32.4 KB', 175, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Graduation Wanted Poster')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-5f85ea01', 'Wedding Art Deco', '/storage/frames/150ebc46-c038-4862-8e95-8227902b8c1b.png', '/storage/frames/150ebc46-c038-4862-8e95-8227902b8c1b.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-5f85ea01', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '17.8 KB', 176, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Art Deco')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-f0ef09a4', 'Wedding Asymmetric Botanical', '/storage/frames/71bac836-011c-4c67-bfa8-0d6e0f75ed6f.png', '/storage/frames/71bac836-011c-4c67-bfa8-0d6e0f75ed6f.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-f0ef09a4', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '26.0 KB', 177, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Asymmetric Botanical')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-143dbdf6', 'Wedding Batik Motif', '/storage/frames/1f1fac2d-2206-4faa-bda4-d36efe241ca1.png', '/storage/frames/1f1fac2d-2206-4faa-bda4-d36efe241ca1.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-143dbdf6', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '32.0 KB', 178, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Batik Motif')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-a47b44ea', 'Wedding Botanical Vine', '/storage/frames/dfd3f0e7-f98f-4a52-93cb-230e7d40852d.png', '/storage/frames/dfd3f0e7-f98f-4a52-93cb-230e7d40852d.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-a47b44ea', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '59.1 KB', 179, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Botanical Vine')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-0fcb3ba1', 'Wedding Celestial', '/storage/frames/2a079c8f-f6ef-449e-b7b0-b1e3717d7cc3.png', '/storage/frames/2a079c8f-f6ef-449e-b7b0-b1e3717d7cc3.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-0fcb3ba1', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '25.9 KB', 180, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Celestial')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e141263a', 'Wedding Classic Monogram', '/storage/frames/6f2fbe74-d67f-4cd8-90af-4bd5db20ddb6.png', '/storage/frames/6f2fbe74-d67f-4cd8-90af-4bd5db20ddb6.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e141263a', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '23.8 KB', 181, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Classic Monogram')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-247676c1', 'Wedding Continuous Line', '/storage/frames/4d2ffbea-1788-4d1d-994f-82e7828c2458.png', '/storage/frames/4d2ffbea-1788-4d1d-994f-82e7828c2458.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-247676c1', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '28.9 KB', 182, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Continuous Line')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-d8eecf74', 'Wedding Cozy Backyard', '/storage/frames/a08f778a-a1f1-4756-9b5d-3f66644aada8.png', '/storage/frames/a08f778a-a1f1-4756-9b5d-3f66644aada8.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-d8eecf74', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '37.1 KB', 183, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Cozy Backyard')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-4fe7a847', 'Wedding Cute Scrapbook', '/storage/frames/1f0b4126-b6e2-423b-ab2d-65a18bde1ccc.png', '/storage/frames/1f0b4126-b6e2-423b-ab2d-65a18bde1ccc.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-4fe7a847', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '30.6 KB', 184, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Cute Scrapbook')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-07885d5b', 'Wedding Doodle Love', '/storage/frames/5ed4e8e2-6d3b-4fcd-9da3-6bc87611260a.png', '/storage/frames/5ed4e8e2-6d3b-4fcd-9da3-6bc87611260a.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-07885d5b', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '39.2 KB', 185, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Doodle Love')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-b0340be6', 'Wedding Dreamy Clouds', '/storage/frames/4e65050d-cf0d-4cd3-8ccc-a1e2122da29a.png', '/storage/frames/4e65050d-cf0d-4cd3-8ccc-a1e2122da29a.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-b0340be6', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '33.2 KB', 186, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Dreamy Clouds')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-134234a8', 'Wedding Eco Rustic Herbarium', '/storage/frames/3f1cac93-7f30-4e2a-a7ec-c7cf041e386e.png', '/storage/frames/3f1cac93-7f30-4e2a-a7ec-c7cf041e386e.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-134234a8', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '32.4 KB', 187, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Eco Rustic Herbarium')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-4fc63b6a', 'Wedding Fluid Wave', '/storage/frames/a826fcb6-31f2-4d78-8632-6168f18b1417.png', '/storage/frames/a826fcb6-31f2-4d78-8632-6168f18b1417.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-4fc63b6a', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '90.3 KB', 188, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Fluid Wave')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-118fc1be', 'Wedding Marble RoseGold', '/storage/frames/3068995d-bd7f-4b3b-88a3-07fdbd908107.png', '/storage/frames/3068995d-bd7f-4b3b-88a3-07fdbd908107.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-118fc1be', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '63.6 KB', 189, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Marble RoseGold')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-7412abba', 'Wedding Minimal Origami', '/storage/frames/41316297-63d7-4e31-91e1-4cf52ac2f5f1.png', '/storage/frames/41316297-63d7-4e31-91e1-4cf52ac2f5f1.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-7412abba', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '17.9 KB', 190, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Minimal Origami')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-ab957ecc', 'Wedding Minimalist Elegant', '/storage/frames/948baa14-bf87-49ae-9578-33bdbc093c22.png', '/storage/frames/948baa14-bf87-49ae-9578-33bdbc093c22.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-ab957ecc', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '27.1 KB', 191, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Minimalist Elegant')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-fe04f275', 'Wedding Modern Arch', '/storage/frames/094dae0a-e269-4366-b849-097120a2f95f.png', '/storage/frames/094dae0a-e269-4366-b849-097120a2f95f.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-fe04f275', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '42.0 KB', 192, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Modern Arch')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-14bbb9f7', 'Wedding Moody Gothic', '/storage/frames/d86a4fcb-2d54-4ac6-a036-388a8cdcec2e.png', '/storage/frames/d86a4fcb-2d54-4ac6-a036-388a8cdcec2e.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-14bbb9f7', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '33.5 KB', 193, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Moody Gothic')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e95bfe03', 'Wedding Music Player', '/storage/frames/d10f0017-543e-4116-ae7b-89166a5f19a0.png', '/storage/frames/d10f0017-543e-4116-ae7b-89166a5f19a0.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e95bfe03', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '30.4 KB', 194, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Music Player')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-ce7082e0', 'Wedding Pastel Lovebirds', '/storage/frames/61f4fe7b-9c0f-4c21-b934-345ab1608a5b.png', '/storage/frames/61f4fe7b-9c0f-4c21-b934-345ab1608a5b.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-ce7082e0', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '34.8 KB', 195, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Pastel Lovebirds')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-87725156', 'Wedding Pearl Lace', '/storage/frames/74385176-2b7c-44ae-a0a3-a5ed4bc94152.png', '/storage/frames/74385176-2b7c-44ae-a0a3-a5ed4bc94152.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-87725156', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '31.0 KB', 196, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Pearl Lace')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-fb63af2e', 'Wedding Polaroid Memories', '/storage/frames/9de2f842-5bcd-4dd0-acbc-e3f27861df8d.png', '/storage/frames/9de2f842-5bcd-4dd0-acbc-e3f27861df8d.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-fb63af2e', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '32.4 KB', 197, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Polaroid Memories')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-354be99e', 'Wedding Pop Art', '/storage/frames/d2f15809-5a4e-478e-9404-3de71e077dea.png', '/storage/frames/d2f15809-5a4e-478e-9404-3de71e077dea.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-354be99e', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '66.1 KB', 198, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Pop Art')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-a8cf895a', 'Wedding Regency Bridgerton', '/storage/frames/828f36a7-d4f1-44c1-8967-407ce4704788.png', '/storage/frames/828f36a7-d4f1-44c1-8967-407ce4704788.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-a8cf895a', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '39.6 KB', 199, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Regency Bridgerton')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-6eb2947d', 'Wedding Retro Film', '/storage/frames/f81aaf60-c54e-412b-859f-3692492001f3.png', '/storage/frames/f81aaf60-c54e-412b-859f-3692492001f3.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-6eb2947d', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '28.0 KB', 200, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Retro Film')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e0d793b1', 'Wedding Stained Glass', '/storage/frames/435da84d-363b-4a83-9dc8-4b3e00ec362d.png', '/storage/frames/435da84d-363b-4a83-9dc8-4b3e00ec362d.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e0d793b1', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '23.5 KB', 201, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Stained Glass')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-e8dbcab9', 'Wedding Vintage Passport', '/storage/frames/0b3b473a-5367-4af6-81ea-08b17993d914.png', '/storage/frames/0b3b473a-5367-4af6-81ea-08b17993d914.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-e8dbcab9', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '40.5 KB', 202, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Vintage Passport')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, canvas_width, canvas_height, slots, is_active, frame_code, category, description, file_size, sort_order, theme_id)
  SELECT 'frame-92f25eac', 'Wedding Y2K Cyber', '/storage/frames/de792372-33db-4edd-bb16-95efd2f0584d.png', '/storage/frames/de792372-33db-4edd-bb16-95efd2f0584d.png', 1, 1080, 1920, '[{"x":0,"y":0,"width":1080,"height":1920,"shape":"rect","id":"slot-1"}]'::jsonb, 1, 'frame-92f25eac', 'Group', 'Frame 11 Wedding, 1 foto penuh (9:16)', '29.4 KB', 203, v_theme
  WHERE NOT EXISTS (SELECT 1 FROM frames WHERE name = 'Wedding Y2K Cyber')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO seed_flags (key) VALUES ('frames_2026_11_v1');
  RAISE NOTICE 'seed_frames_2026-11: frames_2026_11_v1 diterapkan (103 frame).';
END
$seed$;
