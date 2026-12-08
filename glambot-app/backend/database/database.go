package database

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"strings"

	_ "github.com/lib/pq"
)

type DBWrapper struct {
	inner *sql.DB
}

type TxWrapper struct {
	inner *sql.Tx
}

var DB *DBWrapper

func (d *DBWrapper) Exec(query string, args ...interface{}) (sql.Result, error) {
	return d.inner.Exec(rebindPostgres(query), args...)
}

func (d *DBWrapper) Query(query string, args ...interface{}) (*sql.Rows, error) {
	return d.inner.Query(rebindPostgres(query), args...)
}

func (d *DBWrapper) QueryRow(query string, args ...interface{}) *sql.Row {
	return d.inner.QueryRow(rebindPostgres(query), args...)
}

func (d *DBWrapper) Begin() (*TxWrapper, error) {
	tx, err := d.inner.Begin()
	if err != nil {
		return nil, err
	}
	return &TxWrapper{inner: tx}, nil
}

func (d *DBWrapper) Close() error {
	return d.inner.Close()
}

func (tx *TxWrapper) Exec(query string, args ...interface{}) (sql.Result, error) {
	return tx.inner.Exec(rebindPostgres(query), args...)
}

func (tx *TxWrapper) QueryRow(query string, args ...interface{}) *sql.Row {
	return tx.inner.QueryRow(rebindPostgres(query), args...)
}

func (tx *TxWrapper) Commit() error {
	return tx.inner.Commit()
}

func (tx *TxWrapper) Rollback() error {
	return tx.inner.Rollback()
}

func Init(databaseURL string) error {
	db, err := sql.Open("postgres", databaseURL)
	if err != nil {
		return fmt.Errorf("failed to open database: %w", err)
	}

	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(5)

	if err := db.Ping(); err != nil {
		return fmt.Errorf("failed to ping database: %w", err)
	}

	DB = &DBWrapper{inner: db}
	log.Printf("✅ Database connected: %s", sanitizeDatabaseURL(databaseURL))

	return runMigrations(DB)
}

