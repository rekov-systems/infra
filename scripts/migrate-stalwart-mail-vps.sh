#!/usr/bin/env bash
set -Eeuo pipefail

source_ip="${1:?Contabo source IP required}"
target_ip="${2:?OCI destination IP required}"
password_file="${STALWART_ADMIN_PASSWORD_FILE:?Admin password file required}"
[[ -s "$password_file" ]] || { echo 'Mail admin password file is empty.' >&2; exit 2; }
[[ "$source_ip" =~ ^[0-9.]+$ && "$target_ip" =~ ^[0-9.]+$ ]] || {
  echo 'Expected IPv4 addresses from the VPS inventory.' >&2
  exit 2
}
command -v docker >/dev/null
command -v curl >/dev/null
command -v jq >/dev/null
command -v python3 >/dev/null

work_dir="$(mktemp -d /var/tmp/rekov-mail-migration.XXXXXX)"
chmod 0700 "$work_dir"
cp -p /etc/hosts "$work_dir/hosts.original"
cleanup() {
  cp -p "$work_dir/hosts.original" /etc/hosts 2>/dev/null || true
  rm -f "$password_file"
  rm -rf "$work_dir"
}
trap cleanup EXIT

password="$(cat "$password_file")"
export VANDELAY_PASSWORD="$password"
admin_user='ops@rekov.co'

# Verify source and destination mail endpoints before copying any mailbox data.
for endpoint in "$source_ip" "$target_ip"; do
  curl --fail --silent --show-error --resolve "mail.rekov.co:443:$endpoint" \
    https://mail.rekov.co/healthz/live >/dev/null
done

# JMAP's administrator API verifies the account inventory at both ends. Refuse
# to migrate partially if a mailbox is missing from the destination.
python3 - "$password" > "$work_dir/curl.conf" <<'PY'
import json, sys
password = sys.argv[1]
value = json.dumps(f"ops@rekov.co:{password}", ensure_ascii=True)
print(f"user = {value}")
PY
chmod 0600 "$work_dir/curl.conf"

jmap_call() {
  local ip="$1" payload="$2"
  curl --fail --silent --show-error --resolve "mail.rekov.co:443:$ip" \
    --config "$work_dir/curl.conf" -H 'Content-Type: application/json' \
    --data "$payload" https://mail.rekov.co/jmap/
}

account_inventory() {
  local ip="$1" domains domain_id query ids get accounts
  domains="$(jmap_call "$ip" '{"using":["urn:ietf:params:jmap:core","urn:stalwart:jmap"],"methodCalls":[["x:Domain/query",{"filter":{"name":"rekov.co"}},"d"]]}')"
  domain_id="$(jq -er '.methodResponses[] | select(.[0] == "x:Domain/query") | .[1].ids[0]' <<<"$domains")"
  query="$(jq -cn --arg id "$domain_id" '{using:["urn:ietf:params:jmap:core","urn:stalwart:jmap"],methodCalls:[["x:Account/query",{filter:{domainId:$id}},"a"]]}')"
  ids="$(jmap_call "$ip" "$query" | jq -ce '[.methodResponses[] | select(.[0] == "x:Account/query") | .[1].ids[]]')"
  [[ "$(jq 'length' <<<"$ids")" -gt 0 ]] || { echo 'No mail accounts found for rekov.co.' >&2; return 1; }
  get="$(jq -cn --argjson ids "$ids" '{using:["urn:ietf:params:jmap:core","urn:stalwart:jmap"],methodCalls:[["x:Account/get",{ids:$ids},"g"]]}')"
  accounts="$(jmap_call "$ip" "$get" | jq -er '.methodResponses[] | select(.[0] == "x:Account/get") | .[1].list[] | .name' | sort -u)"
  [[ -n "$accounts" ]] || { echo 'The mail account list was empty.' >&2; return 1; }
  printf '%s\n' "$accounts"
}

