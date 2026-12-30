package services

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

// Self-test robot dijalankan layanan Python (connect → enable → initial position →
// disable). Backend hanya membaca dan memicunya. Keputusan:
// .scratch/robot-selftest/spec.md.

const (
	RobotSelfTestIdle    = "idle"
	RobotSelfTestTesting = "testing"
	RobotSelfTestPassed  = "passed"
	RobotSelfTestFailed  = "failed"
)

// RobotSelfTest adalah status self-test seperti dilaporkan GET /robot/selftest.
type RobotSelfTest struct {
	Status        string `json:"status"`
	Reason        string `json:"reason,omitempty"`
	Warning       string `json:"warning,omitempty"`
	StartedAt     string `json:"startedAt,omitempty"`
	FinishedAt    string `json:"finishedAt,omitempty"`
	SessionActive bool   `json:"sessionActive"`
}

// Ready: booth boleh menerima sesi hanya kalau self-test terakhir lolos dan
// robot masih tersambung (layanan Python melaporkan putus sebagai failed).
func (s RobotSelfTest) Ready() bool { return s.Status == RobotSelfTestPassed }

var robotSelfTestClient = &http.Client{Timeout: 4 * time.Second}

func robotSelfTestFailed(reason string) RobotSelfTest {
	return RobotSelfTest{Status: RobotSelfTestFailed, Reason: reason}
}

// FetchRobotSelfTest tidak pernah gagal: layanan yang tidak terjangkau atau
// belum dikonfigurasi dilaporkan sebagai self-test gagal.
func FetchRobotSelfTest() RobotSelfTest {
	base, err := robotBaseURL()
	if err != nil {
		return robotSelfTestFailed("Robot belum dikonfigurasi (ROBOT_API_URL)")
	}
	resp, err := robotSelfTestClient.Get(base + "/robot/selftest")
	if err != nil {
		return robotSelfTestFailed("Layanan robot tidak terjangkau")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return robotSelfTestFailed(fmt.Sprintf("Layanan robot menjawab status %d", resp.StatusCode))
	}
	var s RobotSelfTest
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&s); err != nil || s.Status == "" {
		return robotSelfTestFailed("Balasan self-test dari layanan robot tidak dikenal")
	}
	return s
}

// ErrRobotSelfTestBusy: self-test sudah berjalan atau ada sesi aktif (409 dari
// layanan Python). Message berisi alasan dari layanan.
type ErrRobotSelfTestBusy struct{ Message string }

func (e ErrRobotSelfTestBusy) Error() string { return e.Message }

// TriggerRobotSelfTest = tombol "Hubungkan ulang robot": layanan Python membuka
// socket baru lalu menjalankan self-test di background.
func TriggerRobotSelfTest() (RobotSelfTest, error) {
	base, err := robotBaseURL()
	if err != nil {
		return RobotSelfTest{}, err
	}
	resp, err := robotSelfTestClient.Post(base+"/robot/selftest", "application/json", nil)
	if err != nil {
		return RobotSelfTest{}, fmt.Errorf("layanan robot tidak terjangkau")
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))

	if resp.StatusCode == http.StatusConflict {
		var e struct {
			Error string `json:"error"`
		}
		_ = json.Unmarshal(body, &e)
		if e.Error == "" {
			e.Error = "Robot sedang sibuk"
		}
		return RobotSelfTest{}, ErrRobotSelfTestBusy{Message: e.Error}
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return RobotSelfTest{}, fmt.Errorf("layanan robot menjawab status %d", resp.StatusCode)
	}
	var s RobotSelfTest
	if err := json.Unmarshal(body, &s); err != nil {
		return RobotSelfTest{}, fmt.Errorf("balasan self-test tidak dikenal")
	}
	return s, nil
}