func applyCompatibilityMigrations(db *DBWrapper) error {
	statements := []string{
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS package_code TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE sessions ALTER COLUMN category SET DEFAULT ''`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS discount INTEGER NOT NULL DEFAULT 0`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS final_price INTEGER NOT NULL DEFAULT 0`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS print_count INTEGER NOT NULL DEFAULT 3`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ`,
		// Google Drive: link folder publik hasil sesi + ID folder-nya. drive_url
		// kosong = upload belum selesai/tidak aktif.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS drive_url TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS drive_folder_id TEXT NOT NULL DEFAULT ''`,
		// drive_synced: semua artefak sesi (strip + GIF + foto) sudah dipastikan
		// ada di Drive. FALSE = masih ada yang gagal → retry job menyusulkannya.
		// DEFAULT-nya sengaja TRUE dulu lalu diturunkan ke FALSE: baris lama
		// (sebelum kolom ini ada) ikut ter-backfill TRUE dalam satu langkah,
		// jadi retry job tidak memborong ulang seluruh riwayat saat pertama
		// kali versi ini jalan. Sesi baru tetap mulai dari FALSE.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS drive_synced BOOLEAN NOT NULL DEFAULT TRUE`,
		`ALTER TABLE sessions ALTER COLUMN drive_synced SET DEFAULT FALSE`,
		// Filter strip yang dipilih user saat compose. Disimpan supaya GIF live
		// bisa menerapkan filter yang sama ke burst frame (frontend bake-in filter
		// ke hasil akhir, tapi burst mentah perlu difilter ulang server-side).
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS strip_filter TEXT NOT NULL DEFAULT 'original'`,
		// photoId urut slot (boleh duplikat) — sumber kebenaran slot→foto untuk
		// GIF live; photos.selected/position tak bisa wakili 1 foto di N slot.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS slot_photo_ids TEXT NOT NULL DEFAULT ''`,
		// Zoom/rotate/geser per slot dari photo editor, urut slot (sejajar
		// slot_photo_ids). Hasil akhir sudah baked-in di canvas export, tapi
		// burst GIF live mentah → generator butuh angkanya untuk membingkai
		// burst sama persis. Kosong = sesi lama, generator fallback cover-fit.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS slot_transforms TEXT NOT NULL DEFAULT ''`,
		// Registrasi pelanggan (ADR 0001): nama + email melekat pada sesi yang
		// dibayar, bukan akun. registered_at NULL = sesi tanpa registrasi.
		// Cleanup kedaluwarsa tidak menyentuh kolom ini (catatan kunjungan).
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS registration_name TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS registration_email TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ`,
		// Nomor WhatsApp opsional (sudah dinormalisasi, mis. 6281234567890);
		// kosong = tidak diisi. Dipakai staf untuk kirim link foto manual.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS registration_whatsapp TEXT NOT NULL DEFAULT ''`,
		// Waktu admin menekan "Hapus data registrasi". Terisi = registrasi
		// dihapus: nama/email/WhatsApp kosong, booth tidak boleh mengisinya
		// lagi, dan Kirim ulang ditolak. registered_at tetap sebagai riwayat.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS registration_deleted_at TIMESTAMPTZ`,
		// Heartbeat booth terakhir yang menyebut sesi ini (booth masih
		// menampilkannya). Dispatcher Email Foto memakainya untuk tahu sesi
		// tanpa strip belum selesai.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`,
		// Pengiriman Email Foto: satu catatan per sesi yang registrasi.
		// status pending|sent|failed|skipped; content = isi yang terkirim
		// (link_strip|strip|link). last_error = error terakhir atau alasan skip.
		`CREATE TABLE IF NOT EXISTS email_deliveries (
			session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
			recipient TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'pending'
				CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
			content TEXT NOT NULL DEFAULT ''
				CHECK (content IN ('', 'link_strip', 'strip', 'link')),
			attempts INTEGER NOT NULL DEFAULT 0,
			next_attempt_at TIMESTAMPTZ,
			last_error TEXT NOT NULL DEFAULT '',
			sent_at TIMESTAMPTZ,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,
		`CREATE INDEX IF NOT EXISTS idx_email_deliveries_pending ON email_deliveries (next_attempt_at) WHERE status = 'pending'`,
		// Sesi yang sudah registrasi sebelum tabel ini ada ikut mendapat catatan.
		`INSERT INTO email_deliveries (session_id, recipient)
			SELECT id, registration_email FROM sessions
			WHERE registered_at IS NOT NULL AND registration_email <> ''
			ON CONFLICT (session_id) DO NOTHING`,
		// Penanda foto raw yang sudah naik ke Drive (upload streaming per-capture)
		// — cegah dobel-upload, finalize tinggal kirim sisanya.
		`ALTER TABLE photos ADD COLUMN IF NOT EXISTS drive_uploaded BOOLEAN NOT NULL DEFAULT FALSE`,
		// Cloudflare R2 (lewat layanan pay.photorobot.id): link Halaman Hasil sesi,
		// penanda semua artefak sudah naik, dan penanda per foto raw. Sama seperti
		// drive_synced, r2_synced dibuat TRUE dulu lalu default-nya diturunkan ke
		// FALSE: sesi lama tidak diunggah ulang saat R2 pertama kali dinyalakan.
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS r2_url TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS r2_synced BOOLEAN NOT NULL DEFAULT TRUE`,
		`ALTER TABLE sessions ALTER COLUMN r2_synced SET DEFAULT FALSE`,
		`ALTER TABLE photos ADD COLUMN IF NOT EXISTS r2_uploaded BOOLEAN NOT NULL DEFAULT FALSE`,
		`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS qris_url TEXT`,
		`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS qris_raw_string TEXT`,
		`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`,
		`ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS min_price INTEGER NOT NULL DEFAULT 0`,
		`ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS max_uses INTEGER NOT NULL DEFAULT 1`,
		`ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS used_count INTEGER NOT NULL DEFAULT 0`,
		`ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ`,

		// ─── Admin: kolom tambahan yang dibutuhkan UI admin ───────────────────
		// Packages: UI admin pakai status enum 3-nilai (active|inactive|draft).
		// DB lama hanya punya is_active 0/1 → backfill status dari is_active.
		`ALTER TABLE packages ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`,
		`UPDATE packages SET status = CASE WHEN is_active = 1 THEN 'active' ELSE 'inactive' END WHERE status IS NULL OR status = ''`,

		// Packages: harga cetak ekstra per-paket (dulu di-hardcode "vip"=15000 di
		// kode). Sessions menyimpan snapshot harganya saat sesi dibuat.
		`ALTER TABLE packages ADD COLUMN IF NOT EXISTS print_unit_price INTEGER NOT NULL DEFAULT 0`,
		`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS print_unit_price INTEGER NOT NULL DEFAULT 0`,

		// Frames: UI admin butuh frame_code, category, description, file_size.
		`ALTER TABLE frames ADD COLUMN IF NOT EXISTS frame_code TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE frames ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Standard'`,
		`ALTER TABLE frames ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE frames ADD COLUMN IF NOT EXISTS file_size TEXT NOT NULL DEFAULT ''`,
		`UPDATE frames SET frame_code = id WHERE frame_code = ''`,

		// Kategori frame hanya 'Personal' / 'Group' (definisi di GLOSSARY.md).
		// WHERE dibatasi ke kategori lama → idempoten, tidak menimpa pilihan admin.
		`ALTER TABLE frames ALTER COLUMN category SET DEFAULT 'Personal'`,
		`UPDATE frames SET category = 'Personal' WHERE category NOT IN ('Personal', 'Group')`,

		// Admin accounts untuk login dashboard.
		`CREATE TABLE IF NOT EXISTS admins (
			id BIGSERIAL PRIMARY KEY,
			email TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL,
			name TEXT NOT NULL DEFAULT 'Admin',
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,

		// App settings key-value — dipakai admin untuk mengatur timer halaman
		// user (instruction/photo-editor/get-photos/done). Nilai disimpan sebagai
		// TEXT; handler config.go yang parse + isi default kalau key belum ada.
		`CREATE TABLE IF NOT EXISTS app_settings (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,

		// Backfill perilaku lama (vip = 15000/cetak) untuk instalasi baru. Migrasi
		// ini jalan tiap boot, jadi penanda print_price_backfilled yang membuatnya
		// sekali jalan: harga cetak 0 sesudah itu adalah pilihan admin. Saat Mode
		// Gratis aktif (free_mode_backup ada) harga 0 itu disengaja, jadi dilewati;
		// harga aslinya kembali dari backup saat Mode Gratis dimatikan.
		`UPDATE packages SET print_unit_price = 15000
		   WHERE code = 'vip'
		     AND NOT EXISTS (SELECT 1 FROM packages WHERE print_unit_price <> 0)
		     AND NOT EXISTS (SELECT 1 FROM app_settings WHERE key IN ('print_price_backfilled', 'free_mode_backup'))`,
		`INSERT INTO app_settings (key, value) VALUES ('print_price_backfilled', '1')
		   ON CONFLICT (key) DO NOTHING`,
		// Pulihkan paket yang terlanjur punya harga selama Mode Gratis (dulu backfill
		// di atas menaikkan vip setiap restart). Hanya paket yang ada di backup: paket
		// lain belum punya salinan harga, jadi harganya tidak boleh dihapus.
		`UPDATE packages SET base_price = 0, print_unit_price = 0, updated_at = NOW()
		   WHERE (base_price <> 0 OR print_unit_price <> 0)
		     AND id::text IN (
		       SELECT json_object_keys(value::json) FROM app_settings WHERE key = 'free_mode_backup'
		     )`,

		// Master script audio booth (diedit admin). File: storage/audio/booth/<id>.mp3.
		`CREATE TABLE IF NOT EXISTS audio_scripts (
			id TEXT PRIMARY KEY,
			tab TEXT NOT NULL,
			sort INTEGER NOT NULL DEFAULT 0,
			trigger_desc TEXT NOT NULL DEFAULT '',
			script TEXT NOT NULL DEFAULT '',
			tone TEXT NOT NULL DEFAULT '',
			screen_seconds REAL NOT NULL DEFAULT 0,
			source TEXT NOT NULL DEFAULT 'admin',
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		)`,

		// Cegah transaksi pending duplikat per sesi (dulu SELECT-lalu-INSERT tidak
		// atomik → 2 baris pending). 1) Rapikan data lama: sisakan pending
		// terbaru, sisanya 'expired', supaya unique index di bawah bisa dibuat.
		`UPDATE transactions t SET status = 'expired'
		   WHERE status = 'pending'
		     AND EXISTS (
		       SELECT 1 FROM transactions t2
		       WHERE t2.session_id = t.session_id
		         AND t2.status = 'pending'
		         AND (t2.created_at > t.created_at
		              OR (t2.created_at = t.created_at AND t2.id > t.id))
		     )`,
		// 2) Jaminan level DB: maksimal 1 transaksi 'pending' per sesi.
		`CREATE UNIQUE INDEX IF NOT EXISTS uniq_transactions_pending_per_session
		   ON transactions (session_id) WHERE status = 'pending'`,
	}

	for _, statement := range statements {
		if _, err := db.inner.Exec(statement); err != nil {
			return err
		}
	}
	if err := migrateFrameThemes(db); err != nil {
		return err
	}
	if err := relabelFrameCategoriesOnce(db); err != nil {
		return err
	}
	if err := seedAudioScripts(db); err != nil {
		return err
	}

	if _, err := db.inner.Exec(`
		UPDATE sessions
		SET package_code = COALESCE(package_code, ''),
		    category = COALESCE(category, package_code, ''),
		    discount = COALESCE(discount, 0),
		    final_price = COALESCE(final_price, price),
		    print_count = COALESCE(print_count, 3)
	`); err != nil {
		return err
	}

	return nil
}

// relabelFrameCategoriesOnce memberi label ulang Kategori semua frame dari
// jumlah slot: 1–2 slot = Group, 3+ slot = Personal (aturan di
// .scratch/frame-tema/spec.md, Implementation Decisions: "Kategori").
// Hanya sekali per database, dijaga penanda frame_category_relabel_v1 di
// seed_flags: sesudahnya Kategori dipilih admin dan tidak ditimpa saat restart.
// Penanda dan label ulang ada di satu statement, jadi keduanya jalan bersama.
// Frame tanpa slot tidak diubah.
func relabelFrameCategoriesOnce(db *DBWrapper) error {
	statements := []string{
		`CREATE TABLE IF NOT EXISTS seed_flags (
			key        TEXT PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
		)`,
		`WITH flag AS (
			INSERT INTO seed_flags (key) VALUES ('frame_category_relabel_v1')
			ON CONFLICT (key) DO NOTHING
			RETURNING key
		)
		UPDATE frames SET category = CASE WHEN photo_slots >= 3 THEN 'Personal' ELSE 'Group' END
		WHERE photo_slots >= 1 AND EXISTS (SELECT 1 FROM flag)`,
	}
	for _, statement := range statements {
		if _, err := db.inner.Exec(statement); err != nil {
			return fmt.Errorf("relabel frame categories: %w", err)
		}
	}
	return nil
}

func runMigrations(db *DBWrapper) error {
	schemaPaths := []string{
		"migrations/init.sql",
		"backend/migrations/init.sql",
	}

	var schemaSQL string
	for _, path := range schemaPaths {
		b, err := os.ReadFile(path)
		if err == nil {
			schemaSQL = string(b)
			break
		}
	}

	if schemaSQL == "" {
		return fmt.Errorf("migrations/init.sql not found")
	}

	if _, err := db.inner.Exec(schemaSQL); err != nil {
		return fmt.Errorf("failed to apply postgres schema: %w", err)
	}

	if err := applyCompatibilityMigrations(db); err != nil {
		return fmt.Errorf("failed to apply compatibility migrations: %w", err)
	}

	log.Println("✅ PostgreSQL schema applied")
	return nil
}

func Close() {
	if DB != nil {
		_ = DB.Close()
	}
}

func sanitizeDatabaseURL(raw string) string {
	idx := strings.Index(raw, "@")
	if idx == -1 {
		return raw
	}
	left := raw[:idx]
	if creds := strings.LastIndex(left, "://"); creds != -1 {
		return raw[:creds+3] + "***:***" + raw[idx:]
	}
	return "postgres://***:***" + raw[idx:]
}

func rebindPostgres(query string) string {
	var b strings.Builder
	b.Grow(len(query) + 16)

	arg := 1
	inSingle := false
	inDouble := false

	for i := 0; i < len(query); i++ {
		ch := query[i]

		if ch == '\'' && !inDouble {
			if inSingle && i+1 < len(query) && query[i+1] == '\'' {
				b.WriteByte(ch)
				i++
				b.WriteByte(query[i])
				continue
			}
			inSingle = !inSingle
			b.WriteByte(ch)
			continue
		}

		if ch == '"' && !inSingle {
			inDouble = !inDouble
			b.WriteByte(ch)
			continue
		}

		if ch == '?' && !inSingle && !inDouble {
			b.WriteString(fmt.Sprintf("$%d", arg))
			arg++
			continue
		}

		b.WriteByte(ch)
	}

	return b.String()
}
