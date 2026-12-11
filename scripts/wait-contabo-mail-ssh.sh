#!/usr/bin/env bash
set -Eeuo pipefail
: "${CONTABO_PUBLIC_IP:?Missing mail VPS IPv4}"
: "${CONTABO_INSTANCE_ID:?Missing Contabo instance ID}"
: "${CONTABO_API_USER:?Missing Contabo API user}"
: "${CONTABO_API_PASSWORD:?Missing Contabo API password}"
: "${CONTABO_CLIENT_ID:?Missing Contabo client ID}"
: "${CONTABO_CLIENT_SECRET:?Missing Contabo client secret}"

request_id() { cat /proc/sys/kernel/random/uuid; }
port_open() { timeout 3 bash -c 'exec 3<>/dev/tcp/$1/22' _ "$CONTABO_PUBLIC_IP" 2>/dev/null; }
wait_for_ssh() {
  local attempt
  for attempt in $(seq 1 "$1"); do
    if port_open; then
      echo "Mail VPS accepts SSH on port 22 ($CONTABO_PUBLIC_IP)."
      return 0
    fi
    sleep 10
  done
  return 1
}

if wait_for_ssh 12; then exit 0; fi
echo 'Mail VPS is marked running by Contabo but has not opened SSH; requesting one provider restart.'

token="$(curl -fsS 'https://auth.contabo.com/auth/realms/contabo/protocol/openid-connect/token' \
  --data-urlencode "client_id=$CONTABO_CLIENT_ID" \
  --data-urlencode "client_secret=$CONTABO_CLIENT_SECRET" \
  --data-urlencode "username=$CONTABO_API_USER" \
  --data-urlencode "password=$CONTABO_API_PASSWORD" \
  --data-urlencode 'grant_type=password' | jq -er '.access_token')"
status="$(curl -fsS "https://api.contabo.com/v1/compute/instances/$CONTABO_INSTANCE_ID?ipConfig=true" \
  -H "Authorization: Bearer $token" -H "x-request-id: $(request_id)" | jq -er '.data[0].status')"
[[ "$status" == running ]] || { echo "Refusing restart; Contabo reports mail VPS status $status." >&2; exit 1; }
curl -fsS -X POST "https://api.contabo.com/v1/compute/instances/$CONTABO_INSTANCE_ID/actions/restart" \
  -H "Authorization: Bearer $token" -H "x-request-id: $(request_id)" >/dev/null
unset token

if wait_for_ssh 36; then exit 0; fi
echo "Mail VPS still does not accept SSH on port 22 after one restart ($CONTABO_PUBLIC_IP)." >&2
exit 1
