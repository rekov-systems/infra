#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="rekov-control"
readonly support_domain="support.rekov.co"
readonly chattermate_version="2.2.1"
readonly freeitsm_version="5.14.0"
readonly root="/opt/rekov"

if [[ "$(hostname)" != "$expected_host" ]]; then
  echo "Refusing support deployment on unexpected host." >&2
  exit 70
fi
if [[ -n "$(docker ps -aq)" ]]; then
  echo "Refusing first deployment: the audited OCI Docker host is not empty." >&2
  docker ps -a --format '{{.Names}} | {{.Status}}' >&2
  exit 71
fi
if ss -lntH | awk '{print $4}' | grep -Eq ':(80|443)$'; then
  echo "Refusing support deployment: ports 80/443 are already in use." >&2
  exit 72
fi

memory_available="$(awk '/MemAvailable:/ {print $2 * 1024}' /proc/meminfo)"
disk_available="$(df -PB1 /opt | awk 'NR == 2 {print $4}')"
if (( memory_available < 8 * 1024 * 1024 * 1024 )); then
  echo "Refusing support deployment: less than 8 GiB RAM is currently available." >&2
  exit 73
fi
if (( disk_available < 12 * 1024 * 1024 * 1024 )); then
  echo "Refusing support deployment: less than 12 GiB disk space is available." >&2
  exit 74
fi

install -d -m 0700 "$root"
if [[ ! -f "$root/chattermate/docker-compose.yml" ]]; then
  if [[ -e "$root/chattermate" ]]; then
    echo "Refusing to initialize over an existing ChatterMate directory." >&2
    exit 75
  fi
  command -v script >/dev/null || {
    echo "The util-linux script command is required for ChatterMate's guided init." >&2
    exit 76
  }
  printf 'y\nsupport.rekov.co\n\ncontact@rekov.co\n\n\n\n' \
    | script -q -e -c \
      "npx --yes chattermate-deploy@${chattermate_version} init ${root}/chattermate" \
      /dev/null
fi
test -f "$root/chattermate/docker-compose.yml"
grep -Fq "$support_domain" "$root/chattermate/Caddyfile"
chmod 0600 "$root/chattermate/backend/.env" "$root/chattermate/frontend/.env"

# Two vCPUs are available on this VM; keep embedding work bounded while leaving
# the model itself local, as in ChatterMate's supported self-hosted stack.
sed -i \
  -e 's/EMBEDDING_MAX_WORKERS=4/EMBEDDING_MAX_WORKERS=1/g' \
  -e 's/EMBEDDING_MAX_WORKERS=2/EMBEDDING_MAX_WORKERS=1/g' \
  -e 's/KB_MAX_WORKERS=4/KB_MAX_WORKERS=1/g' \
  -e 's/KB_MAX_WORKERS=2/KB_MAX_WORKERS=1/g' \
  "$root/chattermate/docker-compose.yml"

if ! docker compose -f "$root/chattermate/docker-compose.yml" ps -q | grep -q .; then
  (cd "$root/chattermate" && npx --yes chattermate-deploy@${chattermate_version} start)
else
  (cd "$root/chattermate" && docker compose up -d)
fi

freeitsm_root="$root/freeitsm"
install -d -m 0700 "$freeitsm_root/mcp-bridge"
install -m 0644 /tmp/rekov-support-deploy/freeitsm-compose.yml \
  "$freeitsm_root/docker-compose.yml"
install -m 0644 /tmp/rekov-support-deploy/mcp-bridge.Dockerfile \
  "$freeitsm_root/mcp-bridge/Dockerfile"
if [[ ! -s "$freeitsm_root/freeitsm.sql" ]]; then
  curl --fail --location --silent --show-error \
    "https://raw.githubusercontent.com/edmozley/freeitsm/v${freeitsm_version}/database/freeitsm.sql" \
    --output "$freeitsm_root/freeitsm.sql"
fi
if [[ ! -s "$freeitsm_root/.env" ]]; then
  umask 077
  db_password="$(openssl rand -hex 32)"
  root_password="$(openssl rand -hex 32)"
  cat > "$freeitsm_root/.env" <<EOF
FREEITSM_DB_PASSWORD=$db_password
MYSQL_ROOT_PASSWORD=$root_password
EOF
  unset db_password root_password
fi
if [[ ! -s "$freeitsm_root/.env.mcp" ]]; then
  cat > "$freeitsm_root/.env.mcp" <<'EOF'
FREEITSM_API_KEY=
FREEITSM_READ_ONLY=true
EOF
fi
chmod 0600 "$freeitsm_root/.env" "$freeitsm_root/.env.mcp"

(cd "$freeitsm_root" && docker compose up -d)

for attempt in $(seq 1 24); do
  if curl --silent --output /dev/null --write-out '%{http_code}' \
    http://127.0.0.1:8080/ | grep -Eq '^(2|3)[0-9][0-9]$'; then
    break
  fi
  if [[ "$attempt" == 24 ]]; then
    echo "FreeITSM did not answer on its loopback-only admin port." >&2
    exit 77
  fi
  sleep 5
done

curl --fail --silent --show-error --location --retry 12 --retry-delay 5 \
  --retry-all-errors --output /dev/null "https://${support_domain}/"

echo "SUPPORT DEPLOYED: ChatterMate at https://${support_domain}; FreeITSM listens only on 127.0.0.1:8080 and the private Docker network."
echo "FreeITSM admin access requires an SSH port-forward. The MCP bridge stays disabled until a company-scoped API key is created."
docker compose -f "$root/chattermate/docker-compose.yml" ps --format '{{.Name}} | {{.Status}}'
(cd "$freeitsm_root" && docker compose ps --format '{{.Name}} | {{.Status}}')
