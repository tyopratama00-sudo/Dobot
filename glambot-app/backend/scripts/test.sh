#!/bin/sh
# Jalankan tes Go backend di database photobooth_test.
#
#   scripts/test.sh                      # semua paket
#   scripts/test.sh ./handlers -run Tema # argumen diteruskan ke go test
#
# TEST_DATABASE_URL diambil dari environment kalau sudah diset. Kalau belum,
# diturunkan dari DATABASE_URL di backend/.env dengan nama database diganti
# photobooth_test. URL tidak pernah dicetak.
set -eu

cd "$(dirname "$0")/.."

if [ -z "${TEST_DATABASE_URL:-}" ]; then
	raw=$(grep -E '^DATABASE_URL=' .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d "\"'\r") || true
	if [ -z "$raw" ]; then
		echo "DATABASE_URL tidak ditemukan di backend/.env; set TEST_DATABASE_URL manual." >&2
		exit 1
	fi
	base=${raw%%\?*}
	query=""
	case "$raw" in *\?*) query="?${raw#*\?}" ;; esac
	TEST_DATABASE_URL="${base%/*}/photobooth_test$query"
	export TEST_DATABASE_URL
fi

[ $# -gt 0 ] || set -- ./...
exec go test -count=1 "$@"
