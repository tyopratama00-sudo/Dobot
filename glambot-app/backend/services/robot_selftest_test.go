package services

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"photobooth/config"
)

func startSelfTestService(t *testing.T, h http.HandlerFunc) {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	prev := config.App
	config.App = &config.Config{RobotAPIURL: srv.URL}
	t.Cleanup(func() { config.App = prev })
}

func TestFetchRobotSelfTestReadsService(t *testing.T) {
	startSelfTestService(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/robot/selftest" || r.Method != http.MethodGet {
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		}
		w.Write([]byte(`{"status":"passed","reason":null,"warning":"Status ENABLE tidak terkonfirmasi oleh robot","startedAt":"a","finishedAt":"b","sessionActive":false}`))
	})
	s := FetchRobotSelfTest()
	if !s.Ready() || s.Warning == "" || s.FinishedAt != "b" {
		t.Fatalf("got %+v", s)
	}
}

func TestFetchRobotSelfTestNotReadyUnlessPassed(t *testing.T) {
	for _, body := range []string{
		`{"status":"testing"}`,
		`{"status":"failed","reason":"Koneksi ke robot terputus"}`,
		`{"status":"idle"}`,
	} {
		startSelfTestService(t, func(w http.ResponseWriter, r *http.Request) { w.Write([]byte(body)) })
		if s := FetchRobotSelfTest(); s.Ready() {
			t.Errorf("%s: ready", body)
		}
	}
}

func TestFetchRobotSelfTestServiceDownIsFailure(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	url := srv.URL
	srv.Close()
	prev := config.App
	config.App = &config.Config{RobotAPIURL: url}
	t.Cleanup(func() { config.App = prev })

	s := FetchRobotSelfTest()
	if s.Status != RobotSelfTestFailed || !strings.Contains(s.Reason, "tidak terjangkau") {
		t.Fatalf("got %+v", s)
	}
}

func TestFetchRobotSelfTestNotConfiguredIsFailure(t *testing.T) {
	prev := config.App
	config.App = &config.Config{}
	t.Cleanup(func() { config.App = prev })
	if s := FetchRobotSelfTest(); s.Status != RobotSelfTestFailed || s.Ready() {
		t.Fatalf("got %+v", s)
	}
}

func TestTriggerRobotSelfTestStarts(t *testing.T) {
	startSelfTestService(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("method %s", r.Method)
		}
		w.WriteHeader(http.StatusAccepted)
		w.Write([]byte(`{"status":"testing","sessionActive":false}`))
	})
	s, err := TriggerRobotSelfTest()
	if err != nil || s.Status != RobotSelfTestTesting {
		t.Fatalf("got %+v, %v", s, err)
	}
}

func TestTriggerRobotSelfTestBusyPassesReason(t *testing.T) {
	startSelfTestService(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusConflict)
		w.Write([]byte(`{"error":"Sesi sedang berjalan, coba lagi setelah sesi selesai"}`))
	})
	_, err := TriggerRobotSelfTest()
	var busy ErrRobotSelfTestBusy
	if !errors.As(err, &busy) || !strings.Contains(busy.Message, "Sesi sedang berjalan") {
		t.Fatalf("got %v", err)
	}
}
