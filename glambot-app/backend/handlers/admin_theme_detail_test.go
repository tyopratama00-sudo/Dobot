package handlers

import (
	"encoding/json"
	"net/http"
	"reflect"
	"sort"
	"testing"
)

type temaDetail struct {
	temaRow
	Frames []struct {
		ID     string `json:"id"`
		Status string `json:"status"`
	} `json:"frames"`
}

func getTemaDetail(t *testing.T, id string) temaDetail {
	t.Helper()
	code, body := adminCall(t, AdminGetTheme, http.MethodGet, id, "")
	if code != http.StatusOK {
		t.Fatalf("detail: %d %s", code, body)
	}
	var d temaDetail
	if err := json.Unmarshal(body, &d); err != nil {
		t.Fatal(err)
	}
	return d
}

func detailFrameIDs(d temaDetail) []string {
	ids := []string{}
	for _, f := range d.Frames {
		ids = append(ids, f.ID)
	}
	sort.Strings(ids)
	return ids
}

func TestTemaDetailListsOnlyItsOwnFrames(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)

	d := getTemaDetail(t, temaID(t, "Natal"))
	if d.Name != "Natal" || d.IsActive || d.FrameCount != 2 || d.ActiveFrameCount != 1 {
		t.Fatalf("tema = %+v", d.temaRow)
	}
	if got := detailFrameIDs(d); !reflect.DeepEqual(got, []string{"frame-n-off", "frame-n-on"}) {
		t.Fatalf("frame Natal = %v", got)
	}
	status := map[string]string{}
	for _, f := range d.Frames {
		status[f.ID] = f.Status
	}
	if status["frame-n-on"] != "active" || status["frame-n-off"] != "inactive" {
		t.Fatalf("status frame = %v", status)
	}
}

func TestTemaDetailOfEmptyTemaHasNoFrames(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)
	mustExec(t, `INSERT INTO themes (name) VALUES ('Kosong')`)

	code, body := adminCall(t, AdminGetTheme, http.MethodGet, temaID(t, "Kosong"), "")
	if code != http.StatusOK {
		t.Fatalf("detail: %d %s", code, body)
	}
	var raw map[string]json.RawMessage
	_ = json.Unmarshal(body, &raw)
	if string(raw["frames"]) != "[]" {
		t.Fatalf("frames = %s, mau []", raw["frames"])
	}
}

func TestTemaDetailOfUnknownTemaIsNotFound(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)

	for _, id := range []string{"999999", "abc", "99999999999999999999"} {
		if code, body := adminCall(t, AdminGetTheme, http.MethodGet, id, ""); code != http.StatusNotFound {
			t.Fatalf("detail %q: %d %s", id, code, body)
		}
	}
}

func moveFrames(t *testing.T, temaID, body string) (int, []byte) {
	t.Helper()
	return adminCall(t, AdminMoveFramesToTheme, http.MethodPost, temaID, body)
}

func TestMoveFramesChangesTheirTemaAndCounts(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)
	mustExec(t, `INSERT INTO themes (name, is_active) VALUES ('Valentine', 1)`)

	code, body := moveFrames(t, temaID(t, "Valentine"), `{"frameIds":["frame-u-on","frame-n-on","frame-n-off"]}`)
	if code != http.StatusOK {
		t.Fatalf("pindah: %d %s", code, body)
	}
	got := listTemas(t)
	for name, want := range map[string][2]int{"Umum": {1, 0}, "Natal": {0, 0}, "Valentine": {3, 2}} {
		if r := got[name]; r.FrameCount != want[0] || r.ActiveFrameCount != want[1] {
			t.Errorf("%s: total/aktif = %d/%d, mau %d/%d", name, r.FrameCount, r.ActiveFrameCount, want[0], want[1])
		}
	}
	if ids := detailFrameIDs(getTemaDetail(t, temaID(t, "Valentine"))); !reflect.DeepEqual(ids, []string{"frame-n-off", "frame-n-on", "frame-u-on"}) {
		t.Fatalf("isi Valentine = %v", ids)
	}
}

func TestMoveFramesToUnknownTemaIsRejected(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)
	before := listTemas(t)

	for _, id := range []string{"999999", "abc"} {
		code, body := moveFrames(t, id, `{"frameIds":["frame-u-on"]}`)
		if code != http.StatusNotFound {
			t.Fatalf("pindah ke tema tak dikenal %q: %d %s", id, code, body)
		}
	}
	if after := listTemas(t); !reflect.DeepEqual(after, before) {
		t.Fatalf("tema berubah: %+v", after)
	}
}

func TestMoveFramesWithUnknownFrameIDMovesNothing(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)
	before := listTemas(t)

	code, body := moveFrames(t, temaID(t, "Natal"), `{"frameIds":["frame-u-on","frame-tidak-ada"]}`)
	if code != http.StatusBadRequest {
		t.Fatalf("pindah dengan id tak dikenal: %d %s", code, body)
	}
	if after := listTemas(t); !reflect.DeepEqual(after, before) {
		t.Fatalf("ada frame yang pindah: %+v", after)
	}
}

func TestMoveFramesRequiresAtLeastOneFrame(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)

	for _, body := range []string{`{"frameIds":[]}`, `{}`, `bukan json`} {
		if code, res := moveFrames(t, temaID(t, "Natal"), body); code != http.StatusBadRequest {
			t.Errorf("%s: %d %s, mau 400", body, code, res)
		}
	}
}

func TestActiveFrameMovedToInactiveTemaLeavesBoothButStaysActive(t *testing.T) {
	isolatedDB(t)
	seedFramesInTemas(t)

	code, body := moveFrames(t, temaID(t, "Natal"), `{"frameIds":["frame-u-on"]}`)
	if code != http.StatusOK {
		t.Fatalf("pindah: %d %s", code, body)
	}
	if got := boothFrameIDs(t); len(got) != 0 {
		t.Fatalf("booth = %v, mau kosong", got)
	}
	status := map[string]string{}
	for _, f := range getTemaDetail(t, temaID(t, "Natal")).Frames {
		status[f.ID] = f.Status
	}
	if status["frame-u-on"] != "active" {
		t.Fatalf("status frame-u-on = %q, mau tetap active", status["frame-u-on"])
	}
}
