#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="rekov-control"
readonly support_domain="support.rekov.co"
readonly itsm_domain="itsm.rekov.co"
readonly chattermate_version="2.2.1"
readonly freeitsm_version="5.14.0"
readonly root="/opt/rekov"

if [[ "$(hostname)" != "$expected_host" ]]; then
  echo "Refusing support deployment on unexpected host." >&2
  exit 70
fi
if [[ -n "$(docker ps -aq)" && ! -f "$root/chattermate/docker-compose.yml" ]]; then
  echo "Refusing first deployment: the audited OCI Docker host is not empty." >&2
  docker ps -a --format '{{.Names}} | {{.Status}}' >&2
  exit 71
fi
if [[ ! -f "$root/chattermate/docker-compose.yml" ]] && \
  ss -lntH | awk '{print $4}' | grep -Eq ':(80|443)$'; then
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
  if ! command -v expect >/dev/null; then
    DEBIAN_FRONTEND=noninteractive apt-get update -qq
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq expect
  fi
  expect <<EOF
set timeout 300
spawn npx --yes chattermate-deploy@${chattermate_version} init chattermate --path ${root}
expect -re {Serve this install from a public domain}
send "y\r"
expect -re {App domain \(where the dashboard runs}
send "${support_domain}\r"
expect -re {How should HTTPS be handled}
send "\r"
expect -re {Email for Let's Encrypt}
send "contact@rekov.co\r"
expect -re {Help Center base domain}
send "\r"
expect -re {Do you want to set up Firebase}
send "\r"
expect -re {Google Fonts API key}
send "\r"
expect -re {Use auto-generated secure secrets}
send "\r"
expect eof
EOF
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
install -d -m 0755 "$root/chattermate/caddy-cloudflare"
install -m 0644 /tmp/rekov-support-deploy/caddy-cloudflare.Dockerfile \
  "$root/chattermate/caddy-cloudflare/Dockerfile"
install -m 0600 /tmp/rekov-support-deploy/caddy.env \
  "$root/chattermate/.env.cloudflare"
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

# Give FreeITSM its own HTTPS host and login. Its container remains private on
# ChatterMate's Docker network; the loopback port is retained for SSH tunnels.
caddyfile="$root/chattermate/Caddyfile"
python3 - "$caddyfile" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
content = path.read_text()
marker = "# Rekov FreeITSM at itsm.rekov.co"
if marker not in content:
    anchor = "http://localhost {"
    if content.count(anchor) != 1:
        raise SystemExit("Could not identify the generated ChatterMate Caddy routes safely.")
    route = "\n".join([
        marker,
        "itsm.rekov.co {",
        "\tencode gzip",
        "\ttls {",
        "\t\tissuer acme",
        "\t}",
        "\treverse_proxy freeitsm-app:80",
        "}",
        "",
        anchor,
    ])
    path.write_text(content.replace(anchor, route, 1))

# ChatterMate's generated catch-all enables on-demand TLS for verified Help
# Center custom domains. FreeITSM is a separate, explicitly configured host and
# uses the ACME issuer directly instead of that verification endpoint.
content = path.read_text()
on_demand_gate = "\n".join([
    "\t# On-demand TLS gate: Caddy asks the backend whether a hostname is a Help",
    "\t# Center host we actually serve before issuing a certificate for it.",
    "\ton_demand_tls {",
    "\t\task http://backend:8000/health/help-center-domain",
    "\t}",
])
if content.count(on_demand_gate) > 1:
    raise SystemExit("Found multiple generated Caddy on-demand TLS gates; refusing to edit them.")
content = content.replace(on_demand_gate, "", 1)
host_marker = "itsm.rekov.co {"
if content.count(host_marker) != 1:
    raise SystemExit("Could not identify the FreeITSM Caddy site safely.")
host_block_start = content.index(host_marker)
host_block_end = content.index("}", host_block_start)
host_block = content[host_block_start:host_block_end]
if "dns cloudflare" not in host_block:
    content = content.replace(
        "\t\tissuer acme",
        "\t\tdns cloudflare {env.CLOUDFLARE_API_TOKEN}",
        1,
    )
    path.write_text(content)

compose_path = path.parent / "docker-compose.yml"
compose = compose_path.read_text()
stock_caddy = "  caddy:\n    image: caddy:2-alpine\n"
custom_caddy = "  caddy:\n    build:\n      context: ./caddy-cloudflare\n    image: rekov/caddy-cloudflare:2\n    env_file:\n      - .env.cloudflare\n"
if "image: rekov/caddy-cloudflare:2" not in compose:
    if compose.count(stock_caddy) != 1:
        raise SystemExit("Could not safely configure the ChatterMate Caddy service.")
    compose = compose.replace(stock_caddy, custom_caddy, 1)
    compose_path.write_text(compose)
catch_all_start = content.find("https:// {")
if catch_all_start >= 0:
    block_start = content.rfind("\n", 0, catch_all_start) + 1
    previous_end = max(0, block_start - 1)
    previous_start = content.rfind("\n", 0, previous_end) + 1
    if content[previous_start:previous_end].strip() == "# Certificates are issued on demand, but only for hostnames the backend approves.":
        block_start = previous_start
    depth = 0
    block_end = None
    for index in range(catch_all_start, len(content)):
        if content[index] == "{":
            depth += 1
        elif content[index] == "}":
            depth -= 1
            if depth == 0:
                block_end = index + 1
                break
    if block_end is None:
        raise SystemExit("Could not safely remove the generated Caddy TLS catch-all.")
    if block_end < len(content) and content[block_end] == "\n":
        block_end += 1
    content = content[:block_start] + content[block_end:]
path.write_text(content)
PY

chattermate_compose="$root/chattermate/docker-compose.yml"
docker compose -p chattermate -f "$chattermate_compose" build caddy
docker compose -p chattermate -f "$chattermate_compose" run --rm --no-deps \
  --entrypoint caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose -p chattermate -f "$chattermate_compose" up -d --force-recreate caddy
caddy_container="$(docker compose -p chattermate -f "$chattermate_compose" ps -q caddy)"
test -n "$caddy_container"
test "$(docker inspect --format '{{.Config.Image}}' "$caddy_container")" = "rekov/caddy-cloudflare:2"
docker exec "$caddy_container" caddy list-modules | grep -Fxq 'dns.providers.cloudflare'
docker exec "$caddy_container" sh -c 'test -n "$CLOUDFLARE_API_TOKEN"'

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
curl --fail --silent --show-error --location --retry 12 --retry-delay 5 \
  --retry-all-errors --output /dev/null "https://${itsm_domain}/"

echo "SUPPORT DEPLOYED: ChatterMate at https://${support_domain}/; FreeITSM at https://${itsm_domain}/."
echo "FreeITSM is available through Caddy and the private Docker network. The MCP bridge stays disabled until a company-scoped API key is created."
docker compose -f "$root/chattermate/docker-compose.yml" ps --format '{{.Name}} | {{.Status}}'
(cd "$freeitsm_root" && docker compose ps --format '{{.Name}} | {{.Status}}')
