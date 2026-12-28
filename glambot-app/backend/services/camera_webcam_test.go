package services

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"

	"photobooth/config"
)

// jpegOf: JPEG minimal (SOI ... EOI) yang lolos isJPEG, ditandai isinya.
func jpegOf(mark string) []byte {
	return append(append([]byte{0xFF, 0xD8}, mark...), 0xFF, 0xD9)
}

// Kamera Webcam: foto sesi diambil dari /capture.jpg (resolusi penuh), bukan
// dari liveview yang sudah diperkecil untuk layar booth.
func TestWebcamCaptureUsesFullResolutionPhoto(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/capture.jpg":
			w.Write(jpegOf("full"))
		case "/liveview.jpg", "/preview.jpg":
			w.Write(jpegOf("preview"))
		default:
			w.Write([]byte("OK"))
		}
	}))
	defer srv.Close()

	prevApp := config.App
	config.App = &config.Config{StoragePath: t.TempDir(), WebcamBaseURL: srv.URL + "/api"}
	cameraURLOnce = sync.Once{}
	SetCameraSource(CameraWebcam)
	t.Cleanup(func() {
		config.App = prevApp
		cameraURLOnce = sync.Once{}
		SetCameraSource(CameraDigicam)
	})

	path, err := TriggerCapture("sesi-webcam")
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, jpegOf("full")) {
		t.Fatalf("saved photo = %q, want the full-resolution capture", got)
	}
}
