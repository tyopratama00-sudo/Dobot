// Package sessionstatus adalah satu-satunya jalan mengubah Status sesi.
// Aturannya ada di ADR 0004: setiap perpindahan ditentukan oleh status tujuan
// dan penyebabnya, dan ditulis sebagai satu UPDATE bersyarat supaya cek dan
// tulis tidak bisa disela proses lain.
package sessionstatus

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"photobooth/models"
)

// Querier dipenuhi oleh database.DB maupun transaksi dari database.DB.Begin().
type Querier interface {
	Exec(query string, args ...interface{}) (sql.Result, error)
	QueryRow(query string, args ...interface{}) *sql.Row
}

// Cause adalah alasan sebuah sesi berpindah status.
type Cause int

const (
	ProviderPayment Cause = iota // pembayaran QRIS yang dikonfirmasi penyedia
	FreePayment                  // voucher 100% dan tombol tes pembayaran
	Capture                      // foto pertama: manual, robot, atau booth
	Compose                      // strip final disusun
	Abandon                      // booth meninggalkan sesi lewat endpoint publik
	RetentionEnded               // cleanup: masa simpan habis
)

// Result adalah hasil sebuah Transition.
type Result int

const (
	Changed      Result = iota // status diganti
	AlreadyThere               // sesi sudah di status tujuan; tidak ada yang ditulis
	Rejected                   // perpindahan tidak sah dari status saat ini
)

func (r Result) String() string {
	switch r {
	case Changed:
		return "Changed"
	case AlreadyThere:
		return "AlreadyThere"
	case Rejected:
		return "Rejected"
	}
	return fmt.Sprintf("Result(%d)", int(r))
}

// ErrNotFound dikembalikan kalau sesinya tidak ada.
var ErrNotFound = errors.New("sesi tidak ditemukan")

type rule struct {
	to    models.SessionStatus
	cause Cause
}

// rules: untuk setiap (tujuan, penyebab), status asal yang sah.
var rules = map[rule][]models.SessionStatus{
	{models.StatusPaid, ProviderPayment}:   {models.StatusPendingPayment, models.StatusExpired},
	{models.StatusPaid, FreePayment}:       {models.StatusPendingPayment},
	{models.StatusShooting, Capture}:       {models.StatusPaid},
	{models.StatusCompleted, Compose}:      {models.StatusPaid, models.StatusShooting, models.StatusCompleted},
	{models.StatusExpired, Abandon}:        {models.StatusPendingPayment, models.StatusPaid},
	{models.StatusExpired, RetentionEnded}: {models.StatusPendingPayment, models.StatusPaid, models.StatusShooting, models.StatusCompleted, models.StatusExpired},
}

// Allows memberi tahu apakah sesi berstatus `cur` boleh dipindah ke `to` karena
// `cause`. Hanya untuk cek awal sebelum kerja mahal; perpindahannya sendiri
// tetap harus lewat Transition, karena status bisa berubah di antaranya.
func Allows(cur, to models.SessionStatus, cause Cause) bool {
	for _, s := range rules[rule{to, cause}] {
		if s == cur {
			return true
		}
	}
	return false
}

// Transition memindahkan sesi ke status `to` karena `cause`, kalau status
// saat ini termasuk asal yang sah untuk pasangan itu.
func Transition(q Querier, sessionID string, to models.SessionStatus, cause Cause) (Result, error) {
	from, ok := rules[rule{to, cause}]
	if !ok {
		return Rejected, nil
	}

	args := []interface{}{string(to), sessionID}
	marks := make([]string, len(from))
	for i, s := range from {
		marks[i] = "?"
		args = append(args, string(s))
	}
	res, err := q.Exec(`UPDATE sessions SET status = ? WHERE id = ? AND status IN (`+strings.Join(marks, ", ")+`)`, args...)
	if err != nil {
		return Rejected, err
	}
	if n, err := res.RowsAffected(); err != nil {
		return Rejected, err
	} else if n > 0 {
		return Changed, nil
	}

	var cur string
	err = q.QueryRow(`SELECT status FROM sessions WHERE id = ?`, sessionID).Scan(&cur)
	if errors.Is(err, sql.ErrNoRows) {
		return Rejected, ErrNotFound
	}
	if err != nil {
		return Rejected, err
	}
	if models.SessionStatus(cur) == to {
		return AlreadyThere, nil
	}
	return Rejected, nil
}
