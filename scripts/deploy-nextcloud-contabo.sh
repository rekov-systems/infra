#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="vmi3742078"
readonly install_dir="/opt/rekov/workspace"
readonly compose_file="$install_dir/docker-compose.yml"
readonly mail_container="rekov-stalwart"
readonly mail_health_url="http://127.0.0.1:8080/healthz/live"

[[ "$(hostname)" == "$expected_host" ]] || {
  echo "Refusing workspace installation on unexpected Contabo host." >&2
  exit 70
}
[[ -s /tmp/rekov-workspace/.env ]] || {
  echo "Cloudflare Tunnel credentials are missing." >&2
  exit 71
}
[[ -f /tmp/rekov-workspace/docker-compose.yml ]] || {
  echo "Nextcloud AIO compose file is missing." >&2
  exit 72
}

docker inspect "$mail_container" >/dev/null 2>&1 || {
  echo "Contabo Stalwart mail container is missing; refusing deployment." >&2
  exit 73
}
[[ "$(docker inspect --format '{{.State.Running}}' "$mail_container")" == true ]] || {
  echo "Contabo Stalwart is not running; refusing deployment." >&2
  exit 74
}
mail_container_id_before="$(docker inspect --format '{{.Id}}' "$mail_container")"
mail_ports_before="$(docker inspect --format '{{json .HostConfig.PortBindings}}' "$mail_container")"

for port in 8280 11000; do
  if ss -lntH | awk '{print $4}' | grep -Eq ":${port}$"; then
    echo "Port $port is already occupied; refusing to modify existing services." >&2
    exit 75
  fi
done

install -d -o root -g root -m 0750 "$install_dir"
install -o root -g root -m 0644 /tmp/rekov-workspace/docker-compose.yml "$compose_file"
install -o root -g root -m 0600 /tmp/rekov-workspace/.env "$install_dir/.env"
docker compose --project-name rekov-workspace -f "$compose_file" config --quiet
docker compose --project-name rekov-workspace -f "$compose_file" pull
docker compose --project-name rekov-workspace -f "$compose_file" up -d

for attempt in $(seq 1 30); do
  if curl --silent --insecure --output /dev/null --write-out '%{http_code}' \
    https://127.0.0.1:8280/ | grep -Eq '^(2|3|4)[0-9][0-9]$'; then
    break
  fi
  if [[ "$attempt" == 30 ]]; then
    echo "Nextcloud AIO management page did not start on loopback." >&2
    exit 76
  fi
  sleep 5
done

[[ "$(docker inspect --format '{{.Id}}' "$mail_container")" == "$mail_container_id_before" ]]
[[ "$(docker inspect --format '{{json .HostConfig.PortBindings}}' "$mail_container")" == "$mail_ports_before" ]]
[[ "$(docker inspect --format '{{.State.Running}}' "$mail_container")" == true ]]
curl --fail --silent --show-error "$mail_health_url" >/dev/null

echo "Nextcloud AIO master container is running at loopback 127.0.0.1:8280."
echo "Cloudflare Tunnel hostname: workspace.rekov.co -> http://127.0.0.1:11000."
echo "Stalwart container identity, status, and published ports remain unchanged."
docker compose --project-name rekov-workspace -f "$compose_file" ps --format '{{.Name}} | {{.Status}}'
