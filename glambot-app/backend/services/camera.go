package services

import (
	"crypto/md5"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"photobooth/config"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var digiCamHTTPClient = &http.Client{Timeout: 8 * time.Second}

var liveFrameState = struct {
	mu   sync.Mutex
	hash [16]byte
	set  bool
}{}

// Kamera foto yang dipilih admin. Keduanya bicara API HTTP yang sama:
// digiCamControl untuk Canon, tools/webcam_digicam.py untuk webcam.
const (
	CameraDigicam = "digicam"
	CameraWebcam  = "webcam"
)

var cameraSource atomic.Value // string

// SetCameraSource mengganti kamera foto; nilai tak dikenal = digicam.
func SetCameraSource(src string) {
	if src != CameraWebcam {
		src = CameraDigicam
	}
	cameraSource.Store(src)
}

// CameraSource: kamera foto yang sedang dipakai (default digicam).
func CameraSource() string {
	if s, ok := cameraSource.Load().(string); ok {
		return s
	}
	return CameraDigicam
}

type cameraURLs struct{ base, root string }

// URL tiap sumber di-cache (sync.Once) karena dipakai di hot path liveview/
// burst/capture; Config.App di-set sekali saat startup jadi cache selalu valid.
var (
	cameraURLOnce sync.Once
	cameraURLMap  map[string]cameraURLs
)

func splitCameraURL(raw, def string) cameraURLs {
	base := strings.TrimRight(strings.TrimSpace(raw), "/")
	if base == "" {
		base = def
	}
	if strings.HasSuffix(strings.ToLower(base), "/api") {
		return cameraURLs{base, strings.TrimSpace(base[:len(base)-4])}
	}
	return cameraURLs{base, base}
}

func currentCameraURLs() cameraURLs {
	cameraURLOnce.Do(func() {
		var digicam, webcam string
		if config.App != nil {
			digicam, webcam = config.App.DigiCamBaseURL, config.App.WebcamBaseURL
		}
		cameraURLMap = map[string]cameraURLs{
			CameraDigicam: splitCameraURL(digicam, "http://localhost:5513/api"),
			CameraWebcam:  splitCameraURL(webcam, "http://localhost:5514/api"),
		}
	})
	return cameraURLMap[CameraSource()]
}

func digiCamBaseURL() string {
	return currentCameraURLs().base
}

func digiCamGet(path string) (*http.Response, error) {
	return digiCamHTTPClient.Get(digiCamBaseURL() + path)
}

func digiCamRootURL() string {
	return currentCameraURLs().root
}

func digiCamTryCommand(urls []string) error {
	var lastErr error
	for _, u := range urls {
		u = strings.TrimSpace(u)
		if u == "" {
			continue
		}

		resp, err := digiCamHTTPClient.Get(u)
		if err != nil {
			lastErr = err
			continue
		}

		_, _ = io.Copy(io.Discard, resp.Body)
		resp.Body.Close()

		if resp.StatusCode == http.StatusOK {
			return nil
		}

		lastErr = fmt.Errorf("status %d", resp.StatusCode)
	}

	if lastErr == nil {
		lastErr = fmt.Errorf("command tidak tersedia")
	}

	return lastErr
}

func digiCamReadFirstAvailable(paths []string) ([]byte, error) {
	var lastErr error

	for _, path := range paths {
		path = strings.TrimSpace(path)
		if path == "" {
			continue
		}

		resp, err := digiCamHTTPClient.Get(path)
		if err != nil {
			lastErr = err
			continue
		}

		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			lastErr = fmt.Errorf("status %d", resp.StatusCode)
			continue
		}

		body, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		if err != nil {
			lastErr = err
			continue
		}

		if len(body) == 0 {
			lastErr = fmt.Errorf("empty body")
			continue
		}

		// Validate JPEG magic bytes (0xFF 0xD8). digiCamControl returns HTML
		// error pages or empty status payloads when the camera is missing,
		// and we don't want those to be mistaken for a valid live frame.
		if !isJPEG(body) {
			lastErr = fmt.Errorf("invalid jpeg payload")
			continue
		}

		return body, nil
	}

	if lastErr == nil {
		lastErr = fmt.Errorf("no liveview endpoint available")
	}
	return nil, lastErr
}

