#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="rekov-control"
readonly root="/opt/rekov/chattermate"
readonly source_dir="$root/mcp-identity-source-0b015346"
readonly staged_archive="/tmp/chattermate-mcp-identity-source.tar.gz"
readonly staged_identity_env="/tmp/rekov-mcp-identity/mcp-identity.env"
readonly staged_override="/tmp/chattermate-mcp-identity-compose.override.yml"
readonly override="$root/docker-compose.override.yml"
readonly identity_env="$root/.env.rekov"
readonly backup_override="/tmp/chattermate-mcp-identity-compose.override.previous"
readonly backup_identity_env="/tmp/chattermate-mcp-identity-identity-env.previous"
readonly backend_image="rekov/chattermate-backend:1.0.35-mcp-identity"
readonly frontend_image="rekov/chattermate-frontend:1.0.35-mcp-identity"
readonly compose=(docker compose --project-name chattermate -f "$root/docker-compose.yml" -f "$override")
readonly service_candidates=(backend frontend knowledge_processor crm_sync ticket_investigator)

case "$(uname -m)" in
  aarch64|arm64) export BUILDPLATFORM=linux/arm64 ;;
  x86_64|amd64) export BUILDPLATFORM=linux/amd64 ;;
  *) echo "Unsupported host architecture: $(uname -m)" >&2; exit 77 ;;
esac

configured_services() {
  "${compose[@]}" config --services 2>/dev/null || true
}

available_app_services() {
  local available=() selected=() service
  mapfile -t available < <(configured_services)
  for service in "${service_candidates[@]}"; do
    if printf '%s\n' "${available[@]}" | grep -Fxq "$service"; then
      selected+=("$service")
    fi
  done
  printf '%s\n' "${selected[@]}"
}

if [[ "$(hostname)" != "$expected_host" ]]; then
  echo "Refusing ChatterMate rebuild on unexpected host." >&2
  exit 70
fi
for name in chattermate-backend-1 chattermate-frontend-1; do
  docker inspect "$name" >/dev/null 2>&1 || {
    echo "Expected running ChatterMate container $name was not found." >&2
    exit 71
  }
  revision="$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$name")"
  version="$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "$name")"
  if [[ "$revision" != "0b0153463d6a3206a7fb88fd7c21ab6d33bd2fe9" || \
        ("$version" != "1.0.35" && "$version" != "1.0.35-mcp-identity") ]]; then
    echo "Refusing rebuild: $name is not the audited ChatterMate 1.0.35 source revision." >&2
    exit 72
  fi
done

memory_available="$(awk '/MemAvailable:/ {print $2 * 1024}' /proc/meminfo)"
disk_available="$(df -PB1 /opt | awk 'NR == 2 {print $4}')"
printf 'ChatterMate build preflight: RAM available %.1f GiB; /opt free %.1f GiB.\n' \
  "$(awk -v bytes="$memory_available" 'BEGIN {print bytes / 1073741824}')" \
  "$(awk -v bytes="$disk_available" 'BEGIN {print bytes / 1073741824}')"
if (( memory_available < 6 * 1024 * 1024 * 1024 )); then
  echo "Refusing build: less than 6 GiB RAM is available; current containers are untouched." >&2
  exit 73
fi
if (( disk_available < 12 * 1024 * 1024 * 1024 )); then
  docker system df || true
  echo "Refusing build: less than 12 GiB disk space is available; current containers are untouched." >&2
  exit 74
fi

[[ -s "$staged_archive" && -s "$staged_override" && -s "$staged_identity_env" ]] || {
  echo "The tested ChatterMate source, compose override, or MCP identity secret is missing." >&2
  exit 75
}
identity_secret="$(sed -n 's/^REKOV_MCP_IDENTITY_SIGNING_SECRET=//p' "$staged_identity_env")"
[[ "$identity_secret" =~ ^[a-f0-9]{64}$ ]] || {
  echo "The shared MCP identity secret is missing or malformed." >&2
  exit 79
}
install -d -m 0755 "$root"
source_stage="${source_dir}.new"
rm -rf "$source_stage"
install -d -m 0755 "$source_stage"
tar -xzf "$staged_archive" -C "$source_stage"
grep -Fxq 'source_revision=0b0153463d6a3206a7fb88fd7c21ab6d33bd2fe9' "$source_stage/.rekov-build-metadata" || {
  echo "Source archive revision does not match the running ChatterMate source." >&2
  exit 76
}

had_override=false
had_identity_env=false
old_backend_image=""
old_frontend_image=""
if docker image inspect "$backend_image" >/dev/null 2>&1; then
  old_backend_image="$(docker image inspect --format '{{.Id}}' "$backend_image")"
fi
if docker image inspect "$frontend_image" >/dev/null 2>&1; then
  old_frontend_image="$(docker image inspect --format '{{.Id}}' "$frontend_image")"
fi
if [[ -f "$override" ]]; then
  cp -a "$override" "$backup_override"
  had_override=true
