#!/bin/sh
# Pemeriksaan otomatis glambot-app. Semua langkah dijalankan; kegagalan
# dirangkum di akhir dan membuat exit code bukan nol. Output sebuah langkah
# hanya dicetak kalau langkah itu gagal, atau selalu dengan -v.
#
#   glambot-app/scripts/check.sh          # lengkap, termasuk tes Go di photobooth_test
#   glambot-app/scripts/check.sh --fast   # tanpa tes Go (dipakai pre-commit)
#   glambot-app/scripts/check.sh -v       # cetak output semua langkah
set -u

app=$(cd "$(dirname "$0")/.." && pwd)
repo=$(git -C "$app" rev-parse --show-toplevel)
fast=0
verbose=0
for arg in "$@"; do
	case $arg in
	--fast) fast=1 ;;
	-v) verbose=1 ;;
	esac
done
failed=""
log=$(mktemp)
trap 'rm -f "$log"' EXIT

run() {
	name=$1
	shift
	printf '== %s ... ' "$name"
	if "$@" >"$log" 2>&1; then
		echo lulus
		[ "$verbose" = 1 ] && cat "$log"
	else
		echo GAGAL
		cat "$log"
		failed="$failed\n  - $name"
	fi
	return 0
}

# File yang cocok dengan .gitignore tapi tetap ter-track (masuk sebelum aturan
# ignore-nya ada). Begitulah foto sesi pelanggan dulu ikut ter-commit.
no_tracked_ignored() {
	hits=$(git -C "$repo" ls-files -ci --exclude-standard)
	[ -z "$hits" ] && return 0
	echo "Ter-track padahal di-ignore (lepaskan dengan git rm --cached):"
	echo "$hits" | sed 's/^/  /'
	return 1
}

# npm install/prune tidak membuang workspace yang foldernya sudah dihapus dari
# package-lock.json; entri itu tinggal sebagai "extraneous".
lockfile_clean() {
	(cd "$app/frontend" && node -e '
const fs = require("fs");
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const bad = Object.entries(lock.packages)
  .filter(([k, v]) => v.extraneous || (k && !k.includes("node_modules/") && !fs.existsSync(k)))
  .map(([k]) => k);
if (bad.length) {
  console.log("package-lock.json memuat entri basi (hapus entrinya, lalu npm install):");
  for (const k of bad) console.log("  " + k);
  process.exit(1);
}')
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

# Status sesi hanya boleh diubah lewat paket sessionstatus (ADR 0004); UPDATE
# langsung melewati tabel aturannya.
session_status_writes() {
	hits=$(find "$app/backend" -name '*.go' ! -name '*_test.go' ! -path '*/node_modules/*' ! -path '*/sessionstatus/*' -print0 |
		xargs -0 perl -0777 -ne 'while (/UPDATE\s+sessions\s+SET[^`]*?\bstatus\s*=/gi) { print "$ARGV\n" }' | sort -u)
	[ -z "$hits" ] && return 0
	echo "Status sesi diubah di luar sessionstatus.Transition (ADR 0004):"
	echo "$hits"
	return 1
}

go_build() { (cd "$app/backend" && go build ./... && go vet ./...); }
go_test() { "$app/backend/scripts/test.sh"; }
ts_check() { (cd "$app/frontend" && npx tsc -p tsconfig.json --noEmit); }
ts_unit() { (cd "$app/frontend" && npx vitest run --project unit); }

run "file ter-track yang di-ignore" no_tracked_ignored
run "gofmt" gofmt_clean
run "tes tanpa database asli" no_real_db_tests
run "status sesi lewat sessionstatus" session_status_writes
run "go build + vet" go_build
[ "$fast" = 1 ] || run "go test (photobooth_test)" go_test
run "lockfile frontend" lockfile_clean
run "typecheck frontend" ts_check
run "tes unit frontend" ts_unit

if [ -n "$failed" ]; then
	printf '\nGAGAL:%b\n' "$failed"
	exit 1
fi
printf '\nSemua pemeriksaan lulus.\n'
