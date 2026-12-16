#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="rekov-control"
readonly root="/opt/rekov/stalwart-oci"
readonly caddy_root="/opt/rekov/chattermate"
readonly compose=(docker compose --project-name rekov-stalwart-oci -f "$root/docker-compose.yml")
readonly lite_version="1.22.1"

[[ "$(hostname)" == "$expected_host" ]] || { echo "Unexpected OCI host; refusing mail deployment." >&2; exit 70; }
[[ -s /tmp/rekov-stalwart-admin-password && -s /tmp/rekov-stalwart-cloudflare-token ]] || {
  echo "Staged Stalwart credentials are missing." >&2; exit 71;
}
[[ -f "$caddy_root/Caddyfile" && -f "$caddy_root/docker-compose.yml" ]] || {
  echo "Shared Caddy configuration is missing; refusing to publish webmail." >&2; exit 72;
}
docker network inspect chattermate_chattermate-network >/dev/null || {
  echo "The shared ChatterMate network is unavailable." >&2; exit 73;
}
memory_available="$(awk '/MemAvailable:/ {print $2 * 1024}' /proc/meminfo)"
disk_available="$(df -PB1 /opt | awk 'NR == 2 {print $4}')"
(( memory_available >= 1536 * 1024 * 1024 )) || { echo "Less than 1.5 GiB RAM is available on OCI." >&2; exit 74; }
(( disk_available >= 1024 * 1024 * 1024 )) || { echo "Less than 1 GiB disk space is available on OCI." >&2; exit 75; }

