package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"photobooth/database"

	"github.com/go-chi/chi/v5"
	"github.com/lib/pq"
)

// themeRef adalah Tema seperti yang dilihat admin di frame: id, nama, dan
// status Temanya. IsActive di sini status Temanya, bukan status frame: frame
// aktif dengan Tema nonaktif tidak tampil di booth.
type themeRef struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	IsActive bool   `json:"is_active"`
}

// themeResponse adalah satu Tema di admin. FrameCount = semua frame di Tema;
// ActiveFrameCount = frame yang status aktifnya sendiri menyala, terlepas dari
// status Temanya (label "aktif/total" menunjukkan isi Tema).
type themeResponse struct {
	themeRef
	FrameCount       int `json:"frame_count"`
	ActiveFrameCount int `json:"active_frame_count"`
}

const themeRefSelect = `SELECT t.id, t.name, t.is_active FROM themes t`

const themeSelect = `SELECT t.id, t.name, t.is_active,
	(SELECT COUNT(*) FROM frames f WHERE f.theme_id = t.id),
	(SELECT COUNT(*) FROM frames f WHERE f.theme_id = t.id AND f.is_active = 1)
	FROM themes t`

// themeListOrder: urutan semua daftar Tema di admin (nama tanpa membedakan
// huruf besar-kecil, lalu id).
const themeListOrder = ` ORDER BY lower(t.name), t.id`

type rowScanner interface{ Scan(...any) error }

func scanThemeRef(s rowScanner) (themeRef, error) {
	var (
		t        themeRef
		isActive int
	)
	err := s.Scan(&t.ID, &t.Name, &isActive)
	t.IsActive = isActive == 1
	return t, err
}

func scanTheme(s rowScanner) (themeResponse, error) {
	var (
		t        themeResponse
		isActive int
	)
	err := s.Scan(&t.ID, &t.Name, &isActive, &t.FrameCount, &t.ActiveFrameCount)
	t.IsActive = isActive == 1
	return t, err
}

// listThemes menjalankan selectSQL (themeRefSelect atau themeSelect) untuk
// semua Tema dengan urutan themeListOrder.
func listThemes[T any](selectSQL string, scan func(rowScanner) (T, error)) ([]T, error) {
	rows, err := database.DB.Query(selectSQL + themeListOrder)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := make([]T, 0)
	for rows.Next() {
		t, err := scan(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, t)
	}
	return list, rows.Err()
}

// parseThemeID membaca id Tema dari URL atau query. Id yang bukan angka
// menjadi 0, yang tidak pernah dipakai Tema mana pun (id BIGSERIAL mulai 1),
// jadi tidak cocok dengan Tema apa pun: handler menjawab 404 dan filter
// daftar frame kosong, tanpa query yang membandingkan id sebagai teks.
func parseThemeID(raw string) int64 {
	id, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil {
		return 0
	}
	return id
}

func themeIDParam(r *http.Request) int64 {
	return parseThemeID(chi.URLParam(r, "id"))
}

func loadTheme(id int64) (themeResponse, error) {
	return scanTheme(database.DB.QueryRow(themeSelect+` WHERE t.id = ?`, id))
}

// themeNameTaken: nama sudah dipakai Tema lain, tanpa membedakan huruf
// besar-kecil. exceptID = Tema yang sedang diganti namanya (0 saat membuat).
func themeNameTaken(name string, exceptID int64) (bool, error) {
	var n int
	err := database.DB.QueryRow(`SELECT COUNT(*) FROM themes WHERE lower(name) = lower(?) AND id <> ?`, name, exceptID).Scan(&n)
	return n > 0, err
}

func respondThemeNameTaken(w http.ResponseWriter, name string) {
	respondError(w, http.StatusConflict, fmt.Sprintf("Nama Tema %q sudah dipakai", name))
}

func respondThemeNotEmpty(w http.ResponseWriter, t themeResponse) {
	respondError(w, http.StatusConflict,
		fmt.Sprintf("Tema %q masih berisi %d frame. Pindahkan frame-nya dulu sebelum menghapus Tema.", t.Name, t.FrameCount))
}

