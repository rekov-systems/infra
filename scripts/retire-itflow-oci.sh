#!/usr/bin/env bash
set -Eeuo pipefail

# Permanently removes only the retired ITFlow deployment from OCI. No backups.
# Stalwart mail and ChatterMate are explicitly checked and left untouched.
readonly expected_host="rekov-control"
readonly app_root="/opt/rekov/rekov-ops"
readonly legacy_itflow_root="/opt/rekov/itflow"
readonly itflow_mcp_root="/opt/rekov/itflow-mcp"
readonly caddyfile="/opt/rekov/chattermate/Caddyfile"
readonly mail_container="rekov-stalwart-oci"
readonly mail_health_url="http://127.0.0.1:8181/healthz/live"
readonly itflow_hostname="management.rekov.co"
readonly compose_file="$app_root/compose.yml"
readonly itflow_mcp_container="rekov-itflow-mcp"
readonly itflow_mcp_volume="itflow-mcp_jcflow-issuances"

[[ "$(hostname)" == "$expected_host" ]] || {
  echo "Refusing: this is not the expected OCI host ($expected_host)." >&2
  exit 70
}
[[ -f "$caddyfile" ]] || { echo "ChatterMate Caddyfile not found; refusing cleanup." >&2; exit 71; }

python3 - "$caddyfile" "$itflow_hostname" <<'PY'
import re, sys
from pathlib import Path
text = Path(sys.argv[1]).read_text()
host = re.escape(sys.argv[2])
if re.search(rf"(?m)^{host}\s*\{{", text) and not re.search(
    rf"(?ms)^# Rekov ITFlow\s*\n{host}\s*\{{.*?^\}}", text
):
    raise SystemExit("management.rekov.co is not marked as ITFlow; refusing destructive cleanup")
PY

mail_route_before="$(python3 - "$caddyfile" <<'PY'
import hashlib, re, sys
from pathlib import Path
text = Path(sys.argv[1]).read_text()
match = re.search(r"(?ms)^# Rekov Stalwart mail\.rekov\.co\s*\n.*?^\}\s*$", text)
if not match:
    raise SystemExit("Stalwart mail Caddy route is missing; refusing cleanup")
print(hashlib.sha256(match.group(0).encode()).hexdigest())
PY
)"

docker inspect "$mail_container" >/dev/null 2>&1 || {
  echo "Stalwart mail container is missing; refusing cleanup." >&2
  exit 72
}
mail_container_id_before="$(docker inspect --format '{{.Id}}' "$mail_container")"
[[ "$(docker inspect --format '{{.State.Running}}' "$mail_container")" == true ]] || {
  echo "Stalwart is not running; refusing cleanup." >&2
  exit 73
}
curl --fail --silent --show-error "$mail_health_url" >/dev/null || {
  echo "Stalwart health check failed; refusing cleanup." >&2
  exit 74
}

echo "Removing ITFlow project and its volumes without creating a backup."
if [[ -f "$compose_file" ]]; then
  if [[ -f "$app_root/.env" ]]; then
    docker compose --project-name rekov-ops --env-file "$app_root/.env" \
      -f "$compose_file" down --volumes --remove-orphans
  else
    docker compose --project-name rekov-ops -f "$compose_file" \
      down --volumes --remove-orphans
  fi
fi

# Remove only residual Docker objects explicitly labelled as the ITFlow project.
mapfile -t itflow_containers < <(docker ps -aq --filter label=com.docker.compose.project=rekov-ops)
if ((${#itflow_containers[@]})); then docker rm -f "${itflow_containers[@]}"; fi
mapfile -t itflow_volumes < <(docker volume ls -q --filter label=com.docker.compose.project=rekov-ops)
if ((${#itflow_volumes[@]})); then docker volume rm "${itflow_volumes[@]}"; fi

# Remove the previously separate ITFlow MCP integration and source/data trees
# found during the read-only inventory. These names are exact and do not match
# ChatterMate, Stalwart, or the independent FreeITSM MCP service.
if docker container inspect "$itflow_mcp_container" >/dev/null 2>&1; then
  docker rm -f "$itflow_mcp_container"
fi
if docker volume inspect "$itflow_mcp_volume" >/dev/null 2>&1; then
  docker volume rm "$itflow_mcp_volume"
fi
for retired_path in "$legacy_itflow_root" "$itflow_mcp_root"; do
  if [[ -e "$retired_path" ]]; then rm -rf -- "$retired_path"; fi
done

if [[ -d "$app_root" ]]; then rm -rf -- "$app_root"; fi

python3 - "$caddyfile" "$itflow_hostname" <<'PY'
import re, sys
from pathlib import Path
path = Path(sys.argv[1])
host = re.escape(sys.argv[2])
text = path.read_text()
pattern = re.compile(rf"(?ms)^# Rekov ITFlow\s*\n{host}\s*\{{.*?^\}}\s*\n?")
updated, count = pattern.subn("", text, count=1)
if count == 0 and re.search(rf"(?m)^{host}\s*\{{", text):
    raise SystemExit("Found an unmanaged management.rekov.co block; refusing to alter Caddy")
path.write_text(updated)
PY

caddy_id="$(docker compose --project-name chattermate -f /opt/rekov/chattermate/docker-compose.yml ps -q caddy)"
[[ -n "$caddy_id" ]] || { echo "ChatterMate Caddy container is missing." >&2; exit 75; }
docker exec "$caddy_id" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker exec "$caddy_id" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile

mail_route_after="$(python3 - "$caddyfile" <<'PY'
import hashlib, re, sys
from pathlib import Path
text = Path(sys.argv[1]).read_text()
match = re.search(r"(?ms)^# Rekov Stalwart mail\.rekov\.co\s*\n.*?^\}\s*$", text)
if not match:
    raise SystemExit("Stalwart mail Caddy route is missing after cleanup")
print(hashlib.sha256(match.group(0).encode()).hexdigest())
PY
)"
[[ "$mail_route_after" == "$mail_route_before" ]] || {
  echo "Mail Caddy route changed unexpectedly; investigate immediately." >&2
  exit 76
}
[[ "$(docker inspect --format '{{.Id}}' "$mail_container")" == "$mail_container_id_before" ]]
[[ "$(docker inspect --format '{{.State.Running}}' "$mail_container")" == true ]]
curl --fail --silent --show-error "$mail_health_url" >/dev/null
! docker ps -aq --filter label=com.docker.compose.project=rekov-ops | grep -q .
! docker volume ls -q --filter label=com.docker.compose.project=rekov-ops | grep -q .
[[ ! -e "$app_root" ]]
! docker container inspect "$itflow_mcp_container" >/dev/null 2>&1
! docker volume inspect "$itflow_mcp_volume" >/dev/null 2>&1
[[ ! -e "$legacy_itflow_root" && ! -e "$itflow_mcp_root" ]]

echo "All identified ITFlow files, containers, and volumes removed. No ITFlow data backup was made."
echo "Stalwart container and mail route remain unchanged and healthy."
