package handlers

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"photobooth/database"
	"photobooth/models"
)

func insertStatusSession(t *testing.T, id string, status models.SessionStatus) {
	t.Helper()
	if _, err := database.DB.Exec(`INSERT INTO sessions (id, duration_secs, price, final_price, status, expires_at)
		VALUES (?, 300, 35000, 0, ?, ?)`, id, string(status), time.Now().Add(time.Hour)); err != nil {
		t.Fatalf("insert session: %v", err)
	}
}

func sessionStatusOf(t *testing.T, id string) models.SessionStatus {
	t.Helper()
	var s string
	if err := database.DB.QueryRow(`SELECT status FROM sessions WHERE id = ?`, id).Scan(&s); err != nil {
		t.Fatalf("read status: %v", err)
	}
	return models.SessionStatus(s)
}

func patchSessionStatus(t *testing.T, id string, status models.SessionStatus) int {
	t.Helper()
	r := httptest.NewRequest(http.MethodPatch, "/", strings.NewReader(`{"status":"`+string(status)+`"}`))
	rc := chi.NewRouteContext()
	rc.URLParams.Add("sessionID", id)
	r = r.WithContext(context.WithValue(r.Context(), chi.RouteCtxKey, rc))
	w := httptest.NewRecorder()
	UpdateSessionStatus(w, r)
	return w.Code
}

// Endpoint publik hanya boleh foto pertama dan meninggalkan sesi sebelum
// memotret. Lunas dan Selesai tidak bisa diset dari luar, dan sesi yang sudah
// punya foto tidak bisa dibuat Kedaluwarsa lewat endpoint ini.
func TestPublicStatusEndpointCannotSetLunasOrSelesaiOrExpireSessionsWithPhotos(t *testing.T) {
	isolatedDB(t)
	cases := []struct {
		from, to models.SessionStatus
		code     int
	}{
		{models.StatusPendingPayment, models.StatusPaid, http.StatusConflict},
		{models.StatusExpired, models.StatusPaid, http.StatusConflict},
		{models.StatusShooting, models.StatusCompleted, http.StatusConflict},
		{models.StatusShooting, models.StatusExpired, http.StatusConflict},
		{models.StatusCompleted, models.StatusExpired, http.StatusConflict},
		{models.StatusPendingPayment, models.StatusShooting, http.StatusConflict},
		{models.StatusPaid, models.StatusShooting, http.StatusOK},
		{models.StatusShooting, models.StatusShooting, http.StatusOK},
		{models.StatusPendingPayment, models.StatusExpired, http.StatusOK},
		{models.StatusPaid, models.StatusExpired, http.StatusOK},
	}
	for i, c := range cases {
		id := "patch-" + string(rune('a'+i))
		insertStatusSession(t, id, c.from)
		if code := patchSessionStatus(t, id, c.to); code != c.code {
			t.Errorf("%s → %s: %d, want %d", c.from, c.to, code, c.code)
		}
		want := c.from
		if c.code == http.StatusOK {
			want = c.to
		}
		if s := sessionStatusOf(t, id); s != want {
			t.Errorf("%s → %s: status %q, want %q", c.from, c.to, s, want)
		}
	}
}

// Jalur gratis untuk sesi yang sudah Kedaluwarsa ditolak seluruhnya: tidak ada
// transaksi FREE yang tertinggal dan sesinya tetap Kedaluwarsa.
func TestFreePaymentForKedaluwarsaSessionLeavesNoFreeTransaction(t *testing.T) {
	isolatedDB(t)
	insertStatusSession(t, "free-expired", models.StatusExpired)

	_, err := createOrGetFreePaidTransaction(&models.Session{ID: "free-expired"})
	if !errors.Is(err, errSessionNotWaiting) {
		t.Fatalf("err %v, want errSessionNotWaiting", err)
	}
	var n int
	if err := database.DB.QueryRow(`SELECT COUNT(*) FROM transactions WHERE session_id = 'free-expired'`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Errorf("%d transaksi tertinggal, want 0", n)
	}
	if s := sessionStatusOf(t, "free-expired"); s != models.StatusExpired {
		t.Errorf("status %q, want expired", s)
	}
}

// Webhook yang datang telat untuk sesi yang sudah Memotret tetap mencatat
// transaksinya lunas (uangnya masuk), tanpa memundurkan sesi ke Lunas.
func TestLateProviderPaymentForMemotretSessionPaysTransactionOnly(t *testing.T) {
	isolatedDB(t)
	insertStatusSession(t, "late", models.StatusShooting)
	if _, err := database.DB.Exec(`INSERT INTO transactions (id, session_id, midtrans_order_id, amount)
		VALUES ('tx-late', 'late', 'BOOTH-late', 35000)`); err != nil {
		t.Fatal(err)
	}

	if _, err := markTransactionPaid("BOOTH-late"); err != nil {
		t.Fatalf("markTransactionPaid: %v", err)
	}
	var txStatus string
	if err := database.DB.QueryRow(`SELECT status FROM transactions WHERE id = 'tx-late'`).Scan(&txStatus); err != nil {
		t.Fatal(err)
	}
	if txStatus != "paid" {
		t.Errorf("transaksi %q, want paid", txStatus)
	}
	if s := sessionStatusOf(t, "late"); s != models.StatusShooting {
		t.Errorf("sesi %q, want shooting", s)
	}
}
