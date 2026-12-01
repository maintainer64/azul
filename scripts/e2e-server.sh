#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/azul-e2e.XXXXXX")
pid=''
cleanup() {
  if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; fi
  rm -f "$scratch/azul" "$scratch/game.sqlite" "$scratch/game.sqlite-shm" "$scratch/game.sqlite-wal"
  rmdir "$scratch"
}
trap cleanup EXIT
trap 'exit 0' TERM INT
CGO_ENABLED=0 go build -tags embedweb -o "$scratch/azul" ./cmd/server
AZUL_ADDR=127.0.0.1:18085 AZUL_DB="$scratch/game.sqlite" "$scratch/azul" &
pid=$!
wait "$pid"
