package handlers

import (
	"net/http"
	"testing"

	"photobooth/services"
)

// Kamera foto: digicam secara default; admin memilih webcam dan pilihan itu
// langsung dipakai layanan kamera, tanpa restart backend.
func TestCameraSourceSwitchAppliesToCameraService(t *testing.T) {
	isolatedDB(t)
	t.Cleanup(func() { services.SetCameraSource(services.CameraDigicam) })

	if got := LoadCameraSource(); got != services.CameraDigicam {
		t.Fatalf("default camera = %q, want digicam", got)
	}
	code, cfg, msg := patchSettings(t, `{"cameraSource":"webcam"}`)
	if code != http.StatusOK || cfg.CameraSource != services.CameraWebcam {
		t.Fatalf("webcam: %d %q %+v", code, msg, cfg)
	}
	if services.CameraSource() != services.CameraWebcam {
		t.Fatal("camera service still uses digicam after admin chose webcam")
	}

	// Backend restart: pilihan tersimpan dipasang lagi.
	services.SetCameraSource(services.CameraDigicam)
	if got := LoadCameraSource(); got != services.CameraWebcam {
		t.Fatalf("after restart camera = %q, want webcam", got)
	}

	if code, _, _ := patchSettings(t, `{"cameraSource":"canon"}`); code != http.StatusBadRequest {
		t.Fatalf("unknown camera accepted: %d", code)
	}
	if code, cfg, msg := patchSettings(t, `{"cameraSource":"digicam"}`); code != http.StatusOK || cfg.CameraSource != services.CameraDigicam {
		t.Fatalf("digicam: %d %q %+v", code, msg, cfg)
	}
	if services.CameraSource() != services.CameraDigicam {
		t.Fatal("camera service still uses webcam after admin chose digicam")
	}
}
