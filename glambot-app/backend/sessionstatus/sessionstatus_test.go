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

func initStatusTestDB(t *testing.T) {
	t.Helper()
	if err := database.Init(dbtest.Schema(t)); err != nil {
		t.Fatalf("init: %v", err)
	}
	t.Cleanup(database.Close)
}

func insertSessionWithStatus(t *testing.T, id string, status models.SessionStatus) {
	t.Helper()
	if _, err := database.DB.Exec(`INSERT INTO sessions (id, duration_secs, price, final_price, status, expires_at)
		VALUES (?, 300, 35000, 35000, ?, ?)`, id, string(status), time.Now().Add(time.Hour)); err != nil {
		t.Fatalf("insert session: %v", err)
	}
}

func readSessionStatus(t *testing.T, id string) models.SessionStatus {
	t.Helper()
	var s string
	if err := database.DB.QueryRow(`SELECT status FROM sessions WHERE id = ?`, id).Scan(&s); err != nil {
		t.Fatalf("read status: %v", err)
	}
	return models.SessionStatus(s)
}

// Setiap penyebab dicoba dari kelima Status sesi. Kolom "to" dan "from"
// disalin dari kolom Ke dan Dari di tabel docs/adr/0004; status asal lain
// harus ditolak, kecuali sesi yang sudah di status tujuan (AlreadyThere).
func TestSessionMovesOnlyBetweenStatusesListedInTheTransitionTable(t *testing.T) {
	initStatusTestDB(t)
	const (
		menungguBayar = models.StatusPendingPayment
		lunas         = models.StatusPaid
		memotret      = models.StatusShooting
		selesai       = models.StatusCompleted
		kedaluwarsa   = models.StatusExpired
	)
	all := []models.SessionStatus{menungguBayar, lunas, memotret, selesai, kedaluwarsa}
	cases := []struct {
		name  string
		cause Cause
		to    models.SessionStatus
		from  []models.SessionStatus
	}{
		{"QRIS lunas", ProviderPayment, lunas, []models.SessionStatus{menungguBayar, kedaluwarsa}},
		{"gratis lunas", FreePayment, lunas, []models.SessionStatus{menungguBayar}},
		{"foto pertama", Capture, memotret, []models.SessionStatus{lunas}},
		{"compose", Compose, selesai, []models.SessionStatus{lunas, memotret, selesai}},
		{"booth meninggalkan sesi", Abandon, kedaluwarsa, []models.SessionStatus{menungguBayar, lunas}},
		{"masa simpan habis", RetentionEnded, kedaluwarsa, []models.SessionStatus{menungguBayar, lunas, memotret, selesai}},
	}
	n := 0
	for _, c := range cases {
		for _, cur := range all {
			want := Rejected
			for _, a := range c.from {
				if a == cur {
					want = Changed
				}
			}
			if want == Rejected && cur == c.to {
				want = AlreadyThere
			}
			n++
			id := fmt.Sprintf("s%d", n)
			insertSessionWithStatus(t, id, cur)

			got, err := Transition(database.DB, id, c.cause)
			if err != nil {
				t.Fatalf("%s dari %s: %v", c.name, cur, err)
			}
			if got != want {
				t.Errorf("%s dari %s: %v, want %v", c.name, cur, got, want)
			}
			wantStatus := cur
			if want == Changed {
				wantStatus = c.to
			}
			if s := readSessionStatus(t, id); s != wantStatus {
				t.Errorf("%s dari %s: status %q, want %q", c.name, cur, s, wantStatus)
			}
			if Allows(cur, c.cause) != (want == Changed) {
				t.Errorf("%s dari %s: Allows tidak cocok dengan Transition", c.name, cur)
			}
		}
	}
}

// Booth meninggalkan sesi (transaksinya belum commit) persis saat jalur gratis
// hendak menandainya Lunas. Jalur gratis harus menunggu lalu ditolak, bukan
// menghidupkan sesi yang sudah Kedaluwarsa.
func TestFreePaymentCannotMakeAJustKedaluwarsaSessionLunas(t *testing.T) {
	initStatusTestDB(t)
	insertSessionWithStatus(t, "race", models.StatusPendingPayment)

	abandon, err := database.DB.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer abandon.Rollback()
	if got, err := Transition(abandon, "race", Abandon); err != nil || got != Changed {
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
		res, err := Transition(free, "race", FreePayment)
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
	if s := readSessionStatus(t, "race"); s != models.StatusExpired {
		t.Errorf("status %q, want expired", s)
	}
}

func TestTransitionOfMissingSessionIsNotFound(t *testing.T) {
	initStatusTestDB(t)
	if _, err := Transition(database.DB, "tidak-ada", Capture); !errors.Is(err, ErrNotFound) {
		t.Errorf("err %v, want ErrNotFound", err)
	}
}

func TestUnknownCauseIsAnErrorNotARejection(t *testing.T) {
	initStatusTestDB(t)
	insertSessionWithStatus(t, "s", models.StatusPaid)
	if _, err := Transition(database.DB, "s", Cause(99)); err == nil {
		t.Error("penyebab tak dikenal harus error")
	}
}
