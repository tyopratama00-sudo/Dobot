package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"photobooth/database"

	"github.com/go-chi/chi/v5"
	"github.com/lib/pq"
)

// themeResponse adalah satu Tema di admin. FrameCount = semua frame di Tema;
// ActiveFrameCount = frame yang status aktifnya sendiri menyala, terlepas dari
// status Temanya (label "aktif/total" menunjukkan isi Tema).
type themeResponse struct {
	ID               int64  `json:"id"`
	Name             string `json:"name"`
	IsActive         bool   `json:"is_active"`
	FrameCount       int    `json:"frame_count"`
	ActiveFrameCount int    `json:"active_frame_count"`
}

const themeSelect = `SELECT t.id, t.name, t.is_active,
	(SELECT COUNT(*) FROM frames f WHERE f.theme_id = t.id),
	(SELECT COUNT(*) FROM frames f WHERE f.theme_id = t.id AND f.is_active = 1)
	FROM themes t`

func scanTheme(s interface{ Scan(...any) error }) (themeResponse, error) {
	var (
		t        themeResponse
		isActive int
	)
	err := s.Scan(&t.ID, &t.Name, &isActive, &t.FrameCount, &t.ActiveFrameCount)
	t.IsActive = isActive == 1
	return t, err
}

func loadTheme(id string) (themeResponse, error) {
	return scanTheme(database.DB.QueryRow(themeSelect+` WHERE t.id::text = ?`, id))
}

// themeNameTaken: nama sudah dipakai Tema lain, tanpa membedakan huruf
// besar-kecil. exceptID = Tema yang sedang diganti namanya ("" saat membuat).
func themeNameTaken(name, exceptID string) (bool, error) {
	var n int
	err := database.DB.QueryRow(`SELECT COUNT(*) FROM themes WHERE lower(name) = lower(?) AND id::text <> ?`, name, exceptID).Scan(&n)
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
	rows, err := database.DB.Query(themeSelect + ` ORDER BY lower(t.name), t.id`)
	if err != nil {
		respondInternal(w, "list themes", err)
		return
	}
	defer rows.Close()
	list := []themeResponse{}
	for rows.Next() {
		t, err := scanTheme(rows)
		if err != nil {
			respondInternal(w, "scan theme", err)
			return
		}
		list = append(list, t)
	}
	respondJSON(w, http.StatusOK, map[string]any{"data": list})
}

// GET /api/admin/themes/{id} — Tema beserta semua frame di dalamnya, urut
// seperti di booth (sort_order lalu nama).
func AdminGetTheme(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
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
	id := chi.URLParam(r, "id")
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
	err = tx.QueryRow(`SELECT id FROM themes WHERE id::text = ? FOR SHARE`, id).Scan(&themeID)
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
	if taken, err := themeNameTaken(name, ""); err != nil {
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
	t, err := loadTheme(fmt.Sprint(id))
	if err != nil {
		respondInternal(w, "load theme", err)
		return
	}
	respondJSON(w, http.StatusCreated, t)
}

// PATCH /api/admin/themes/{id} {name?, isActive?} — ganti nama dan/atau
// status aktif. Frame di dalamnya (termasuk status aktifnya) tidak disentuh.
func AdminUpdateTheme(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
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
		_, err := database.DB.Exec(`UPDATE themes SET `+strings.Join(sets, ", ")+` WHERE id::text = ?`, append(args, id)...)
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
	id := chi.URLParam(r, "id")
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

	_, err = database.DB.Exec(`DELETE FROM themes WHERE id::text = ?`, id)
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
