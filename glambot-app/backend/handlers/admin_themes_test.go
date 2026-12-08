package handlers

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strconv"
	"strings"
	"testing"
)

type themeRow struct {
	ID               int64  `json:"id"`
	Name             string `json:"name"`
	IsActive         bool   `json:"is_active"`
	FrameCount       int    `json:"frame_count"`
	ActiveFrameCount int    `json:"active_frame_count"`
}

func listThemesViaAPI(t *testing.T) map[string]themeRow {
	t.Helper()
	code, body := adminCall(t, AdminListThemes, http.MethodGet, "", "")
	if code != http.StatusOK {
		t.Fatalf("list: %d %s", code, body)
	}
	var res struct {
		Data []themeRow `json:"data"`
	}
	if err := json.Unmarshal(body, &res); err != nil {
		t.Fatal(err)
	}
	m := map[string]themeRow{}
	for _, r := range res.Data {
		m[r.Name] = r
	}
	return m
}

// themeIDStr: id Tema sebagai string, untuk parameter URL.
func themeIDStr(t *testing.T, name string) string {
	t.Helper()
	return strconv.FormatInt(themeIDByName(t, name), 10)
}

func TestTemaListShowsStatusAndFrameCounts(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	got := listThemesViaAPI(t)
	want := map[string]themeRow{
		"Umum":  {Name: "Umum", IsActive: true, FrameCount: 2, ActiveFrameCount: 1},
		"Natal": {Name: "Natal", IsActive: false, FrameCount: 2, ActiveFrameCount: 1},
	}
	for k, r := range got {
		r.ID = 0
		got[k] = r
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("daftar tema = %+v\nmau %+v", got, want)
	}
}

func TestCreateTemaStartsInactiveAndEmpty(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	code, body := adminCall(t, AdminCreateTheme, http.MethodPost, "", `{"name":"  Valentine  "}`)
	if code != http.StatusCreated {
		t.Fatalf("create: %d %s", code, body)
	}
	var created themeRow
	if err := json.Unmarshal(body, &created); err != nil {
		t.Fatal(err)
	}
	if created.ID == 0 || created.Name != "Valentine" || created.IsActive || created.FrameCount != 0 {
		t.Fatalf("tema baru = %+v", created)
	}
	if r := listThemesViaAPI(t)["Valentine"]; r.IsActive || r.FrameCount != 0 || r.ActiveFrameCount != 0 {
		t.Fatalf("di daftar = %+v", r)
	}
}

func TestCreateTemaRejectsEmptyOrTakenName(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	for _, body := range []string{`{"name":""}`, `{"name":"   "}`, `{"name":"natal"}`, `{"name":"UMUM"}`} {
		code, res := adminCall(t, AdminCreateTheme, http.MethodPost, "", body)
		if code != http.StatusBadRequest && code != http.StatusConflict {
			t.Errorf("%s: status %d %s, mau ditolak", body, code, res)
		}
	}
	if n := len(listThemesViaAPI(t)); n != 2 {
		t.Errorf("jumlah tema = %d, mau 2", n)
	}
}

func TestRenameTemaRejectsNameOfAnotherTemaAndKeepsFrames(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)
	natal := themeIDStr(t, "Natal")

	code, body := adminCall(t, AdminUpdateTheme, http.MethodPatch, natal, `{"name":"umum"}`)
	if code != http.StatusConflict {
		t.Fatalf("rename ke nama terpakai: %d %s", code, body)
	}
	code, body = adminCall(t, AdminUpdateTheme, http.MethodPatch, natal, `{"name":""}`)
	if code != http.StatusBadRequest {
		t.Fatalf("rename ke nama kosong: %d %s", code, body)
	}

	// Mengganti huruf besar-kecil nama sendiri boleh.
	code, body = adminCall(t, AdminUpdateTheme, http.MethodPatch, natal, `{"name":"NATAL"}`)
	if code != http.StatusOK {
		t.Fatalf("rename huruf sendiri: %d %s", code, body)
	}
	code, body = adminCall(t, AdminUpdateTheme, http.MethodPatch, natal, `{"name":"Natal & Tahun Baru"}`)
	if code != http.StatusOK {
		t.Fatalf("rename: %d %s", code, body)
	}
	got := listThemesViaAPI(t)
	if r := got["Natal & Tahun Baru"]; r.FrameCount != 2 || r.ActiveFrameCount != 1 || r.IsActive {
		t.Fatalf("setelah rename = %+v", r)
	}
	if _, ok := got["Natal"]; ok {
		t.Fatal("nama lama masih ada")
	}
}

