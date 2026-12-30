package handlers

import (
	"net/http"
	"testing"
)

// Tampilan layar booth: landscape secara default; admin memilih potrait untuk
// monitor yang berdiri vertikal, dan booth membacanya dari GET /api/config.
func TestDisplayOrientationSwitchShowsInPublicConfig(t *testing.T) {
	isolatedDB(t)
	if got := publicConfig(t).DisplayOrientation; got != orientationLandscape {
		t.Fatalf("default orientation = %q, want landscape", got)
	}
	code, cfg, msg := patchSettings(t, `{"displayOrientation":"portrait"}`)
	if code != http.StatusOK || cfg.DisplayOrientation != orientationPortrait {
		t.Fatalf("portrait: %d %q %+v", code, msg, cfg)
	}
	if got := publicConfig(t).DisplayOrientation; got != orientationPortrait {
		t.Fatalf("public config orientation = %q after admin chose portrait", got)
	}
	if code, _, _ := patchSettings(t, `{"displayOrientation":"diagonal"}`); code != http.StatusBadRequest {
		t.Fatalf("unknown orientation accepted: %d", code)
	}
	if code, cfg, msg := patchSettings(t, `{"displayOrientation":"landscape"}`); code != http.StatusOK || cfg.DisplayOrientation != orientationLandscape {
		t.Fatalf("landscape: %d %q %+v", code, msg, cfg)
	}
}
