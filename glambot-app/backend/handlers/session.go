package handlers

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"photobooth/config"
	"photobooth/database"
	"photobooth/models"
	"photobooth/sessionstatus"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// GET /api/package
func GetPackages(w http.ResponseWriter, r *http.Request) {
	rows, err := database.DB.Query(`
		SELECT id, code, name, base_price, duration_secs, COALESCE(description, ''),
		       COALESCE(image_src, ''), is_popular, print_count, print_unit_price
		FROM packages
		WHERE is_active = 1
		ORDER BY sort_order ASC, code ASC`)
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to load packages")
		return
	}
	defer rows.Close()

	packages := make([]models.PackageInfo, 0)
	for rows.Next() {
		var pkg models.PackageInfo
		var isPopularInt int
		if err := rows.Scan(
			&pkg.ID, &pkg.Code, &pkg.Name, &pkg.Price, &pkg.DurationSecs,
			&pkg.Description, &pkg.ImageSrc, &isPopularInt, &pkg.PrintCount, &pkg.PrintUnitPrice,
		); err != nil {
			respondError(w, http.StatusInternalServerError, "Failed to read packages")
			return
		}
		pkg.IsPopular = isPopularInt == 1
		pkg.DurationMins = pkg.DurationSecs / 60
		packages = append(packages, pkg)
	}

	if err := rows.Err(); err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to read packages")
		return
	}

	respondJSON(w, http.StatusOK, models.SuccessResponse(packages))
}

// POST /api/session/create
func CreateSession(w http.ResponseWriter, r *http.Request) {
	var req models.CreateSessionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body")
		return
	}

	if req.PackageID <= 0 {
		respondError(w, http.StatusBadRequest, "Invalid package id")
		return
	}

	var pkgInfo models.PackageInfo
	err := database.DB.QueryRow(`
		SELECT id, code, name, base_price, duration_secs, COALESCE(description, ''), print_unit_price
		FROM packages
		WHERE id = ? AND is_active = 1`, req.PackageID,
	).Scan(&pkgInfo.ID, &pkgInfo.Code, &pkgInfo.Name, &pkgInfo.Price, &pkgInfo.DurationSecs, &pkgInfo.Description, &pkgInfo.PrintUnitPrice)
	if err != nil {
		log.Printf("CreateSession package lookup failed: packageId=%d err=%v", req.PackageID, err)
		respondError(w, http.StatusBadRequest, "Invalid package id")
		return
	}

	settings, err := readAppSettings(keyFreeModeBackup, keyFreeDigitalOnly)
	if err != nil {
		respondInternal(w, "read free mode", err)
		return
	}
	// Mode Gratis: sesi selalu Rp0 walau tabel paket tidak konsisten, karena
	// halaman booth Mode Gratis tidak punya tampilan QRIS untuk membayar.
	if _, freeMode := settings[keyFreeModeBackup]; freeMode {
		pkgInfo.Price = 0
		pkgInfo.PrintUnitPrice = 0
	}

	printUnitPrice := pkgInfo.PrintUnitPrice

	printCount := req.PrintCount
	if printCount < 0 {
		respondError(w, http.StatusBadRequest, "Invalid print count")
		return
	}
	if cfg, err := loadTimerConfig(); err == nil && printCount > cfg.Session["maxQuantity"] {
		respondError(w, http.StatusBadRequest, "Invalid print count")
		return
	}
	// Paket gratis: cetak dikunci 1 lembar supaya tidak bisa diakali lewat API.
	if pkgInfo.Price == 0 && printUnitPrice == 0 {
		printCount = 1
		if settings[keyFreeDigitalOnly] == "1" {
			printCount = 0
		}
	}

	extraPrintCost := printCount * printUnitPrice
	finalPrice := pkgInfo.Price + extraPrintCost

	sessionID := uuid.New().String()
	now := time.Now()
	expiresAt := now.Add(time.Duration(config.App.PaymentExpiryMins) * time.Minute)

	_, err = database.DB.Exec(`
		INSERT INTO sessions
			(id, package_id, package_code, category, duration_secs, print_count, print_unit_price, price, discount, final_price, status, created_at, expires_at)
		VALUES
			(?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending_payment', ?, ?)`,
		sessionID,
		pkgInfo.ID,
		pkgInfo.Code,
		pkgInfo.Code,
		pkgInfo.DurationSecs,
		printCount,
		printUnitPrice,
		pkgInfo.Price,
		finalPrice,
		now.UTC(),
		expiresAt.UTC(),
	)
	if err != nil {
		log.Printf("CreateSession insert failed: packageId=%d packageCode=%s printCount=%d finalPrice=%d err=%v", req.PackageID, pkgInfo.Code, printCount, finalPrice, err)
		respondError(w, http.StatusInternalServerError, "Failed to create session")
		return
	}

	session := models.Session{
		ID:             sessionID,
		PackageID:      pkgInfo.ID,
		PackageCode:    pkgInfo.Code,
		DurationSecs:   pkgInfo.DurationSecs,
		PrintCount:     printCount,
		PrintUnitPrice: printUnitPrice,
		Price:          pkgInfo.Price,
		Discount:       0,
		FinalPrice:     finalPrice,
		Status:         models.StatusPendingPayment,
		CreatedAt:      now,
		ExpiresAt:      expiresAt,
	}

	respondJSON(w, http.StatusCreated, models.SuccessResponse(session))
}

