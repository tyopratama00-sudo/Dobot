#!/bin/sh
# Pemeriksaan otomatis glambot-app. Semua langkah dijalankan; kegagalan
# dirangkum di akhir dan membuat exit code bukan nol.
#
#   glambot-app/scripts/check.sh          # lengkap, termasuk tes Go di photobooth_test
#   glambot-app/scripts/check.sh --fast   # tanpa tes Go (dipakai pre-commit)
set -u

app=$(cd "$(dirname "$0")/.." && pwd)
fast=0
[ "${1:-}" = "--fast" ] && fast=1
failed=""

run() {
	name=$1
	shift
	printf '\n== %s\n' "$name"
	if ! "$@"; then
		failed="$failed\n  - $name"
	fi
}

# gofmt membaca isi tanpa CR, karena core.autocrlf membuat salinan kerja CRLF.
gofmt_clean() {
	bad=$(find "$app/backend" -name '*.go' -not -path '*/node_modules/*' | while read -r f; do
		[ -n "$(tr -d '\r' <"$f" | gofmt -l 2>&1)" ] && echo "  ${f#"$app"/}"
	done)
	[ -z "$bad" ] && return 0
	echo "Belum rapi menurut gofmt (jalankan gofmt -w):"
	echo "$bad"
	return 1
}

# Tes hanya boleh memakai database lewat dbtest.Schema; config.Load() dan
# DatabaseURL menunjuk database booth asli dari backend/.env.
no_real_db_tests() {
	hits=$(grep -rnE 'config\.Load\(|DatabaseURL' --include='*_test.go' "$app/backend" | grep -v '/node_modules/')
	[ -z "$hits" ] && return 0
	echo "Tes menyentuh database dari backend/.env; pakai isolatedDB/freshDB:"
	echo "$hits"
	return 1
}

go_build() { (cd "$app/backend" && go build ./... && go vet ./...); }
go_test() { "$app/backend/scripts/test.sh"; }
# Prisma client di-generate dulu: worktree baru atau npm ci --ignore-scripts belum punya.
ts_check() { (cd "$app/frontend" && npm run -s db:generate >/dev/null && npx tsc -p tsconfig.json --noEmit); }
ts_unit() { (cd "$app/frontend" && npx vitest run --project unit); }

run "gofmt" gofmt_clean
run "tes tanpa database asli" no_real_db_tests
run "go build + vet" go_build
[ "$fast" = 1 ] || run "go test (photobooth_test)" go_test
run "typecheck frontend" ts_check
run "tes unit frontend" ts_unit

if [ -n "$failed" ]; then
	printf '\nGAGAL:%b\n' "$failed"
	exit 1
fi
printf '\nSemua pemeriksaan lulus.\n'
