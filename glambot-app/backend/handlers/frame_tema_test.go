package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strconv"
	"testing"

	"photobooth/config"
	"photobooth/database"
)

// Dua Tema: "Umum" aktif dan "Natal" nonaktif, masing-masing dengan satu frame
// aktif dan satu frame yang dimatikan sendiri.
func seedFramesInTemas(t *testing.T) {
	t.Helper()
	mustExec(t, `DELETE FROM frames`)
	mustExec(t, `INSERT INTO themes (name, is_active) VALUES ('Natal', 0)`)
	for _, f := range []struct {
		id, tema string
		active   int
	}{
		{"frame-u-on", "Umum", 1},
		{"frame-u-off", "Umum", 0},
		{"frame-n-on", "Natal", 1},
		{"frame-n-off", "Natal", 0},
	} {
		mustExec(t, `INSERT INTO frames (id, name, file_path, thumb_url, photo_slots, is_active, theme_id)
			VALUES (?, ?, '', '', 2, ?, (SELECT id FROM themes WHERE name = ?))`, f.id, f.id, f.active, f.tema)
	}
}

func setTemaActive(t *testing.T, name string, active int) {
	t.Helper()
	mustExec(t, `UPDATE themes SET is_active = ? WHERE name = ?`, active, name)
}

func boothFrameIDs(t *testing.T) []string {
	t.Helper()
	w := httptest.NewRecorder()
	GetFrames(w, httptest.NewRequest(http.MethodGet, "/api/frames", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	var res struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	ids := []string{}
	for _, f := range res.Data {
		ids = append(ids, f.ID)
	}
	return ids
}

func TestBoothListsOnlyActiveFramesOfActiveTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)

	if got := boothFrameIDs(t); !reflect.DeepEqual(got, []string{"frame-u-on"}) {
		t.Fatalf("booth frames = %v, mau [frame-u-on]", got)
	}

	setTemaActive(t, "Natal", 1)
	if got := boothFrameIDs(t); !reflect.DeepEqual(got, []string{"frame-n-on", "frame-u-on"}) {
		t.Fatalf("Natal dinyalakan: booth frames = %v", got)
	}

	// Mematikan lalu menyalakan Tema tidak menyalakan frame yang dimatikan sendiri.
	setTemaActive(t, "Umum", 0)
	if got := boothFrameIDs(t); !reflect.DeepEqual(got, []string{"frame-n-on"}) {
		t.Fatalf("Umum dimatikan: booth frames = %v", got)
	}
	setTemaActive(t, "Umum", 1)
	if got := boothFrameIDs(t); !reflect.DeepEqual(got, []string{"frame-n-on", "frame-u-on"}) {
		t.Fatalf("Umum dinyalakan lagi: booth frames = %v", got)
	}
}

// Respons booth tidak berubah bentuk: tidak ada data Tema yang dikirim.
func TestBoothFrameResponseHasNoTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)

	w := httptest.NewRecorder()
	GetFrames(w, httptest.NewRequest(http.MethodGet, "/api/frames", nil))
	var res struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	if len(res.Data) != 1 {
		t.Fatalf("frames = %d", len(res.Data))
	}
	var keys []string
	for k := range res.Data[0] {
		keys = append(keys, k)
	}
	want := map[string]bool{"id": true, "name": true, "category": true, "file_path": true, "thumb_url": true,
		"photo_slots": true, "canvas_width": true, "canvas_height": true, "slots": true}
	for _, k := range keys {
		if !want[k] {
			t.Errorf("booth menerima field baru %q", k)
		}
	}
}

func TestActiveFrameCountsFollowBoothRule(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)

	w := httptest.NewRecorder()
	AdminFrameStats(w, httptest.NewRequest(http.MethodGet, "/api/admin/frames/stats", nil))
	var stats struct {
		Total, Active, Inactive int
	}
	if err := json.Unmarshal(w.Body.Bytes(), &stats); err != nil {
		t.Fatal(err)
	}
	if stats.Total != 4 || stats.Active != 1 || stats.Inactive != 3 {
		t.Errorf("stats = %+v, mau total 4, aktif 1, nonaktif 3", stats)
	}

	w = httptest.NewRecorder()
	GetDashboardSummary(w, httptest.NewRequest(http.MethodGet, "/api/admin/dashboard/summary", nil))
	var summary struct {
		Kpis []struct {
			Key, Value string
		} `json:"kpis"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &summary); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, k := range summary.Kpis {
		if k.Key == "frames" {
			found = true
			if k.Value != strconv.Itoa(1) {
				t.Errorf("dashboard frame aktif = %s, mau 1", k.Value)
			}
		}
	}
	if !found {
		t.Fatalf("kpi frames tidak ada: %s", w.Body)
	}
}

// Sampai form upload memilih Tema (tiket 04), upload tanpa Tema tetap berhasil
// dan frame-nya masuk Tema yang pertama dibuat.
func TestUploadFrameWithoutTemaStillWorks(t *testing.T) {
	isolatedDB(t)
	config.App.StoragePath = t.TempDir()

	w := httptest.NewRecorder()
	AdminCreateFrame(w, multipartRequest(t, map[string]string{"name": "Baru", "slots": "[]"}, "file", "f.png", []byte("png")))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	var res struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
		t.Fatal(err)
	}
	var tema string
	if err := database.DB.QueryRow(`SELECT t.name FROM frames f JOIN themes t ON t.id = f.theme_id WHERE f.id = ?`, res.ID).Scan(&tema); err != nil {
		t.Fatal(err)
	}
	if tema != "Umum" {
		t.Errorf("tema = %q, mau Umum", tema)
	}
}
