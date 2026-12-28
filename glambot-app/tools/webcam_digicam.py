"""Service webcam yang bicara API HTTP digiCamControl.

Backend memotret dengan meminta gambar ke kamera foto lewat API digiCamControl.
Saat admin memilih Kamera = Webcam (Pengaturan), backend memakai service ini
(WEBCAM_BASE_URL, default http://localhost:5514/api) alih-alih digiCamControl.

Resolusi: tanpa --width/--height webcam diminta resolusi TERTINGGI yang
didukungnya (format MJPG, supaya resolusi besar tetap lancar). Ada dua keluaran:

    /liveview.jpg, /preview.jpg, /api/liveview   preview kecil untuk live view
                                                 booth & GIF (--preview, q80)
    /capture.jpg, /lastcaptured, /api/lastcaptured  foto: resolusi penuh, q95,
                                                 dari frame SESUDAH permintaan

start.ps1 menjalankannya di pane "webcam". Manual, dengan Python dari
virtualenv dobot (sudah berisi OpenCV):

    glambot-app\\dobot\\venv\\Scripts\\python.exe glambot-app\\tools\\webcam_digicam.py

Opsi: --index 0 (webcam ke berapa), --width/--height (paksa resolusi; default
tertinggi), --quality 95, --preview 1280, --port 5514, --idle 20 (detik tanpa
permintaan sebelum webcam dilepas).

Webcam baru dibuka saat ada permintaan frame dan dilepas lagi kalau lama tidak
diminta, jadi selama admin memakai Digicam perangkatnya tidak dikunci.
Ctrl+C untuk berhenti.
"""

import argparse
import json
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import cv2

PREVIEW_PATHS = {"/liveview.jpg", "/preview.jpg", "/api/liveview"}
PHOTO_PATHS = {"/capture.jpg", "/lastcaptured", "/api/lastcaptured", "/api/capture.jpg"}
PREVIEW_QUALITY = 80
# Diminta sebesar ini, DirectShow memilih resolusi terbesar yang didukung webcam.
MAX_REQUEST = 10000


