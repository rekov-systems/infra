#!/usr/bin/env bash
set -Eeuo pipefail
: "${CONTABO_API_USER:?Missing Contabo API user}"
: "${CONTABO_API_PASSWORD:?Missing Contabo API password}"
: "${CONTABO_CLIENT_ID:?Missing Contabo API client ID}"
: "${CONTABO_CLIENT_SECRET:?Missing Contabo API client secret}"
: "${CONTABO_PRODUCT_ID:?Missing Contabo product ID}"
: "${CONTABO_REGION:?Missing Contabo region}"
: "${GITHUB_ENV:?Missing GITHUB_ENV}"

request_id() { cat /proc/sys/kernel/random/uuid; }
auth='https://auth.contabo.com/auth/realms/contabo/protocol/openid-connect/token'
api='https://api.contabo.com'
token="$(curl -fsS "$auth" \
  --data-urlencode "client_id=$CONTABO_CLIENT_ID" \
  --data-urlencode "client_secret=$CONTABO_CLIENT_SECRET" \
  --data-urlencode "username=$CONTABO_API_USER" \
  --data-urlencode "password=$CONTABO_API_PASSWORD" \
  --data-urlencode 'grant_type=password' | jq -er '.access_token')"
instances="$(curl -fsS -G "$api/v1/compute/instances" \
  -H "Authorization: Bearer $token" -H "x-request-id: $(request_id)" \
  --data-urlencode 'page=1' --data-urlencode 'size=100' \
  --data-urlencode 'ipConfig=true' \
  --data-urlencode "productIds=$CONTABO_PRODUCT_ID" \
  --data-urlencode "region=$CONTABO_REGION")"
filter='.data[] | select((.productId | tostring) == $product and (.region | tostring) == $region and .ipConfig.v4.ip != null)'
count="$(jq --arg product "$CONTABO_PRODUCT_ID" --arg region "$CONTABO_REGION" \
  "[$filter] | length" <<<"$instances")"
if [[ "$count" != 1 ]]; then
  echo "Expected one Contabo VPS for product $CONTABO_PRODUCT_ID in $CONTABO_REGION; found $count." >&2
  exit 1
fi
instance="$(jq -c --arg product "$CONTABO_PRODUCT_ID" --arg region "$CONTABO_REGION" \
  "$filter" <<<"$instances")"
status="$(jq -r '.status' <<<"$instance")"
if [[ "$status" == stopped && "${CONTABO_START_IF_STOPPED:-false}" == true ]]; then
  instance_id="$(jq -er '.instanceId' <<<"$instance")"
  suspended="$(jq -r '.suspended // false' <<<"$instance")"
  [[ "$suspended" != true ]] || { echo 'Contabo has suspended the mail VPS; not attempting to start it.' >&2; exit 1; }
  curl -fsS -X POST "$api/v1/compute/instances/$instance_id/actions/start" \
    -H "Authorization: Bearer $token" -H "x-request-id: $(request_id)" >/dev/null
  echo 'The existing mail VPS was stopped; requested power-on through Contabo.'
  for attempt in $(seq 1 36); do
    instance="$(curl -fsS "$api/v1/compute/instances/$instance_id?ipConfig=true" \
      -H "Authorization: Bearer $token" -H "x-request-id: $(request_id)")"
    status="$(jq -r '.data[0].status // "unknown"' <<<"$instance")"
    [[ "$status" == running ]] && break
    [[ "$status" == suspended ]] && {
      echo "Contabo did not start the mail VPS (status: $status)." >&2
      exit 1
    }
    sleep 10
  done
  [[ "$status" == running ]] || { echo "Timed out waiting for Contabo mail VPS to start (status: $status)." >&2; exit 1; }
fi
if [[ "$status" != running ]]; then
  echo "Contabo mail VPS is not running (status: $status); refusing to deploy to it." >&2
  exit 1
fi
{
  printf 'CONTABO_PUBLIC_IP=%s\n' "$(jq -er '.data[0].ipConfig.v4.ip // .ipConfig.v4.ip' <<<"$instance")"
  printf 'CONTABO_SSH_USER=%s\n' "$(jq -er '.data[0].defaultUser // .defaultUser // "root"' <<<"$instance")"
  printf 'CONTABO_INSTANCE_ID=%s\n' "$(jq -er '.data[0].instanceId // .instanceId' <<<"$instance")"
} >>"$GITHUB_ENV"