// GET /api/admin/themes
func AdminListThemes(w http.ResponseWriter, r *http.Request) {
	list, err := listThemes(themeSelect, scanTheme)
	if err != nil {
		respondInternal(w, "list themes", err)
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"data": list})
}

// GET /api/admin/themes/{id} — Tema beserta semua frame di dalamnya, urut
// seperti di booth (sort_order lalu nama).
func AdminGetTheme(w http.ResponseWriter, r *http.Request) {
	id := themeIDParam(r)
	t, err := loadTheme(id)
	if errors.Is(err, sql.ErrNoRows) {
		respondError(w, http.StatusNotFound, "Tema tidak ditemukan")
		return
	}
	if err != nil {
		respondInternal(w, "load theme", err)
		return
	}

	rows, err := database.DB.Query(`SELECT `+frameSelectCols+` `+frameFromJoin+
		` WHERE f.theme_id = ? ORDER BY f.sort_order ASC, `+frameNameOrder("f.", "ASC"), t.ID)
	if err != nil {
		respondInternal(w, "list theme frames", err)
		return
	}
	defer rows.Close()
	frames := []frameResponse{}
	for rows.Next() {
		f, err := scanFrame(rows)
		if err != nil {
			respondInternal(w, "scan frame", err)
			return
		}
		frames = append(frames, f)
	}
	if err := rows.Err(); err != nil {
		respondInternal(w, "list theme frames", err)
		return
	}
	respondJSON(w, http.StatusOK, struct {
		themeResponse
		Frames []frameResponse `json:"frames"`
	}{t, frames})
}