func TestToggleTemaChangesBoothWithoutTouchingFrames(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)
	natal := themeIDStr(t, "Natal")

	code, body := adminCall(t, AdminUpdateTheme, http.MethodPatch, natal, `{"isActive":true}`)
	if code != http.StatusOK {
		t.Fatalf("nyalakan: %d %s", code, body)
	}
	var res themeRow
	if err := json.Unmarshal(body, &res); err != nil {
		t.Fatal(err)
	}
	if !res.IsActive || res.Name != "Natal" {
		t.Fatalf("respons = %+v", res)
	}
	if got := boothFrameIDs(t); !reflect.DeepEqual(got, []string{"frame-n-on", "frame-u-on"}) {
		t.Fatalf("booth setelah Natal dinyalakan = %v", got)
	}

	adminCall(t, AdminUpdateTheme, http.MethodPatch, natal, `{"isActive":false}`)
	if got := boothFrameIDs(t); !reflect.DeepEqual(got, []string{"frame-u-on"}) {
		t.Fatalf("booth setelah Natal dimatikan = %v", got)
	}
	// Status aktif frame tidak ikut berubah.
	if r := listThemesViaAPI(t)["Natal"]; r.ActiveFrameCount != 1 || r.FrameCount != 2 {
		t.Fatalf("frame Natal = %+v", r)
	}
}

func TestUpdateUnknownTemaIsNotFound(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	for _, id := range []string{"999999", "abc"} {
		if code, body := adminCall(t, AdminUpdateTheme, http.MethodPatch, id, `{"isActive":true}`); code != http.StatusNotFound {
			t.Fatalf("update %q: %d %s", id, code, body)
		}
		if code, body := adminCall(t, AdminDeleteTheme, http.MethodDelete, id, ""); code != http.StatusNotFound {
			t.Fatalf("delete %q: %d %s", id, code, body)
		}
	}
}

func TestDeleteTemaWithFramesIsRejectedWithCount(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)

	code, body := adminCall(t, AdminDeleteTheme, http.MethodDelete, themeIDStr(t, "Natal"), "")
	if code != http.StatusConflict {
		t.Fatalf("hapus tema berisi: %d %s", code, body)
	}
	var res struct {
		Error string `json:"error"`
	}
	_ = json.Unmarshal(body, &res)
	if !strings.Contains(res.Error, "2 frame") {
		t.Errorf("pesan = %q, mau menyebut 2 frame", res.Error)
	}
	if _, ok := listThemesViaAPI(t)["Natal"]; !ok {
		t.Fatal("tema berisi ikut terhapus")
	}
}

func TestDeleteEmptyTema(t *testing.T) {
	isolatedDB(t)
	seedFramesInThemes(t)
	mustExec(t, `INSERT INTO themes (name) VALUES ('Kosong')`)

	code, body := adminCall(t, AdminDeleteTheme, http.MethodDelete, themeIDStr(t, "Kosong"), "")
	if code != http.StatusOK {
		t.Fatalf("hapus tema kosong: %d %s", code, body)
	}
	if _, ok := listThemesViaAPI(t)["Kosong"]; ok {
		t.Fatal("tema kosong masih ada")
	}
}
