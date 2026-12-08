package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strconv"
	"testing"

	"photobooth/config"
	"photobooth/database"

	"github.com/go-chi/chi/v5"
)

type adminFrameTheme struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	IsActive bool   `json:"is_active"`
}

type adminFrameRow struct {
	ID     string          `json:"id"`
	Status string          `json:"status"`
	Theme  adminFrameTheme `json:"theme"`
}

type adminFrameList struct {
	Data   []adminFrameRow   `json:"data"`
	Themes []adminFrameTheme `json:"themes"`
}

func adminListFrames(t *testing.T, query string) adminFrameList {
	t.Helper()
	w := httptest.NewRecorder()
	AdminListFrames(w, httptest.NewRequest(http.MethodGet, "/api/admin/frames?"+query, nil))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	var res adminFrameList
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	return res
}

func (l adminFrameList) ids() []string {
	ids := []string{}
	for _, f := range l.Data {
		ids = append(ids, f.ID)
	}
	return ids
}

func themeIDByName(t *testing.T, name string) int64 {
	t.Helper()
	var id int64
	if err := database.DB.QueryRow(`SELECT id FROM themes WHERE name = ?`, name).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestAdminFrameListIncludesTemaOfEachFrame(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	got := map[string]adminFrameTheme{}
	for _, f := range adminListFrames(t, "").Data {
		got[f.ID] = f.Theme
	}
	umum := adminFrameTheme{ID: themeIDByName(t, "Umum"), Name: "Umum", IsActive: true}
	natal := adminFrameTheme{ID: themeIDByName(t, "Natal"), Name: "Natal", IsActive: false}
	want := map[string]adminFrameTheme{
		"frame-u-on": umum, "frame-u-off": umum,
		"frame-n-on": natal, "frame-n-off": natal,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("tema per frame = %+v, mau %+v", got, want)
	}
}

func TestAdminFrameListFiltersByTemaAndKategori(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)
	mustExec(t, `UPDATE frames SET category = 'Group' WHERE id IN ('frame-u-on', 'frame-n-off')`)
	mustExec(t, `UPDATE frames SET category = 'Personal' WHERE id IN ('frame-u-off', 'frame-n-on')`)
	natal := strconv.FormatInt(themeIDByName(t, "Natal"), 10)

	if got := adminListFrames(t, "theme="+natal+"&sortBy=name&sortOrder=asc").ids(); !reflect.DeepEqual(got, []string{"frame-n-off", "frame-n-on"}) {
		t.Errorf("filter Tema Natal = %v", got)
	}
	if got := adminListFrames(t, "theme="+natal+"&category=Group").ids(); !reflect.DeepEqual(got, []string{"frame-n-off"}) {
		t.Errorf("filter Tema Natal + Group = %v, mau [frame-n-off]", got)
	}
	// Id Tema yang bukan angka tidak cocok dengan Tema mana pun, sama seperti
	// filter Kategori dengan nilai yang tidak dikenal.
	if got := adminListFrames(t, "theme=abc").ids(); len(got) != 0 {
		t.Errorf("filter Tema bukan angka = %v, mau kosong", got)
	}
}

// Filter status memakai status frame sendiri: frame aktif di Tema nonaktif
// tetap terhitung "Aktif".
func TestAdminFrameListStatusFilterUsesFrameStatus(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	got := adminListFrames(t, "status=active&sortBy=name&sortOrder=asc").ids()
	if !reflect.DeepEqual(got, []string{"frame-n-on", "frame-u-on"}) {
		t.Errorf("status=active = %v, mau [frame-n-on frame-u-on]", got)
	}
}

func TestAdminFrameListSortsByTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)
	// Nama Tema dibalik dari urutan nama frame supaya urutan Tema terlihat.
	mustExec(t, `UPDATE themes SET name = 'Zebra' WHERE name = 'Natal'`)

	asc := adminListFrames(t, "sortBy=theme&sortOrder=asc").ids()
	if !reflect.DeepEqual(asc, []string{"frame-u-off", "frame-u-on", "frame-n-off", "frame-n-on"}) {
		t.Errorf("urut Tema naik = %v", asc)
	}
	desc := adminListFrames(t, "sortBy=theme&sortOrder=desc").ids()
	if desc[0][:7] != "frame-n" || desc[3][:7] != "frame-u" {
		t.Errorf("urut Tema turun = %v", desc)
	}
}