// isJPEG cek SOI di awal DAN EOI di ekor — cek SOI saja meloloskan frame
// terpotong. Ekor dicek dalam window 64 byte (bukan tepat di akhir) supaya
// JPEG dengan trailer kecil dari firmware tertentu tetap diterima.
func isJPEG(b []byte) bool {
	n := len(b)
	if n < 4 {
		return false
	}
	if b[0] != 0xFF || b[1] != 0xD8 {
		return false
	}
	tail := b
	if n > 64 {
		tail = b[n-64:]
	}
	for i := 0; i < len(tail)-1; i++ {
		if tail[i] == 0xFF && tail[i+1] == 0xD9 {
			return true
		}
	}
	return false
}

func captureLiveFrameHash(frame []byte) {
	liveFrameState.mu.Lock()
	defer liveFrameState.mu.Unlock()
	liveFrameState.hash = md5.Sum(frame)
	liveFrameState.set = true
}

func getLastLiveFrameHash() ([16]byte, bool) {
	liveFrameState.mu.Lock()
	defer liveFrameState.mu.Unlock()
	return liveFrameState.hash, liveFrameState.set
}

type CameraStatus struct {
	Connected  bool   `json:"connected"`
	CameraName string `json:"camera_name"`
	CameraType string `json:"camera_type"` // "canon" atau "webcam"
}

// cameraKind: camera_type dan nama default kamera foto yang sedang dipilih.
func cameraKind() (kind, name string) {
	if CameraSource() == CameraWebcam {
		return "webcam", "Webcam"
	}
	return "canon", "Canon Camera"
}

// probeCanon ambil nama kamera + frame liveview dari digiCamControl (dipakai
// CheckCamera & DetectCanonCamera). err/frame kosong = Canon tidak valid.
func probeCanon() (cameraName string, frame []byte, err error) {
	_, cameraName = cameraKind()

	if resp, e := digiCamGet("/camera"); e == nil {
		if resp.StatusCode == http.StatusOK {
			if body, e := io.ReadAll(resp.Body); e == nil && strings.TrimSpace(string(body)) != "" {
				var result map[string]interface{}
				if json.Unmarshal(body, &result) == nil {
					if n, ok := result["name"].(string); ok && strings.TrimSpace(n) != "" {
						cameraName = n
					}
				}
			}
		}
		resp.Body.Close()
	}

	root := digiCamRootURL()
	nonce := fmt.Sprintf("%d", time.Now().UnixNano())
	frame, err = digiCamReadFirstAvailable([]string{
		root + "/liveview.jpg?_ts=" + nonce,
		root + "/preview.jpg?_ts=" + nonce,
	})
	return cameraName, frame, err
}

// CheckCamera cek apakah kamera foto yang dipilih admin mengirim frame liveview.
// Tanpa frame valid, Connected=false (tidak ada fallback ke sumber lain).
func CheckCamera() (*CameraStatus, error) {
	kind, defName := cameraKind()
	cameraName, frame, err := probeCanon()
	if err == nil && len(frame) > 0 {
		log.Printf("📷 Camera Detected (%s): %s", kind, cameraName)
		return &CameraStatus{
			Connected:  true,
			CameraName: cameraName,
			CameraType: kind,
		}, nil
	}

	return &CameraStatus{
		Connected:  false,
		CameraName: defName,
		CameraType: kind,
	}, nil
}

