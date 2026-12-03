#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="rekov-control"
readonly support_domain="support.rekov.co"
readonly chattermate_version="2.2.1"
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

# Keep the existing Caddy Cloudflare DNS provider for the ChatterMate domain.
# Remove a legacy FreeITSM route if this is a redeployment after ITFlow cutover.
install -d -m 0755 "$root/chattermate/caddy-cloudflare"
install -m 0644 /tmp/rekov-support-deploy/caddy-cloudflare.Dockerfile \
  "$root/chattermate/caddy-cloudflare/Dockerfile"
install -m 0600 /tmp/rekov-support-deploy/caddy.env \
  "$root/chattermate/.env.cloudflare"
caddyfile="$root/chattermate/Caddyfile"
python3 - "$caddyfile" <<'PYREMOVE'
from pathlib import Path
import sys
path = Path(sys.argv[1])
content = path.read_text()
marker = "# Rekov FreeITSM at itsm.rekov.co"
if marker in content:
    start = content.index(marker)
    opening = content.index("{", start)
    depth = 0
    end = None
    for i in range(opening, len(content)):
        if content[i] == "{": depth += 1
        elif content[i] == "}":
            depth -= 1
            if depth == 0:
                end = i + 1
                break
    if end is None:
        raise SystemExit("Malformed legacy FreeITSM route; refusing unsafe Caddy edit")
    while end < len(content) and content[end] == "\n": end += 1
    content = content[:start] + content[end:]
path.write_text(content)
compose_path = path.parent / "docker-compose.yml"
compose = compose_path.read_text()
stock = "  caddy:\n    image: caddy:2-alpine\n"
custom = "  caddy:\n    build:\n      context: ./caddy-cloudflare\n    image: rekov/caddy-cloudflare:2\n    env_file:\n      - .env.cloudflare\n"
if "image: rekov/caddy-cloudflare:2" not in compose:
    if compose.count(stock) != 1:
        raise SystemExit("Could not safely configure ChatterMate Caddy service")
    compose_path.write_text(compose.replace(stock, custom, 1))
PYREMOVE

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
    echo "ChatterMate did not answer on its local health port." >&2
    exit 77
  fi
  sleep 5
done

curl --fail --silent --show-error --location --retry 12 --retry-delay 5 \
  --retry-all-errors --output /dev/null "https://${support_domain}/"
echo "SUPPORT DEPLOYED: ChatterMate at https://${support_domain}/."
docker compose -f "$root/chattermate/docker-compose.yml" ps --format '{{.Name}} | {{.Status}}'