// GET /api/session/{sessionID}
func GetSession(w http.ResponseWriter, r *http.Request) {
	sessionID := chi.URLParam(r, "sessionID")

	session, err := GetSessionByID(sessionID)
	if err != nil {
		respondError(w, http.StatusNotFound, "Session not found")
		return
	}

	respondJSON(w, http.StatusOK, models.SuccessResponse(session))
}

// PATCH /api/session/{sessionID}/status
func UpdateSessionStatus(w http.ResponseWriter, r *http.Request) {
	sessionID := chi.URLParam(r, "sessionID")

	var body struct {
		Status models.SessionStatus `json:"status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request body")
		return
	}

	// Endpoint ini publik, jadi hanya dua perpindahan yang diterima: foto pertama
	// (Lunas → Memotret) dan booth meninggalkan sesi sebelum memotret. Lunas dan
	// Selesai hanya diset alur pembayaran dan compose (ADR 0004).
	var cause sessionstatus.Cause
	switch body.Status {
	case models.StatusShooting:
		cause = sessionstatus.Capture
	case models.StatusExpired:
		cause = sessionstatus.Abandon
	default:
		respondError(w, http.StatusConflict, "Transisi status sesi tidak diizinkan")
		return
	}

	res, err := sessionstatus.Transition(database.DB, sessionID, body.Status, cause)
	switch {
	case errors.Is(err, sessionstatus.ErrNotFound):
		respondError(w, http.StatusNotFound, "Session tidak ditemukan")
		return
	case err != nil:
		respondError(w, http.StatusInternalServerError, "Failed to update session")
		return
	case res == sessionstatus.Rejected:
		respondError(w, http.StatusConflict, "Transisi status sesi tidak diizinkan")
		return
	}

	// Pelanggan meninggalkan layar bayar: tutup QR-nya di penyedia juga. Sesi
	// yang ditinggalkan dari Lunas tidak punya QR pending, jadi ini tidak
	// berbuat apa-apa untuknya.
	if body.Status == models.StatusExpired && res == sessionstatus.Changed {
		go expirePendingPayments(sessionID)
	}

	respondJSON(w, http.StatusOK, models.SuccessResponse(map[string]string{
		"session_id": sessionID,
		"status":     string(body.Status),
	}))
}

// ─── Shared helper, dipakai handler lain ─────────────────────────────────────

func GetSessionByID(id string) (*models.Session, error) {
	row := database.DB.QueryRow(`
		SELECT
			id, package_id, package_code, duration_secs, print_count, print_unit_price, price, discount, final_price,
			status, COALESCE(frame_id, ''), created_at, expires_at
		FROM sessions
		WHERE id = ?`, id)

	var s models.Session
	var frameID string
	err := row.Scan(
		&s.ID,
		&s.PackageID,
		&s.PackageCode,
		&s.DurationSecs,
		&s.PrintCount,
		&s.PrintUnitPrice,
		&s.Price,
		&s.Discount,
		&s.FinalPrice,
		&s.Status,
		&frameID,
		&s.CreatedAt,
		&s.ExpiresAt,
	)
	if err != nil {
		return nil, err
	}

	s.FrameID = frameID
	return &s, nil
}
