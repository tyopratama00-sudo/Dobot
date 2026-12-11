package sessionstatus

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"photobooth/database"
	"photobooth/database/dbtest"
	"photobooth/models"
)

func setup(t *testing.T) {
	t.Helper()
	if err := database.Init(dbtest.Schema(t)); err != nil {
		t.Fatalf("init: %v", err)
	}
	t.Cleanup(database.Close)
}

func newSession(t *testing.T, id string, status models.SessionStatus) {
	t.Helper()
	if _, err := database.DB.Exec(`INSERT INTO sessions (id, duration_secs, price, final_price, status, expires_at)
		VALUES (?, 300, 35000, 35000, ?, ?)`, id, string(status), time.Now().Add(time.Hour)); err != nil {
		t.Fatalf("insert session: %v", err)
	}
}

func statusOf(t *testing.T, id string) models.SessionStatus {
	t.Helper()
	var s string
	if err := database.DB.QueryRow(`SELECT status FROM sessions WHERE id = ?`, id).Scan(&s); err != nil {
		t.Fatalf("read status: %v", err)
	}
	return models.SessionStatus(s)
}

// TestRulesFromADR0004 mencoba setiap (tujuan, penyebab) dari kelima status.
// Kolom "boleh" disalin dari tabel di docs/adr/0004; status asal lain harus
// Rejected, kecuali sesi yang sudah di status tujuan (AlreadyThere).
func TestRulesFromADR0004(t *testing.T) {
	setup(t)
	const (
		pending   = models.StatusPendingPayment
		paid      = models.StatusPaid
		shooting  = models.StatusShooting
		completed = models.StatusCompleted
		expired   = models.StatusExpired
	)
	all := []models.SessionStatus{pending, paid, shooting, completed, expired}
	cases := []struct {
		name    string
		to      models.SessionStatus
		cause   Cause
		allowed []models.SessionStatus
	}{
		{"QRIS lunas", paid, ProviderPayment, []models.SessionStatus{pending, expired}},
		{"gratis lunas", paid, FreePayment, []models.SessionStatus{pending}},
		{"foto pertama", shooting, Capture, []models.SessionStatus{paid}},
		{"compose", completed, Compose, []models.SessionStatus{paid, shooting, completed}},
		{"booth meninggalkan sesi", expired, Abandon, []models.SessionStatus{pending, paid}},
		{"masa simpan habis", expired, RetentionEnded, all},
	}
	n := 0
	for _, c := range cases {
		for _, from := range all {
			want := Rejected
			for _, a := range c.allowed {
				if a == from {
					want = Changed
				}
			}
			if want == Rejected && from == c.to {
				want = AlreadyThere
			}
			n++
			id := fmt.Sprintf("s%d", n)
			newSession(t, id, from)

			got, err := Transition(database.DB, id, c.to, c.cause)
			if err != nil {
				t.Fatalf("%s dari %s: %v", c.name, from, err)
			}
			if got != want {
				t.Errorf("%s dari %s: %v, want %v", c.name, from, got, want)
			}
			wantStatus := from
			if want == Changed {
				wantStatus = c.to
			}
			if s := statusOf(t, id); s != wantStatus {
				t.Errorf("%s dari %s: status %q, want %q", c.name, from, s, wantStatus)
			}
		}
	}
}

// Booth meninggalkan sesi (transaksi belum commit) persis saat jalur gratis
// hendak menandainya Lunas. Jalur gratis harus menunggu lalu ditolak, bukan
// menghidupkan sesi yang sudah Kedaluwarsa.
func TestFreePaymentLosesRaceAgainstAbandon(t *testing.T) {
	setup(t)
	newSession(t, "race", models.StatusPendingPayment)

	abandon, err := database.DB.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer abandon.Rollback()
	if got, err := Transition(abandon, "race", models.StatusExpired, Abandon); err != nil || got != Changed {
		t.Fatalf("abandon: %v %v", got, err)
	}

	type outcome struct {
		res Result
		err error
	}
	done := make(chan outcome, 1)
	go func() {
		free, err := database.DB.Begin()
		if err != nil {
			done <- outcome{Rejected, err}
			return
		}
		defer free.Rollback()
		res, err := Transition(free, "race", models.StatusPaid, FreePayment)
		if err == nil {
			err = free.Commit()
		}
		done <- outcome{res, err}
	}()

	select {
	case o := <-done:
		t.Fatalf("jalur gratis tidak menunggu kunci baris: %v %v", o.res, o.err)
	case <-time.After(300 * time.Millisecond):
	}
	if err := abandon.Commit(); err != nil {
		t.Fatal(err)
	}
	o := <-done
	if o.err != nil {
		t.Fatal(o.err)
	}
	if o.res != Rejected {
		t.Errorf("jalur gratis: %v, want Rejected", o.res)
	}
	if s := statusOf(t, "race"); s != models.StatusExpired {
		t.Errorf("status %q, want expired", s)
	}
}

func TestUnknownSessionIsNotFound(t *testing.T) {
	setup(t)
	if _, err := Transition(database.DB, "tidak-ada", models.StatusShooting, Capture); !errors.Is(err, ErrNotFound) {
		t.Errorf("err %v, want ErrNotFound", err)
	}
}

func TestProviderPaymentMakesWaitingSessionPaid(t *testing.T) {
	setup(t)
	newSession(t, "s1", models.StatusPendingPayment)

	got, err := Transition(database.DB, "s1", models.StatusPaid, ProviderPayment)
	if err != nil {
		t.Fatal(err)
	}
	if got != Changed {
		t.Errorf("result %v, want Changed", got)
	}
	if s := statusOf(t, "s1"); s != models.StatusPaid {
		t.Errorf("status %q, want paid", s)
	}
}