// DetectCanonCamera dipakai halaman monitoring admin: "Online" berarti kamera
// foto yang dipilih (Canon atau webcam) mengirim frame JPEG valid. Identik CheckCamera, dipisah demi kejelasan.
func DetectCanonCamera() (*CameraStatus, error) {
	kind, _ := cameraKind()
	cameraName, frame, err := probeCanon()
	if err != nil {
		return nil, fmt.Errorf("canon tidak terdeteksi: %w", err)
	}
	if len(frame) == 0 {
		return nil, fmt.Errorf("canon tidak terdeteksi: frame kosong")
	}

	return &CameraStatus{
		Connected:  true,
		CameraName: cameraName,
		CameraType: kind,
	}, nil
}

// TriggerCapture trigger shutter Canon via digiCamControl.
func TriggerCapture(sessionID string) (string, error) {
	return triggerCanonCapture(sessionID)
}

// triggerCanonCapture menekan shutter Canon lalu menunggu file JPEG FULL-RES
// baru muncul di DIGICAM_CAPTURE_DIR (ukuran stabil = transfer selesai) dan
// menyalinnya apa adanya ke folder sesi. Frame liveview hanya fallback darurat
// kalau folder tidak diset / file tak kunjung muncul.
func triggerCanonCapture(sessionID string) (string, error) {
	// Buat folder sesi kalau belum ada
	sessionDir := filepath.Join(config.App.StoragePath, "sessions", sessionID, "raw")
	if err := os.MkdirAll(sessionDir, 0755); err != nil {
		return "", fmt.Errorf("gagal buat direktori: %w", err)
	}

	if CameraSource() == CameraWebcam {
		return captureWebcamPhoto(sessionDir)
	}

	root := digiCamRootURL()
	base := digiCamBaseURL()

	// Baseline SEBELUM trigger: kumpulan nama JPEG yang sudah ada di folder
	// capture. File full-res hasil jepretan ini = JPEG yang BARU (tak ada di
	// baseline) setelah shutter.
	captureDir := digiCamCaptureDir()
	existingBefore := listJPEGNames(captureDir)

	// Aktifkan mode live window jika diperlukan oleh device/profile digiCamControl.
	_ = digiCamTryCommand([]string{
		root + "/?CMD=LiveViewWnd_Show",
	})

	// Trigger shutter via command endpoint yang dipakai UI digiCam remote.
	if err := digiCamTryCommand([]string{
		root + "/?CMD=LiveView_Capture",
		root + "/?CMD=Capture",
		base + "/capture", // fallback kompatibilitas setup lama
	}); err != nil {
		return "", fmt.Errorf("gagal trigger kamera: %w", err)
	}

	// Utamakan file full-res asli dari folder simpan digiCamControl.
	if captureDir != "" {
		// Timeout 6s: transfer JPEG full-res via USB umumnya < 1-3s, beri margin.
		// Frontend menunggu foto muncul ~7s (CameraPreview), jadi 6s aman.
		fullResPath, err := waitForNewCapturedFile(captureDir, existingBefore, 6*time.Second)
		if err == nil {
			if dst, cErr := copyCapturedFile(fullResPath, sessionDir); cErr == nil {
				return dst, nil
			} else {
				log.Printf("⚠️  gagal salin file full-res (%s): %v — fallback liveview", fullResPath, cErr)
			}
		} else {
			log.Printf("⚠️  file full-res tidak muncul di %s (%v) — fallback frame liveview (resolusi rendah)", captureDir, err)
		}
	} else if CameraSource() == CameraDigicam {
		log.Printf("⚠️  DIGICAM_CAPTURE_DIR belum diset — foto memakai frame liveview (resolusi rendah). Set folder simpan digiCamControl ke env ini untuk hasil full DSLR.")
	}

	// ── Fallback darurat: frame liveview (metode lama) ──────────────────────────
	beforeHash, _ := getLastLiveFrameHash()
	frame, err := waitForFreshFrameAfterCapture(beforeHash, 2*time.Second)
	if err == nil {
		return saveCaptureFrame(sessionDir, frame)
	}

	// Fallback bila frame live tidak berubah tepat waktu.
	time.Sleep(120 * time.Millisecond)

	// Simpan snapshot terbaru non-empty sebagai hasil capture sesi.
	return downloadLastCaptured(sessionID, sessionDir)
}