account_inventory "$source_ip" > "$work_dir/source-accounts"
account_inventory "$target_ip" > "$work_dir/target-accounts"
if ! diff -u "$work_dir/source-accounts" "$work_dir/target-accounts" >/dev/null; then
  echo 'Source and OCI mail account lists differ; stopping before any mailbox is changed.' >&2
  echo "Contabo account count: $(wc -l < "$work_dir/source-accounts")" >&2
  echo "OCI account count: $(wc -l < "$work_dir/target-accounts")" >&2
  exit 3
fi
printf 'Matched mail accounts: %s\n' "$(wc -l < "$work_dir/source-accounts" | tr -d ' ')"

store_kb="$(docker exec rekov-stalwart du -sk /var/lib/stalwart | awk '{print $1}')"
free_kb="$(df -Pk "$work_dir" | awk 'NR == 2 {print $4}')"
required_kb=$((store_kb + 524288))
if (( free_kb < required_kb )); then
  echo 'Not enough free space on Contabo for a temporary mailbox archive; no mail was copied.' >&2
  exit 4
fi

release='v2.0.2'
archive_name='vandelay-x86_64-unknown-linux-gnu.tar.gz'
curl --fail --silent --show-error --location \
  "https://github.com/stalwartlabs/vandelay/releases/download/$release/$archive_name" \
  --output "$work_dir/$archive_name"
curl --fail --silent --show-error --location \
  "https://github.com/stalwartlabs/vandelay/releases/download/$release/$archive_name.sha256" \
  --output "$work_dir/$archive_name.sha256"
(cd "$work_dir" && sha256sum -c "$archive_name.sha256")
tar -xzf "$work_dir/$archive_name" -C "$work_dir"
vandelay="$work_dir/vandelay-x86_64-unknown-linux-gnu/vandelay"
"$vandelay" --version | grep -Fx "vandelay 2.0.2" >/dev/null

set_mail_route() {
  local ip="$1"
  python3 - "$ip" <<'PY'
from pathlib import Path
import sys
path = Path('/etc/hosts')
host = 'mail.rekov.co'
ip = sys.argv[1]
lines = [line for line in path.read_text().splitlines() if host not in line.split('#', 1)[0].split()]
lines.append(f'{ip} {host} # temporary Rekov mail migration route')
path.write_text('\n'.join(lines) + '\n')
PY
}

for name in $(cat "$work_dir/source-accounts"); do
  if [[ "$name" == *@* ]]; then account="$name"; else account="$name@rekov.co"; fi
  archive="$work_dir/${account//@/_}.sqlite"
  echo "Copying mailbox data for one account from Contabo to OCI."

  # Import from Contabo into a temporary local archive (source remains read-only).
  set_mail_route "$source_ip"
  "$vandelay" import jmap --url https://mail.rekov.co --auth-basic "$admin_user" \
    --account-name "$account" \
    --objects mailbox,email,identity,sievescript,addressbook,contactcard,calendar,calendarevent,participantidentity \
    --threads 1 "$archive"
  "$vandelay" inspect "$archive"

  # Export is additive and repeatable; it does not prune destination data.
  set_mail_route "$target_ip"
  "$vandelay" export --url https://mail.rekov.co --auth-basic "$admin_user" \
    --account-name "$account" --threads 1 "$archive"

  # Catch mail or mailbox changes made while the initial copy was running.
  set_mail_route "$source_ip"
  "$vandelay" import jmap --url https://mail.rekov.co --auth-basic "$admin_user" \
    --account-name "$account" \
    --objects mailbox,email,identity,sievescript,addressbook,contactcard,calendar,calendarevent,participantidentity \
    --threads 1 "$archive"
  set_mail_route "$target_ip"
  "$vandelay" export --url https://mail.rekov.co --auth-basic "$admin_user" \
    --account-name "$account" --update-keywords --threads 1 "$archive"
  "$vandelay" export --url https://mail.rekov.co --auth-basic "$admin_user" \
    --account-name "$account" --dry-run --threads 1 "$archive" \
    > "$work_dir/final-verification.log"
  echo 'Mailbox copy completed; final archive recheck ran against OCI.'
done
