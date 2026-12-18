#!/usr/bin/env bash
set -euo pipefail

docker build -t azul:smoke .
container=$(docker run -d -p 127.0.0.1::8080 azul:smoke)
cleanup() {
  local exit_code=$? volume
  if [[ "$exit_code" != 0 ]]; then docker logs "$container" >&2 || true; fi
  volume=$(docker inspect --format '{{range .Mounts}}{{.Name}}{{end}}' "$container")
  docker rm -f "$container" >/dev/null
  docker volume rm "$volume" >/dev/null
}
trap cleanup EXIT
address=$(docker port "$container" 8080)
base="http://$address"
curl -fsS --retry 10 --retry-delay 1 --retry-max-time 15 --retry-connrefused "$base/healthz"
curl -fsS "$base/" | grep -q '/assets/'
curl -fsS "$base/api/rooms" | grep -q '^\[\]'
cookie=$(curl -fsS -X POST -D - -o /dev/null "$base/api/session" | awk 'tolower($1) == "set-cookie:" {split($2, fields, ";"); print fields[1]}')
curl -fsS -H "Cookie: $cookie" -H 'Content-Type: application/json' -d \
  '{"name":"Smoke","nickname":"Host","private":false,"settings":{"game":"azul","mode":"online","rules":"gray","timer":"soft","seconds":60,"seats":["human","easy"]}}' \
  "$base/api/rooms" | grep -q '"name":"Smoke"'
docker restart "$container" >/dev/null
base="http://$(docker port "$container" 8080)"
curl -fsS --retry 10 --retry-delay 1 --retry-max-time 15 --retry-connrefused "$base/api/rooms" | grep -q '"name":"Smoke"'
docker image inspect azul:smoke --format 'Container size: {{.Size}} bytes'
docker stats --no-stream --format 'Idle memory: {{.MemUsage}}' "$container"
if [[ "${AZUL_RUN_E2E:-0}" == 1 ]]; then
  AZUL_E2E_URL="$base" npm --prefix web run test:e2e
fi
