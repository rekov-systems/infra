#!/usr/bin/env bash
set -Eeuo pipefail

readonly expected_host="vmi3742078"
readonly container="nextcloud-aio-nextcloud"

if [[ "$(hostname)" != "$expected_host" ]]; then
  echo "Refusing to change Nextcloud credentials on unexpected Contabo host: $(hostname)" >&2
  exit 70
fi

: "${NEXTCLOUD_ADMIN_PASSWORD_FILE:?Workflow must stage NEXTCLOUD_ADMIN_PASSWORD_FILE}"
[[ -s "$NEXTCLOUD_ADMIN_PASSWORD_FILE" ]] || {
  echo "Nextcloud admin password file is empty." >&2
  exit 72
}
trap 'rm -f "$NEXTCLOUD_ADMIN_PASSWORD_FILE"' EXIT

password="$(cat "$NEXTCLOUD_ADMIN_PASSWORD_FILE")"
if [[ ${#password} -lt 24 || "$password" == *$'\n'* || "$password" == *$'\r'* ]]; then
  echo "NEXTCLOUD_ADMIN_PASSWORD must be at least 24 characters and single-line." >&2
  exit 72
fi
unset password

if ! docker inspect "$container" >/dev/null 2>&1 || \
   [[ "$(docker inspect --format '{{.State.Running}}' "$container")" != true ]]; then
  echo "The Nextcloud AIO app container is not running; no containers were changed." >&2
  exit 73
fi

docker exec --user www-data -i "$container" sh -c \
  'OC_PASS="$(cat)"; export OC_PASS; exec php occ user:resetpassword --password-from-env admin' \
  < "$NEXTCLOUD_ADMIN_PASSWORD_FILE"

echo "Nextcloud admin password updated. No other container was restarted or changed."