// Daftar frame admin membawa semua Tema yang ada, untuk pilihan filter dan
// isian Tema di form, termasuk Tema yang belum berisi frame.
func TestAdminFrameListCarriesAllTemas(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)
	mustExec(t, `INSERT INTO themes (name, is_active) VALUES ('Valentine', 0)`)

	got := adminListFrames(t, "theme="+strconv.FormatInt(themeIDByName(t, "Natal"), 10)).Themes
	want := []adminFrameTheme{
		{ID: themeIDByName(t, "Natal"), Name: "Natal", IsActive: false},
		{ID: themeIDByName(t, "Umum"), Name: "Umum", IsActive: true},
		{ID: themeIDByName(t, "Valentine"), Name: "Valentine", IsActive: false},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("themes = %+v, mau %+v", got, want)
	}
}

func uploadFrame(t *testing.T, fields map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	config.App.StoragePath = t.TempDir()
	fields["name"] = "Baru"
	fields["slots"] = "[]"
	w := httptest.NewRecorder()
	AdminCreateFrame(w, multipartRequest(t, fields, "file", "f.png", []byte("png")))
	return w
}

func frameCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := database.DB.QueryRow(`SELECT COUNT(*) FROM frames`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestUploadFrameRequiresExistingTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	for name, fields := range map[string]map[string]string{
		"tanpa Tema":       {},
		"Tema kosong":      {"theme_id": ""},
		"Tema tak dikenal": {"theme_id": "999999"},
		"Tema bukan angka": {"theme_id": "Natal"},
	} {
		if w := uploadFrame(t, fields); w.Code != http.StatusBadRequest {
			t.Errorf("%s: status %d, mau 400: %s", name, w.Code, w.Body)
		}
	}
	if n := frameCount(t); n != 4 {
		t.Errorf("frames = %d, mau tetap 4", n)
	}
}

func TestUploadFrameGoesIntoChosenTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)
	natal := themeIDByName(t, "Natal")

	w := uploadFrame(t, map[string]string{"theme_id": strconv.FormatInt(natal, 10)})
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	var res adminFrameRow
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if res.Theme.ID != natal {
		t.Errorf("tema = %+v, mau Natal", res.Theme)
	}
	ids := adminListFrames(t, "theme="+strconv.FormatInt(natal, 10)).ids()
	found := false
	for _, id := range ids {
		found = found || id == res.ID
	}
	if !found {
		t.Errorf("frame baru %s tidak ada di filter Tema Natal: %v", res.ID, ids)
	}
}

func editFrame(t *testing.T, id string, fields map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	for k, v := range fields {
		mw.WriteField(k, v)
	}
	mw.Close()
	r := httptest.NewRequest(http.MethodPatch, "/", &body)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	rc := chi.NewRouteContext()
	rc.URLParams.Add("id", id)
	r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rc))
	w := httptest.NewRecorder()
	AdminUpdateFrame(w, r)
	return w
}

func frameThemeName(t *testing.T, frameID string) string {
	t.Helper()
	for _, f := range adminListFrames(t, "limit=100").Data {
		if f.ID == frameID {
			return f.Theme.Name
		}
	}
	t.Fatalf("frame %s tidak ada", frameID)
	return ""
}

func TestEditFrameChangesTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	w := editFrame(t, "frame-u-on", map[string]string{"theme_id": strconv.FormatInt(themeIDByName(t, "Natal"), 10)})
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	if got := frameThemeName(t, "frame-u-on"); got != "Natal" {
		t.Errorf("tema = %q, mau Natal", got)
	}

	// Edit tanpa theme_id tidak mengubah Tema.
	if w := editFrame(t, "frame-u-on", map[string]string{"name": "Ganti nama"}); w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	if got := frameThemeName(t, "frame-u-on"); got != "Natal" {
		t.Errorf("tema sesudah ganti nama = %q, mau tetap Natal", got)
	}
}

func TestEditFrameRejectsUnknownTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	for _, tema := range []string{"999999", "Natal", ""} {
		w := editFrame(t, "frame-u-on", map[string]string{"theme_id": tema, "name": "Jangan berubah"})
		if w.Code != http.StatusBadRequest {
			t.Errorf("theme_id %q: status %d, mau 400: %s", tema, w.Code, w.Body)
		}
	}
	for _, f := range adminListFrames(t, "limit=100").Data {
		if f.ID == "frame-u-on" && f.Theme.Name != "Umum" {
			t.Errorf("tema berubah jadi %q", f.Theme.Name)
		}
	}
	var name string
	if err := database.DB.QueryRow(`SELECT name FROM frames WHERE id = 'frame-u-on'`).Scan(&name); err != nil {
		t.Fatal(err)
	}
	if name != "frame-u-on" {
		t.Errorf("nama berubah jadi %q walau Tema ditolak", name)
	}
}
