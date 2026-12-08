package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"photobooth/database"
)

// Mode Gratis menolkan semua harga paket lalu mengembalikannya persis.
func TestFreeModeRoundTrip(t *testing.T) {
	isolatedDB(t)

	prices := func() string {
		var s string
		if err := database.DB.QueryRow(`SELECT COALESCE(string_agg(id || ':' || base_price || '/' || print_unit_price, ',' ORDER BY id), '') FROM packages`).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	set := func(on string) {
		w := httptest.NewRecorder()
		AdminSetFreeMode(w, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"enabled":`+on+`}`)))
		if w.Code != http.StatusOK {
			t.Fatalf("free-mode %s: %d %s", on, w.Code, w.Body)
		}
	}

	var priced int
	database.DB.QueryRow(`SELECT COUNT(*) FROM packages WHERE base_price <> 0`).Scan(&priced)
	if priced == 0 {
		t.Fatal("seed has no priced packages; test would prove nothing")
	}
	before := prices()
	set("true")
	set("true") // idempotent: backup tidak tertimpa harga 0
	var nonZero int
	database.DB.QueryRow(`SELECT COUNT(*) FROM packages WHERE base_price <> 0 OR print_unit_price <> 0`).Scan(&nonZero)
	if nonZero != 0 {
		t.Fatalf("free mode left %d priced packages", nonZero)
	}
	set("false")
	if after := prices(); after != before {
		t.Fatalf("prices not restored: before %q after %q", before, after)
	}
}
