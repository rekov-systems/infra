#!/usr/bin/env bash
set -Eeuo pipefail

: "${CONTABO_API_USER:?Missing Contabo API user}"
: "${CONTABO_API_PASSWORD:?Missing Contabo API password}"
: "${CONTABO_CLIENT_ID:?Missing Contabo API client ID}"
: "${CONTABO_CLIENT_SECRET:?Missing Contabo API client secret}"
: "${CONTABO_PUBLIC_IP:?Missing Contabo public IPv4}"
: "${CONTABO_INSTANCE_ID:?Missing Contabo instance ID}"
: "${GITHUB_STEP_SUMMARY:?Missing GitHub Actions summary path}"

api=https://api.contabo.com
request_id="$(cat /proc/sys/kernel/random/uuid)"
token="$(curl -fsS https://auth.contabo.com/auth/realms/contabo/protocol/openid-connect/token \
  --data-urlencode "client_id=$CONTABO_CLIENT_ID" \
  --data-urlencode "client_secret=$CONTABO_CLIENT_SECRET" \
  --data-urlencode "username=$CONTABO_API_USER" \
  --data-urlencode "password=$CONTABO_API_PASSWORD" \
  --data-urlencode 'grant_type=password' | jq -er '.access_token')"

ptr_status="$(curl -sS -o "$RUNNER_TEMP/contabo-ptr.json" -w '%{http_code}' \
  -H "Authorization: Bearer $token" -H "x-request-id: $request_id" \
  "$api/v1/dns/ptrs/$CONTABO_PUBLIC_IP")"
if [[ "$ptr_status" == 200 ]]; then
  curl -fsS -X PUT "$api/v1/dns/ptrs/$CONTABO_PUBLIC_IP" \
    -H "Authorization: Bearer $token" -H "x-request-id: $(cat /proc/sys/kernel/random/uuid)" \
    -H 'Content-Type: application/json' --data '{"ptr":"mail.rekov.co"}' >/dev/null
  echo 'Set Contabo IPv4 reverse DNS to mail.rekov.co.' >> "$GITHUB_STEP_SUMMARY"
else
  echo "Contabo PTR lookup returned HTTP $ptr_status; IPv4 PTR was not changed." >> "$GITHUB_STEP_SUMMARY"
fi

# If a Contabo network firewall is already attached, retain its existing rules
# and append only the ports required for mail and SSH.
if ! firewalls="$(curl -fsS -G "$api/v1/firewalls" \
  -H "Authorization: Bearer $token" -H "x-request-id: $(cat /proc/sys/kernel/random/uuid)" \
  --data-urlencode "instanceIds=$CONTABO_INSTANCE_ID" --data-urlencode 'page=1' --data-urlencode 'size=100')"; then
  echo 'Contabo network firewall API is unavailable; UFW on the VPS will allow the mail ports.' >> "$GITHUB_STEP_SUMMARY"
  echo 'Contabo network firewall API unavailable; relying on the VPS firewall rules.'
  exit 0
fi
firewall_id="$(jq -r --arg id "$CONTABO_INSTANCE_ID" '.data[]? | select(any(.instances[]?; (.instanceId | tostring) == $id)) | .firewallId' <<<"$firewalls" | head -n1)"
if [[ -n "$firewall_id" && "$firewall_id" != null ]]; then
  details="$(curl -fsS "$api/v1/firewalls/$firewall_id" \
    -H "Authorization: Bearer $token" -H "x-request-id: $(cat /proc/sys/kernel/random/uuid)")"
  rules="$(jq -c '.data[0].rules.inbound // []' <<<"$details")"
  for port in 22 25 443 465 993 995 4190; do
    if ! jq -e --arg port "$port" 'any(.[]?; (.destPorts | tostring | contains($port)))' <<<"$rules" >/dev/null; then
      rules="$(jq -c --arg port "$port" '. + [{protocol:"tcp",destPorts:("[\""+$port+"\"]"),srcCidr:{ipv4:["AnyIPv4"],ipv6:["AnyIPv6"]},action:"accept",status:"active",displayName:("Rekov mail TCP "+$port)}]' <<<"$rules")"
    fi
  done
  payload="$(jq -cn --argjson inbound "$rules" '{rules:{inbound:$inbound}}')"
  curl -fsS -X PUT "$api/v1/firewalls/$firewall_id" \
    -H "Authorization: Bearer $token" -H "x-request-id: $(cat /proc/sys/kernel/random/uuid)" \
    -H 'Content-Type: application/json' --data "$payload" >/dev/null
  echo 'Added required mail/SSH ports to the attached Contabo network firewall, preserving its current rules.' >> "$GITHUB_STEP_SUMMARY"
  echo 'Updated the attached Contabo network firewall with SSH and mail ports, preserving existing rules.'
else
  echo 'No Contabo network firewall is attached; UFW on the VPS will allow the mail ports.' >> "$GITHUB_STEP_SUMMARY"
  echo 'No Contabo network firewall is attached; inbound access depends on the VPS firewall.'
fi