admin_password="$(cat /tmp/rekov-stalwart-admin-password)"
cloudflare_token="$(cat /tmp/rekov-stalwart-cloudflare-token)"
trap 'rm -f /tmp/rekov-stalwart-admin-password /tmp/rekov-stalwart-cloudflare-token "$root/bootstrap.override.yml"' EXIT
[[ ${#admin_password} -ge 16 && "$admin_password" != *$'\n'* ]] || { echo "Invalid Stalwart admin password." >&2; exit 76; }
[[ ${#cloudflare_token} -ge 20 ]] || { echo "Invalid Cloudflare API token." >&2; exit 77; }

install -d -o root -g root -m 0750 "$root" "$root/apps"
install -o root -g root -m 0644 /tmp/rekov-stalwart-oci-compose.yml "$root/docker-compose.yml"
install -o root -g root -m 0755 /tmp/rekov-configure-stalwart.py "$root/configure-stalwart.py"

if ufw status 2>/dev/null | grep -q '^Status: active'; then
  for port in 25 465 587 993 995 4190; do ufw allow "$port/tcp" >/dev/null; done
fi

lite_zip="$root/apps/bulwark-lite-stalwart.zip"
lite_sha="$root/apps/bulwark-lite-stalwart.zip.sha256"
if [[ ! -s "$lite_zip" || ! -s "$lite_sha" ]]; then
  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "$tmp_dir"; rm -f /tmp/rekov-stalwart-admin-password /tmp/rekov-stalwart-cloudflare-token "$root/bootstrap.override.yml"' EXIT
  base="https://github.com/bulwarkmail/webmail/releases/download/${lite_version}"
  curl -fL "$base/bulwark-lite-stalwart.zip" -o "$tmp_dir/bulwark-lite-stalwart.zip"
  curl -fL "$base/bulwark-lite-stalwart.zip.sha256" -o "$tmp_dir/bulwark-lite-stalwart.zip.sha256"
  (cd "$tmp_dir" && sha256sum -c bulwark-lite-stalwart.zip.sha256)
  install -m 0644 "$tmp_dir/bulwark-lite-stalwart.zip" "$lite_zip"
  install -m 0644 "$tmp_dir/bulwark-lite-stalwart.zip.sha256" "$lite_sha"
  rm -rf "$tmp_dir"
  trap 'rm -f /tmp/rekov-stalwart-admin-password /tmp/rekov-stalwart-cloudflare-token "$root/bootstrap.override.yml"' EXIT
fi
(cd "$root/apps" && sha256sum -c bulwark-lite-stalwart.zip.sha256)

python3 - "$root/bootstrap.override.yml" "$admin_password" <<'PY'
import json, sys
value = ("recoveryadmin:" + sys.argv[2]).replace("$", "$$")
with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write("services:\n  stalwart:\n    environment:\n      STALWART_RECOVERY_ADMIN: " + json.dumps(value) + "\n")
PY
chmod 0600 "$root/bootstrap.override.yml"
compose_bootstrap=(docker compose --project-name rekov-stalwart-oci -f "$root/docker-compose.yml" -f "$root/bootstrap.override.yml")
"${compose_bootstrap[@]}" config --quiet
"${compose_bootstrap[@]}" pull
"${compose_bootstrap[@]}" up -d

if ! "${compose_bootstrap[@]}" exec -T stalwart test -s /etc/stalwart/config.json 2>/dev/null; then
  STALWART_ADMIN_PASSWORD="$admin_password" \
  STALWART_BOOTSTRAP_URL="http://127.0.0.1:8181" \
    python3 "$root/configure-stalwart.py" bootstrap
  "${compose[@]}" restart stalwart
fi

if ! STALWART_ADMIN_PASSWORD="$admin_password" \
  STALWART_LOCAL_URL="https://127.0.0.1:8443" \
  STALWART_BOOTSTRAP_URL="http://127.0.0.1:8181" \
  STALWART_CHALLENGE_TYPE="Dns01" \
  STALWART_DNS_ZONE_FILE="$root/dns-zone-file.txt" \
  CLOUDFLARE_API_TOKEN="$cloudflare_token" \
  BULWARK_LITE_VERSION="$lite_version" \
    python3 "$root/configure-stalwart.py" provision; then
  echo "Stalwart provisioning failed; recent logs follow." >&2
  docker logs --tail 120 rekov-stalwart-oci >&2 || true
  exit 78
fi

# Retain the recovery credential only in Stalwart's own account store.
rm -f "$root/bootstrap.override.yml"
"${compose[@]}" up -d
unset admin_password cloudflare_token

for attempt in $(seq 1 30); do
  if curl -fsS --max-time 3 http://127.0.0.1:8181/healthz/live >/dev/null; then break; fi
  [[ "$attempt" != 30 ]] || { echo "Stalwart health endpoint did not become ready." >&2; exit 79; }
  sleep 3
done

caddyfile="$caddy_root/Caddyfile"
caddy_backup="/var/tmp/caddy-before-stalwart-oci"
cp -p "$caddyfile" "$caddy_backup"
python3 - "$caddyfile" <<'PY'
import re, sys
from pathlib import Path
p = Path(sys.argv[1])
s = p.read_text()
host = "mail.rekov.co"
marker = "# Rekov Stalwart mail.rekov.co"
block = marker + "\n" + host + ''' {
  encode gzip
  tls {
    dns cloudflare {env.CLOUDFLARE_API_TOKEN}
  }
  reverse_proxy https://rekov-stalwart-oci:443 {
    transport http {
      versions 1.1
      tls_server_name mail.rekov.co
    }
  }
}
'''
pattern = re.compile(r"(?ms)^# Rekov Stalwart mail\.rekov\.co\n.*?^\}\s*\n?")
if pattern.search(s):
    s = pattern.sub(block + "\n", s, count=1)
elif re.search(r"(?m)^mail\.rekov\.co\s*\{", s):
    raise SystemExit("An unmanaged Caddy site already uses mail.rekov.co; refusing to overwrite it")
else:
    s += "\n" + block
p.write_text(s)
PY

rollback_caddy() {
  cp -p "$caddy_backup" "$caddyfile"
  caddy_id="$(docker compose --project-name chattermate -f "$caddy_root/docker-compose.yml" ps -q caddy)"
  [[ -n "$caddy_id" ]] && docker exec "$caddy_id" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile || true
}
caddy_id="$(docker compose --project-name chattermate -f "$caddy_root/docker-compose.yml" ps -q caddy)"
[[ -n "$caddy_id" ]] || { rollback_caddy; echo "Shared Caddy container is unavailable." >&2; exit 80; }
if ! docker exec "$caddy_id" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
  rollback_caddy; exit 81
fi
if ! docker exec "$caddy_id" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
  rollback_caddy; exit 82
fi
# A graceful reload leaves existing upstream keep-alive pools alive. Recreate
# only the shared proxy container to clear stale connections after the mail
# backend moved between VPSs. This preserves all mounted Caddy state/config.
docker compose --project-name chattermate -f "$caddy_root/docker-compose.yml" restart caddy
rm -f "$caddy_backup"

echo "Stalwart mail service is healthy on OCI. Webmail will be published at https://mail.rekov.co/ after DNS moves."
docker compose --project-name rekov-stalwart-oci -f "$root/docker-compose.yml" ps --format '{{.Name}} | {{.Status}}'
