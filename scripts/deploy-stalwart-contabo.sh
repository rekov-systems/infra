#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="vmi3742078"
readonly root="/opt/rekov/stalwart"
readonly lite_version="1.22.1"

if [[ "$(hostname)" != "$expected_host" ]]; then
  echo "Refusing mail deployment on unexpected Contabo host: $(hostname)" >&2
  exit 70
fi

: "${STALWART_ADMIN_PASSWORD_FILE:?Workflow must stage the admin password file}"
[[ -s "$STALWART_ADMIN_PASSWORD_FILE" ]] || { echo "Admin password file is empty" >&2; exit 72; }
[ -n "${CLOUDFLARE_API_TOKEN_FILE:-}" ] || { echo "Workflow must stage the Cloudflare DNS token file" >&2; exit 72; }
[[ -s "$CLOUDFLARE_API_TOKEN_FILE" ]] || { echo "Cloudflare DNS token file is empty" >&2; exit 72; }
trap 'rm -f "$root/bootstrap.override.yml" "$STALWART_ADMIN_PASSWORD_FILE" "$CLOUDFLARE_API_TOKEN_FILE"' EXIT
admin_password="$(cat "$STALWART_ADMIN_PASSWORD_FILE")"
cloudflare_token="$(cat "$CLOUDFLARE_API_TOKEN_FILE")"
if [[ ${#admin_password} -lt 16 || "$admin_password" == *$'\n'* ]]; then
  echo "STALWART_ADMIN_PASSWORD must be at least 16 characters and single-line." >&2
  exit 72
fi

if ! command -v docker >/dev/null 2>&1; then
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ca-certificates curl
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi
if ! command -v python3 >/dev/null 2>&1; then
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3
fi
if ! command -v ufw >/dev/null 2>&1; then
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ufw
fi
for port in 22 25 443 465 993 995 4190; do
  ufw allow "$port/tcp" >/dev/null
done
if ! ufw status | grep -q '^Status: active'; then
  ufw --force enable >/dev/null
fi

install -d -m 0750 "$root" "$root/apps"
if [[ ! -f "$root/docker-compose.yml" || ! -f "$root/configure-stalwart.py" ]]; then
  echo "Missing Stalwart IaC files in $root; sync the infra repository first." >&2
  exit 71
fi

# This credential is exposed only during unattended bootstrap/API provisioning.
# The override and secret file are removed immediately after setup completes.
python3 - "$root/bootstrap.override.yml" "$admin_password" <<'PY'
import json, sys
path, password = sys.argv[1:]
value = "recoveryadmin:" + password
# Compose interpolates dollar signs even inside YAML quotes.
value = value.replace("$", "$$")
with open(path, "w", encoding="utf-8") as f:
    f.write("services:\n  stalwart:\n    environment:\n      STALWART_RECOVERY_ADMIN: " + json.dumps(value) + "\n")
PY
chmod 0600 "$root/bootstrap.override.yml"

lite_zip="$root/apps/bulwark-lite-stalwart.zip"
lite_sha="$root/apps/bulwark-lite-stalwart.zip.sha256"
if [[ ! -s "$lite_zip" || ! -s "$lite_sha" ]]; then
  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "$tmp_dir"' EXIT
  base="https://github.com/bulwarkmail/webmail/releases/download/${lite_version}"
  curl -fL "$base/bulwark-lite-stalwart.zip" -o "$tmp_dir/bulwark-lite-stalwart.zip"
  curl -fL "$base/bulwark-lite-stalwart.zip.sha256" -o "$tmp_dir/bulwark-lite-stalwart.zip.sha256"
  (cd "$tmp_dir" && sha256sum -c bulwark-lite-stalwart.zip.sha256)
  install -m 0644 "$tmp_dir/bulwark-lite-stalwart.zip" "$lite_zip"
  install -m 0644 "$tmp_dir/bulwark-lite-stalwart.zip.sha256" "$lite_sha"
fi
(cd "$root/apps" && sha256sum -c bulwark-lite-stalwart.zip.sha256)

compose=(docker compose -f "$root/docker-compose.yml" -f "$root/bootstrap.override.yml")
"${compose[@]}" pull
"${compose[@]}" up -d

if ! "${compose[@]}" exec -T stalwart test -s /etc/stalwart/config.json 2>/dev/null; then
  STALWART_ADMIN_PASSWORD="$admin_password" python3 "$root/configure-stalwart.py" bootstrap
  "${compose[@]}" restart stalwart
fi

if ! STALWART_ADMIN_PASSWORD="$admin_password" CLOUDFLARE_API_TOKEN="$cloudflare_token" BULWARK_LITE_VERSION="$lite_version" python3 "$root/configure-stalwart.py" provision; then
  echo "Stalwart provisioning failed; recent server log follows for diagnosis." >&2
  docker logs --tail 120 rekov-stalwart >&2 || true
  docker exec rekov-stalwart sh -c 'tail -n 120 /var/log/stalwart.log 2>/dev/null || true' >&2 || true
  docker exec rekov-stalwart sh -c 'find /var/log /var/lib/stalwart -maxdepth 3 -type f 2>/dev/null | head -40' >&2 || true
  exit 1
fi

# Remove the recovery credential from the live service and the host immediately.
rm -f "$root/bootstrap.override.yml" "$STALWART_ADMIN_PASSWORD_FILE" "$CLOUDFLARE_API_TOKEN_FILE"
unset admin_password cloudflare_token
docker compose -f "$root/docker-compose.yml" up -d

echo "Stalwart and Bulwark Lite are configured. Webmail: https://mail.rekov.co/"
echo "Admin UI: https://mail.rekov.co/admin/; account settings: https://mail.rekov.co/account/"
echo "Login: ops@rekov.co; password is the STALWART_ADMIN_PASSWORD secret in Infisical."
echo "Stalwart automatically manages Rekov mail DNS through the Cloudflare API."