class Webcam:
    """Membaca webcam selama ada yang meminta frame; JPEG dibuat saat diminta."""

    def __init__(self, index, width, height, quality, preview, idle_sec):
        self.index = index
        self.width = width
        self.height = height
        self.quality = quality
        self.preview = preview
        self.idle_sec = idle_sec
        self.cap = None
        self.size = None
        self.cond = threading.Condition()
        self.frame = None
        self.seq = 0
        self.cache = {}            # (jenis, seq) -> JPEG
        self.wanted_at = 0.0
        threading.Thread(target=self._loop, daemon=True).start()

    def _open(self):
        backend = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY
        cap = cv2.VideoCapture(self.index, backend)
        if not cap.isOpened():
            cap.release()
            print(f"Webcam index {self.index} tidak bisa dibuka. Tutup aplikasi lain yang memakai webcam, "
                  f"atau ganti WEBCAM_INDEX di backend\\.env.", flush=True)
            return None
        # MJPG dulu: format mentah (YUY2) di resolusi tinggi sering ditolak atau
        # hanya beberapa fps lewat USB.
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.width or MAX_REQUEST)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.height or MAX_REQUEST)
        self.size = (int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)))
        print(f"Webcam dibuka ({self.size[0]}x{self.size[1]})", flush=True)
        return cap

    def _close(self):
        self.cap.release()
        self.cap = None
        with self.cond:
            self.frame = None
            self.cache.clear()
        print("Webcam dilepas (tidak ada permintaan)", flush=True)

    def _loop(self):
        while True:
            idle = time.monotonic() - self.wanted_at > self.idle_sec
            if self.cap is None:
                if idle:
                    time.sleep(0.1)
                    continue
                self.cap = self._open()
                if self.cap is None:
                    time.sleep(2)
                    continue
            elif idle:
                self._close()
                continue
            ok, frame = self.cap.read()
            if not ok:
                time.sleep(0.1)
                continue
            with self.cond:
                self.frame = frame
                self.seq += 1
                self.cache.clear()
                self.cond.notify_all()

    def _frame(self, newer_than, wait):
        """Frame dengan seq > newer_than; webcam yang belum terbuka dibuka dulu.
        `wait` di bawah timeout HTTP backend 8 detik; buka DSHOW dingin 1-4 detik."""
        self.wanted_at = time.monotonic()
        with self.cond:
            self.cond.wait_for(lambda: self.frame is not None and self.seq > newer_than, timeout=wait)
            if self.frame is None or self.seq <= newer_than:
                return None, None
            return self.frame, self.seq

    def _encode(self, kind, frame, seq, quality, scale_to=None):
        key = (kind, seq)
        with self.cond:
            if key in self.cache:
                return self.cache[key]
        if scale_to:
            h, w = frame.shape[:2]
            f = scale_to / max(w, h)
            if f < 1:
                frame = cv2.resize(frame, (round(w * f), round(h * f)), interpolation=cv2.INTER_LINEAR)
        ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
        if not ok:
            return None
        jpeg = buf.tobytes()
        with self.cond:
            if self.seq == seq:
                self.cache[key] = jpeg
        return jpeg

    def preview_jpeg(self):
        frame, seq = self._frame(newer_than=0, wait=6.0)
        return None if frame is None else self._encode("preview", frame, seq, PREVIEW_QUALITY, self.preview)

    def photo_jpeg(self):
        """Resolusi penuh dari frame yang diambil SESUDAH permintaan ini masuk,
        supaya foto adalah momen jepret, bukan frame lama di buffer."""
        with self.cond:
            current = self.seq if self.frame is not None else 0
        frame, seq = self._frame(newer_than=current, wait=6.0)
        return None if frame is None else self._encode("photo", frame, seq, self.quality)


def make_handler(cam, name):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            url = urlparse(self.path)
            if url.path in PREVIEW_PATHS or url.path in PHOTO_PATHS:
                jpeg = cam.photo_jpeg() if url.path in PHOTO_PATHS else cam.preview_jpeg()
                if jpeg is None:
                    return self._send(503, b"webcam belum siap", "text/plain")
                return self._send(200, jpeg, "image/jpeg")
            if url.path == "/api/camera":
                size = f" {cam.size[0]}x{cam.size[1]}" if cam.size else ""
                return self._send(200, json.dumps({"name": name + size}).encode(), "application/json")
            # Perintah shutter/liveview window digiCamControl: cukup dijawab OK.
            if (url.path == "/" and url.query.upper().startswith("CMD=")) or url.path == "/api/capture":
                return self._send(200, b"OK", "text/plain")
            self._send(404, b"not found", "text/plain")

        def _send(self, status, body, ctype):
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, fmt, *args):
            if "capture" in self.path or "CMD=" in self.path:
                print(f"  [foto] {self.path}", flush=True)

    return Handler


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--index", type=int, default=0)
    ap.add_argument("--width", type=int, default=0, help="0 = resolusi tertinggi webcam")
    ap.add_argument("--height", type=int, default=0, help="0 = resolusi tertinggi webcam")
    ap.add_argument("--quality", type=int, default=95, help="kualitas JPEG foto")
    ap.add_argument("--preview", type=int, default=1280, help="sisi terpanjang live view")
    ap.add_argument("--port", type=int, default=5514)
    ap.add_argument("--idle", type=float, default=20.0)
    args = ap.parse_args()

    cam = Webcam(args.index, args.width, args.height, args.quality, args.preview, args.idle)
    name = f"Webcam {args.index}"
    server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(cam, name))
    print(f"Service webcam siap di http://localhost:{args.port}  (webcam index {args.index}, "
          f"dibuka saat diminta)  Ctrl+C untuk berhenti", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Berhenti.")


if __name__ == "__main__":
    main()