// captureWebcamPhoto mengambil foto resolusi penuh dari service webcam
// (/capture.jpg: resolusi tertinggi webcam, frame sesudah permintaan), bukan
// frame liveview yang sudah diperkecil untuk layar.
func captureWebcamPhoto(sessionDir string) (string, error) {
	root := digiCamRootURL()
	nonce := fmt.Sprintf("%d", time.Now().UnixNano())
	photo, err := digiCamReadFirstAvailable([]string{
		root + "/capture.jpg?_ts=" + nonce,
	})
	if err != nil {
		return "", fmt.Errorf("gagal ambil foto webcam: %w", err)
	}
	return saveCaptureFrame(sessionDir, photo)
}

// digiCamCaptureDir mengembalikan folder tempat digiCamControl menyimpan hasil
// jepretan full-res ke PC (dari env DIGICAM_CAPTURE_DIR). Kosong = tidak diset,
// atau kamera webcam: foto webcam adalah frame liveview-nya sendiri.
func digiCamCaptureDir() string {
	if config.App == nil || CameraSource() == CameraWebcam {
		return ""
	}
	return strings.TrimSpace(config.App.DigiCamCaptureDir)
}

func isJPEGName(name string) bool {
	ext := strings.ToLower(filepath.Ext(name))
	return ext == ".jpg" || ext == ".jpeg"
}

// listJPEGNames mengumpulkan nama file JPEG yang ada di dir (non-rekursif).
// Set kosong kalau dir kosong/tidak terbaca.
func listJPEGNames(dir string) map[string]struct{} {
	set := make(map[string]struct{})
	if dir == "" {
		return set
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return set
	}
	for _, e := range entries {
		if !e.IsDir() && isJPEGName(e.Name()) {
			set[e.Name()] = struct{}{}
		}
	}
	return set
}

// waitForNewCapturedFile menunggu file JPEG BARU (tak ada di `before`) muncul di
// dir dan transfer-nya selesai (ukuran stabil), lalu mengembalikan path-nya.
// Kalau ada beberapa file baru, ambil yang paling baru (mtime terbesar).
func waitForNewCapturedFile(dir string, before map[string]struct{}, timeout time.Duration) (string, error) {
	deadline := time.Now().Add(timeout)
	for {
		entries, err := os.ReadDir(dir)
		if err == nil {
			var candidate string
			var candMod time.Time
			for _, e := range entries {
				if e.IsDir() || !isJPEGName(e.Name()) {
					continue
				}
				if _, seen := before[e.Name()]; seen {
					continue
				}
				info, iErr := e.Info()
				if iErr != nil {
					continue
				}
				if candidate == "" || info.ModTime().After(candMod) {
					candMod = info.ModTime()
					candidate = filepath.Join(dir, e.Name())
				}
			}
			// Tunggu transfer selesai: ukuran stabil di dua pembacaan.
			if candidate != "" && isFileSizeStable(candidate) {
				return candidate, nil
			}
		}

		if time.Now().After(deadline) {
			return "", fmt.Errorf("timeout menunggu file capture baru")
		}
		time.Sleep(150 * time.Millisecond)
	}
}

// isFileSizeStable true kalau ukuran file tidak berubah pada dua pembacaan
// (~120ms) dan > 0 — menandakan digiCamControl selesai menulis/transfer file.
func isFileSizeStable(path string) bool {
	info1, err := os.Stat(path)
	if err != nil || info1.Size() == 0 {
		return false
	}
	time.Sleep(120 * time.Millisecond)
	info2, err := os.Stat(path)
	if err != nil {
		return false
	}
	return info1.Size() == info2.Size()
}