// POST /api/admin/themes/{id}/frames {frameIds} — pindahkan frame-frame itu
// ke Tema {id} dalam satu transaksi. Semua id harus dikenal; kalau ada satu
// saja yang tidak, tidak ada frame yang berpindah. Status aktif frame tidak
// disentuh.
func AdminMoveFramesToTheme(w http.ResponseWriter, r *http.Request) {
	id := themeIDParam(r)
	var body struct {
		FrameIDs []string `json:"frameIds"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil {
		respondError(w, http.StatusBadRequest, "Body tidak valid")
		return
	}
	seen := map[string]bool{}
	ids := []string{}
	for _, fid := range body.FrameIDs {
		if !seen[fid] {
			seen[fid] = true
			ids = append(ids, fid)
		}
	}
	if len(ids) == 0 {
		respondError(w, http.StatusBadRequest, "Pilih minimal satu frame")
		return
	}

	tx, err := database.DB.Begin()
	if err != nil {
		respondInternal(w, "begin move frames", err)
		return
	}
	defer tx.Rollback()

	// FOR SHARE: Tema tujuan tidak bisa dihapus selagi frame dipindahkan.
	var themeID int64
	err = tx.QueryRow(`SELECT id FROM themes WHERE id = ? FOR SHARE`, id).Scan(&themeID)
	if errors.Is(err, sql.ErrNoRows) {
		respondError(w, http.StatusNotFound, "Tema tujuan tidak ditemukan")
		return
	}
	if err != nil {
		respondInternal(w, "load target theme", err)
		return
	}

	res, err := tx.Exec(`UPDATE frames SET theme_id = ?, updated_at = NOW() WHERE id = ANY(?)`, themeID, pq.Array(ids))
	if err != nil {
		respondInternal(w, "move frames", err)
		return
	}
	if n, err := res.RowsAffected(); err != nil {
		respondInternal(w, "move frames", err)
		return
	} else if int(n) != len(ids) {
		respondError(w, http.StatusBadRequest,
			fmt.Sprintf("%d frame tidak dikenal. Tidak ada frame yang dipindahkan.", len(ids)-int(n)))
		return
	}
	if err := tx.Commit(); err != nil {
		respondInternal(w, "commit move frames", err)
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"success": true, "moved": len(ids)})
}

// POST /api/admin/themes {name} — Tema baru selalu nonaktif dan kosong.
func AdminCreateTheme(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 16<<10)).Decode(&body); err != nil {
		respondError(w, http.StatusBadRequest, "Body tidak valid")
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" {
		respondError(w, http.StatusBadRequest, "Nama Tema wajib diisi")
		return
	}
	if taken, err := themeNameTaken(name, 0); err != nil {
		respondInternal(w, "check theme name", err)
		return
	} else if taken {
		respondThemeNameTaken(w, name)
		return
	}

	var id int64
	err := database.DB.QueryRow(`INSERT INTO themes (name, is_active) VALUES (?, 0) RETURNING id`, name).Scan(&id)
	if isUniqueViolation(err) {
		respondThemeNameTaken(w, name)
		return
	}
	if err != nil {
		respondInternal(w, "create theme", err)
		return
	}
	t, err := loadTheme(id)
	if err != nil {
		respondInternal(w, "load theme", err)
		return
	}
	respondJSON(w, http.StatusCreated, t)
}

// PATCH /api/admin/themes/{id} {name?, isActive?} — ganti nama dan/atau
// status aktif. Frame di dalamnya (termasuk status aktifnya) tidak disentuh.
func AdminUpdateTheme(w http.ResponseWriter, r *http.Request) {
	id := themeIDParam(r)
	var body struct {
		Name     *string `json:"name"`
		IsActive *bool   `json:"isActive"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 16<<10)).Decode(&body); err != nil {
		respondError(w, http.StatusBadRequest, "Body tidak valid")
		return
	}

	if _, err := loadTheme(id); errors.Is(err, sql.ErrNoRows) {
		respondError(w, http.StatusNotFound, "Tema tidak ditemukan")
		return
	} else if err != nil {
		respondInternal(w, "load theme", err)
		return
	}

	sets := []string{}
	args := []any{}
	name := ""
	if body.Name != nil {
		name = strings.TrimSpace(*body.Name)
		if name == "" {
			respondError(w, http.StatusBadRequest, "Nama Tema wajib diisi")
			return
		}
		if taken, err := themeNameTaken(name, id); err != nil {
			respondInternal(w, "check theme name", err)
			return
		} else if taken {
			respondThemeNameTaken(w, name)
			return
		}
		sets = append(sets, "name = ?")
		args = append(args, name)
	}
	if body.IsActive != nil {
		sets = append(sets, "is_active = ?")
		args = append(args, boolToInt(*body.IsActive))
	}

	if len(sets) > 0 {
		sets = append(sets, "updated_at = NOW()")
		_, err := database.DB.Exec(`UPDATE themes SET `+strings.Join(sets, ", ")+` WHERE id = ?`, append(args, id)...)
		if isUniqueViolation(err) {
			respondThemeNameTaken(w, name)
			return
		}
		if err != nil {
			respondInternal(w, "update theme", err)
			return
		}
	}

	t, err := loadTheme(id)
	if err != nil {
		respondInternal(w, "load theme", err)
		return
	}
	respondJSON(w, http.StatusOK, t)
}

// DELETE /api/admin/themes/{id} — hanya Tema kosong. Database juga menolak
// (FK ON DELETE RESTRICT); cek di sini supaya pesannya menyebut jumlah frame.
func AdminDeleteTheme(w http.ResponseWriter, r *http.Request) {
	id := themeIDParam(r)
	t, err := loadTheme(id)
	if errors.Is(err, sql.ErrNoRows) {
		respondError(w, http.StatusNotFound, "Tema tidak ditemukan")
		return
	}
	if err != nil {
		respondInternal(w, "load theme", err)
		return
	}
	if t.FrameCount > 0 {
		respondThemeNotEmpty(w, t)
		return
	}

	_, err = database.DB.Exec(`DELETE FROM themes WHERE id = ?`, id)
	var pqErr *pq.Error
	if errors.As(err, &pqErr) && pqErr.Code == "23503" {
		// Ada frame yang masuk Tema ini di antara cek dan hapus.
		if t, lErr := loadTheme(id); lErr == nil {
			respondThemeNotEmpty(w, t)
			return
		}
	}
	if err != nil {
		respondInternal(w, "delete theme", err)
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"success": true})
}