fi
if [[ -f "$identity_env" ]]; then
  cp -a "$identity_env" "$backup_identity_env"
  had_identity_env=true
fi
rollback() {
  local rc=$?
  trap - ERR
  if [[ "$had_override" == true ]]; then
    cp -a "$backup_override" "$override"
  else
    rm -f "$override"
  fi
  if [[ "$had_identity_env" == true ]]; then
    cp -a "$backup_identity_env" "$identity_env"
  else
    rm -f "$identity_env"
  fi
  if [[ -n "$old_backend_image" ]]; then docker image tag "$old_backend_image" "$backend_image" || true; fi
  if [[ -n "$old_frontend_image" ]]; then docker image tag "$old_frontend_image" "$frontend_image" || true; fi
  if [[ -d "${source_dir}.previous" ]]; then
    rm -rf "$source_dir"
    mv "${source_dir}.previous" "$source_dir"
  fi
  if [[ -f "$override" ]]; then
    mapfile -t services < <(available_app_services)
    if ((${#services[@]})); then
      docker compose --project-name chattermate -f "$root/docker-compose.yml" -f "$override" \
        up -d --no-deps "${services[@]}" || true
    fi
  elif [[ -f "$root/docker-compose.yml" ]]; then
    docker compose --project-name chattermate -f "$root/docker-compose.yml" \
      up -d --no-deps frontend backend || true
  fi
  echo "ChatterMate MCP identity deployment failed; restored the previous Compose config and image references." >&2
  exit "$rc"
}
trap rollback ERR

install -m 0644 "$staged_override" "$override"
install -o root -g root -m 0600 "$staged_identity_env" "$identity_env"
if [[ -d "$source_dir" ]]; then
  rm -rf "${source_dir}.previous"
  mv "$source_dir" "${source_dir}.previous"
fi
mv "$source_stage" "$source_dir"
"${compose[@]}" config --quiet
mapfile -t services < <(available_app_services)
if ((${#services[@]} < 2)); then
  echo "Compose config does not contain both ChatterMate frontend and backend services." >&2
  exit 78
fi
COMPOSE_PARALLEL_LIMIT=1 "${compose[@]}" build --progress plain backend frontend
"${compose[@]}" up -d --no-deps "${services[@]}"

backend_id="$("${compose[@]}" ps -q backend)"
frontend_id="$("${compose[@]}" ps -q frontend)"
test -n "$backend_id" && test -n "$frontend_id"
for _ in $(seq 1 60); do
  if docker exec "$backend_id" curl -fsS http://127.0.0.1:8000/health >/dev/null 2>&1 && \
     docker exec "$frontend_id" curl -fsS http://127.0.0.1/ >/dev/null 2>&1; then
    break
  fi
  sleep 5
done
docker exec "$backend_id" curl -fsS http://127.0.0.1:8000/health >/dev/null
docker exec "$frontend_id" curl -fsS http://127.0.0.1/ >/dev/null
docker exec "$backend_id" python - <<'PY'
import json
import urllib.request
spec = json.load(urllib.request.urlopen("http://127.0.0.1:8000/openapi.json", timeout=10))
path = "/api/v1/webhooks/email/stalwart/{account_id}"
if path in spec.get("paths", {}):
    raise SystemExit("Stalwart mail webhook endpoint must remain absent from ChatterMate")
relay = "/api/v1/internal/email-verification/send"
if relay not in spec.get("paths", {}):
    raise SystemExit("Private email verification relay is missing from the running backend")
print("Stalwart email hook is absent; the private MCP identity relay remains available.")
from app.core.config import settings
from app.services.mcp_identity import signed_identity_header
if len(settings.REKOV_MCP_IDENTITY_SIGNING_SECRET.encode()) < 32:
    raise SystemExit("Shared Rekov Ops MCP identity secret is missing from ChatterMate")
header = signed_identity_header({
    "org_id": "deployment-check", "channel": "web",
    "subject": "deployment-check", "session_id": "deployment-check",
})
if "X-ChatterMate-Identity" not in header:
    raise SystemExit("ChatterMate could not sign a Rekov Ops MCP identity header")
print("Shared Rekov Ops MCP identity signing is configured in the running backend.")
PY

docker image inspect rekov/chattermate-backend:1.0.35-mcp-identity \
  --format 'backend={{index .Config.Labels "org.opencontainers.image.revision"}}'
docker image inspect rekov/chattermate-frontend:1.0.35-mcp-identity \
  --format 'frontend={{index .Config.Labels "org.opencontainers.image.revision"}}'
"${compose[@]}" ps --format '{{.Name}} | {{.Status}}'
rm -f "$backup_override" "$backup_identity_env" "$staged_archive" "$staged_override" "$staged_identity_env"
rm -rf "$root/stalwart-mta-source-0b015346" "$root/stalwart-mta-source-0b015346.previous"
trap - ERR