// copyCapturedFile menyalin file full-res APA ADANYA (byte-for-byte, tanpa
// re-encode) dari folder capture digiCamControl ke folder sesi.
func copyCapturedFile(src, sessionDir string) (string, error) {
	in, err := os.Open(src)
	if err != nil {
		return "", fmt.Errorf("gagal buka file capture: %w", err)
	}
	defer in.Close()

	ext := strings.ToLower(filepath.Ext(src))
	if ext == "" {
		ext = ".jpg"
	}
	fileName := fmt.Sprintf("canon_%d%s", time.Now().UnixMilli(), ext)
	dstPath := filepath.Join(sessionDir, fileName)

	out, err := os.Create(dstPath)
	if err != nil {
		return "", fmt.Errorf("gagal buat file: %w", err)
	}
	defer out.Close()

	if _, err := io.Copy(out, in); err != nil {
		return "", fmt.Errorf("gagal salin file capture: %w", err)
	}
	return dstPath, nil
}

func waitForFreshFrameAfterCapture(beforeHash [16]byte, timeout time.Duration) ([]byte, error) {
	deadline := time.Now().Add(timeout)

	for {
		frame, err := fetchLiveViewFrameBytes()
		if err == nil {
			h := md5.Sum(frame)
			captureLiveFrameHash(frame)
			if h != beforeHash {
				return frame, nil
			}
		}

		if time.Now().After(deadline) {
			break
		}
		time.Sleep(80 * time.Millisecond)
	}

	return nil, fmt.Errorf("timeout menunggu frame baru")
}

func saveCaptureFrame(sessionDir string, frame []byte) (string, error) {
	fileName := fmt.Sprintf("canon_%d.jpg", time.Now().UnixMilli())
	filePath := filepath.Join(sessionDir, fileName)

	f, err := os.Create(filePath)
	if err != nil {
		return "", fmt.Errorf("gagal buat file: %w", err)
	}
	defer f.Close()

	if _, err := f.Write(frame); err != nil {
		return "", fmt.Errorf("gagal tulis file: %w", err)
	}

	return filePath, nil
}

// downloadLastCaptured download foto terakhir dari digiCamControl.
// sessionID di-pass dari pemanggil untuk konsistensi signature, tapi
// folder tujuan sudah lengkap di sessionDir.
func downloadLastCaptured(_ string, sessionDir string) (string, error) {
	root := digiCamRootURL()
	base := digiCamBaseURL()
	nonce := fmt.Sprintf("%d", time.Now().UnixNano())

	body, err := digiCamReadFirstAvailable([]string{
		root + "/liveview.jpg?_ts=" + nonce,
		root + "/preview.jpg?_ts=" + nonce,
		root + "/lastcaptured?_ts=" + nonce,
		base + "/lastcaptured?_ts=" + nonce,
	})
	if err != nil {
		return "", fmt.Errorf("gagal download foto: %w", err)
	}

	return saveCaptureFrame(sessionDir, body)
}

// GetLiveViewFrame ambil 1 frame dari live view Canon (digiCamControl).
func GetLiveViewFrame() ([]byte, error) {
	frame, err := fetchLiveViewFrameBytes()
	if err != nil {
		return nil, err
	}

	captureLiveFrameHash(frame)
	return frame, nil
}

func fetchLiveViewFrameBytes() ([]byte, error) {
	root := digiCamRootURL()
	base := digiCamBaseURL()
	nonce := fmt.Sprintf("%d", time.Now().UnixNano())

	frame, err := digiCamReadFirstAvailable([]string{
		root + "/liveview.jpg?_ts=" + nonce,
		root + "/preview.jpg?_ts=" + nonce,
		base + "/liveview?_ts=" + nonce,
	})
	if err != nil {
		return nil, fmt.Errorf("gagal ambil liveview: %w", err)
	}

	return frame, nil
}
