#!/usr/bin/env bash
set -Eeuo pipefail

# Run on OCI as root. The mailbox stores are fetched directly from Contabo over
# SSH; mail contents never pass through a GitHub Actions runner.
source_ip="${1:?Contabo source IP required}"
source_user="${2:-root}"
source_key="${CONTABO_MIGRATION_KEY_FILE:?Contabo SSH key required}"
password_file="${STALWART_ADMIN_PASSWORD_FILE:?Stalwart admin password file required}"
cloudflare_token_file="${CLOUDFLARE_TOKEN_FILE:?Cloudflare token file required}"
snapshot_file="${OCI_SNAPSHOT_ARCHIVE_FILE:?Encrypted pre-migration OCI snapshot required}"
recovery_passphrase_file="${RECOVERY_PASSPHRASE_FILE:?Recovery passphrase file required}"
[[ -s "$source_key" && -s "$password_file" && -s "$cloudflare_token_file" && -s "$snapshot_file" && -s "$recovery_passphrase_file" ]]
[[ "$source_ip" =~ ^[0-9.]+$ && "$source_user" =~ ^[a-zA-Z0-9._-]+$ ]]
[[ "$(hostname)" == "rekov-control" ]] || { echo 'Not the OCI mail host; stopping.' >&2; exit 70; }
command -v docker >/dev/null
command -v ssh >/dev/null
command -v curl >/dev/null
command -v jq >/dev/null
command -v python3 >/dev/null

work="$(mktemp -d /var/tmp/rekov-mail-migration.XXXXXX)"
chmod 0700 "$work"
cp -p /etc/hosts "$work/hosts.original"
source_target="$source_user@$source_ip"
ssh_options=(-i "$source_key" -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o IdentitiesOnly=yes -o ConnectTimeout=12)
target_data='rekov-stalwart-oci_stalwart-data'
target_etc='rekov-stalwart-oci_stalwart-etc'
admin_password="$(cat "$password_file")"
export VANDELAY_PASSWORD="$admin_password"
export STALWART_ADMIN_PASSWORD="$admin_password"
export CLOUDFLARE_API_TOKEN="$(cat "$cloudflare_token_file")"
source_stopped=0
target_stopped=0
recovery_running=0
migration_success=0

cleanup() {
  docker rm -f rekov-stalwart-recovery >/dev/null 2>&1 || true
  docker volume rm rekov-mail-recovery-data rekov-mail-recovery-etc >/dev/null 2>&1 || true
  docker network rm rekov-mail-recovery-net >/dev/null 2>&1 || true
  if [[ -f /opt/rekov/stalwart-oci/migration.override.yml ]]; then
    rm -f /opt/rekov/stalwart-oci/migration.override.yml
    docker compose --project-name rekov-stalwart-oci -f /opt/rekov/stalwart-oci/docker-compose.yml up -d >/dev/null 2>&1 || true
  fi
  if (( source_stopped )); then ssh "${ssh_options[@]}" "$source_target" 'sudo docker start rekov-stalwart >/dev/null' >/dev/null 2>&1 || true; fi
  if (( target_stopped )); then
    if [[ -s "$work/oci-before-data.tar.gz" && -s "$work/oci-before-etc.tar.gz" ]]; then
      for spec in "data:$target_data" "etc:$target_etc"; do
        name="${spec%%:*}"; volume="${spec#*:}"
        docker run --rm -i -v "$volume:/dst" alpine:3.20 sh -ec \
          'find /dst -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +; tar -xzpf - -C /dst' \
          < "$work/oci-before-$name.tar.gz" >/dev/null 2>&1 || true
      done
    fi
    docker start rekov-stalwart-oci >/dev/null 2>&1 || true
  fi
  cp -p "$work/hosts.original" /etc/hosts 2>/dev/null || true
  rm -f "$source_key" "$password_file" "$cloudflare_token_file" "$recovery_passphrase_file"
  if (( migration_success )); then rm -f "$snapshot_file"; fi
  rm -rf "$work"
}
trap cleanup EXIT

set_mail_route() {
  local ip="$1"
  python3 - "$ip" <<'PY'
from pathlib import Path
import sys
p=Path('/etc/hosts')
lines=[line for line in p.read_text().splitlines() if 'mail.rekov.co' not in line.split('#',1)[0].split()]
lines.append(f'{sys.argv[1]} mail.rekov.co # temporary Rekov mail migration route')
p.write_text('\n'.join(lines)+'\n')
PY
}

jmap_call() {
  local payload="$1"
  curl --fail --silent --show-error --config "$work/curl.conf" \
    -H 'Content-Type: application/json' --data "$payload" https://mail.rekov.co/jmap/
}

account_inventory() {
  local domains domain_id query ids get
  domains="$(jmap_call '{"using":["urn:ietf:params:jmap:core","urn:stalwart:jmap"],"methodCalls":[["x:Domain/query",{"filter":{"name":"rekov.co"}},"d"]]}')"
  domain_id="$(jq -er '.methodResponses[] | select(.[0] == "x:Domain/query") | .[1].ids[0]' <<<"$domains")"
  query="$(jq -cn --arg id "$domain_id" '{using:["urn:ietf:params:jmap:core","urn:stalwart:jmap"],methodCalls:[["x:Account/query",{filter:{domainId:$id}},"a"]]}')"
  ids="$(jmap_call "$query" | jq -ce '[.methodResponses[] | select(.[0] == "x:Account/query") | .[1].ids[]]')"
  (( $(jq 'length' <<<"$ids") > 0 )) || { echo 'No mail accounts found for rekov.co.' >&2; return 1; }
  get="$(jq -cn --argjson ids "$ids" '{using:["urn:ietf:params:jmap:core","urn:stalwart:jmap"],methodCalls:[["x:Account/get",{ids:$ids},"g"]]}')"
  jmap_call "$get" | jq -er '.methodResponses[] | select(.[0] == "x:Account/get") | .[1].list[] | .name' | sort -u
}

python3 - "$admin_password" > "$work/curl.conf" <<'PY'
import json,sys
print('user = '+json.dumps('ops@rekov.co:'+sys.argv[1]))
PY
chmod 0600 "$work/curl.conf"

# Verify both stores, then preserve the OCI ops mailbox before replacing the
# destination's Stalwart volumes with Contabo's complete account store.
set_mail_route 127.0.0.1
curl --fail --silent --show-error --max-time 10 https://mail.rekov.co/healthz/live >/dev/null
account_inventory > "$work/oci-accounts"
set_mail_route "$source_ip"
ssh "${ssh_options[@]}" "$source_target" 'sudo docker inspect rekov-stalwart >/dev/null && sudo docker image inspect alpine:3.20 >/dev/null 2>&1 || sudo docker pull alpine:3.20 >/dev/null'
curl --fail --silent --show-error --max-time 10 --resolve "mail.rekov.co:443:$source_ip" https://mail.rekov.co/healthz/live >/dev/null
account_inventory > "$work/source-accounts"
printf 'Contabo mail accounts: %s; current OCI accounts: %s.\n' \
  "$(wc -l < "$work/source-accounts" | tr -d ' ')" "$(wc -l < "$work/oci-accounts" | tr -d ' ')"
if diff -u "$work/source-accounts" "$work/oci-accounts" >/dev/null; then
  already_copied=1
  echo 'All Contabo accounts are already present on OCI; skipping the volume replacement.'
else
  already_copied=0
fi

release='v2.0.2'
case "$(uname -m)" in
  x86_64) vandelay_target='x86_64-unknown-linux-gnu' ;;
  aarch64|arm64) vandelay_target='aarch64-unknown-linux-gnu' ;;
  *) echo "Unsupported OCI architecture for Vandelay: $(uname -m)" >&2; exit 5 ;;
esac
archive_name="vandelay-$vandelay_target.tar.gz"
curl --fail --silent --show-error --location \
  "https://github.com/stalwartlabs/vandelay/releases/download/$release/$archive_name" -o "$work/$archive_name"
curl --fail --silent --show-error --location \
  "https://github.com/stalwartlabs/vandelay/releases/download/$release/$archive_name.sha256" -o "$work/$archive_name.sha256"
(cd "$work" && sha256sum -c "$archive_name.sha256")
tar -xzf "$work/$archive_name" -C "$work"
vandelay="$work/vandelay-$vandelay_target/vandelay"
"$vandelay" --version | grep -Fx 'vandelay 2.0.2' >/dev/null

set_mail_route 127.0.0.1
if grep -Fxq 'ops' "$work/oci-accounts" || grep -Fxq 'ops@rekov.co' "$work/oci-accounts"; then
  echo 'Archiving the existing OCI ops mailbox for additive restoration.'
  "$vandelay" import jmap --url https://mail.rekov.co --auth-basic ops@rekov.co \
    --account-name ops@rekov.co \
    --objects mailbox,email,identity,sievescript,addressbook,contactcard,calendar,calendarevent,participantidentity \
    --threads 1 "$work/oci-ops.sqlite"
else
  echo 'OCI does not contain an ops mailbox; source copy will supply it.'
fi

# Stop source briefly for a consistent filesystem snapshot. Restart immediately
# after archives arrive; any late SMTP deliveries are caught up below via JMAP.
if (( ! already_copied )); then
  ssh "${ssh_options[@]}" "$source_target" 'sudo docker stop --time 60 rekov-stalwart >/dev/null'
  source_stopped=1
  for spec in 'data:/var/lib/stalwart' 'etc:/etc/stalwart'; do
    name="${spec%%:*}"; path="${spec#*:}"
    echo "Copying Contabo Stalwart $name store directly to OCI."
    ssh "${ssh_options[@]}" "$source_target" \
      "sudo docker run --rm --volumes-from rekov-stalwart:ro alpine:3.20 tar -C '$path' -czpf - ." \
      > "$work/source-$name.tar.gz"
    [[ -s "$work/source-$name.tar.gz" ]]
    gzip -t "$work/source-$name.tar.gz"
  done
  ssh "${ssh_options[@]}" "$source_target" 'sudo docker start rekov-stalwart >/dev/null'
  source_stopped=0

  # Keep a local OCI rollback snapshot as an extra safeguard (the encrypted
  # R2 snapshot is also available). No other OCI container is stopped.
  for spec in "data:$target_data" "etc:$target_etc"; do
    name="${spec%%:*}"; volume="${spec#*:}"
    docker run --rm -v "$volume:/src:ro" alpine:3.20 tar -C /src -czpf - . > "$work/oci-before-$name.tar.gz"
    [[ -s "$work/oci-before-$name.tar.gz" ]] && gzip -t "$work/oci-before-$name.tar.gz"
  done
  docker stop --time 60 rekov-stalwart-oci >/dev/null
  target_stopped=1
  for spec in "data:$target_data:$work/source-data.tar.gz" "etc:$target_etc:$work/source-etc.tar.gz"; do
    IFS=: read -r name volume archive <<<"$spec"
    docker run --rm -i -v "$volume:/dst" alpine:3.20 sh -ec \
      'find /dst -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +; tar -xzpf - -C /dst' < "$archive"
  done
  docker start rekov-stalwart-oci >/dev/null
  target_stopped=0
fi

for attempt in $(seq 1 60); do
  if curl --fail --silent --show-error --max-time 3 https://mail.rekov.co/healthz/live >/dev/null 2>&1; then break; fi
  [[ "$attempt" != 60 ]] || { echo 'OCI Stalwart did not recover from the volume restore.' >&2; exit 10; }
  sleep 3
done

# Restore destination-specific Cloudflare DNS/TLS settings after importing the
# source config, and verify account inventories now match before mailbox sync.
STALWART_LOCAL_URL=https://127.0.0.1:8443 \
STALWART_BOOTSTRAP_URL=http://127.0.0.1:8181 \
STALWART_CHALLENGE_TYPE=Dns01 \
STALWART_DNS_ZONE_FILE=/opt/rekov/stalwart-oci/dns-zone-file.txt \
python3 - "$admin_password" /opt/rekov/stalwart-oci/migration.override.yml <<'PY'
import json,sys
value=('recoveryadmin:'+sys.argv[1]).replace('$','$$')
with open(sys.argv[2],'w',encoding='utf-8') as f:
    f.write('services:\n  stalwart:\n    environment:\n      STALWART_RECOVERY_ADMIN: '+json.dumps(value)+'\n')
PY
chmod 0600 /opt/rekov/stalwart-oci/migration.override.yml
docker compose --project-name rekov-stalwart-oci \
  -f /opt/rekov/stalwart-oci/docker-compose.yml \
  -f /opt/rekov/stalwart-oci/migration.override.yml up -d
STALWART_LOCAL_URL=https://127.0.0.1:8443 \
STALWART_BOOTSTRAP_URL=http://127.0.0.1:8181 \
STALWART_CHALLENGE_TYPE=Dns01 \
STALWART_DNS_ZONE_FILE=/opt/rekov/stalwart-oci/dns-zone-file.txt \
python3 /opt/rekov/stalwart-oci/configure-stalwart.py provision
rm -f /opt/rekov/stalwart-oci/migration.override.yml
docker compose --project-name rekov-stalwart-oci -f /opt/rekov/stalwart-oci/docker-compose.yml up -d
for attempt in $(seq 1 60); do
  if curl --fail --silent --show-error --max-time 3 https://mail.rekov.co/healthz/live >/dev/null 2>&1; then break; fi
  [[ "$attempt" != 60 ]] || { echo 'OCI Stalwart did not become ready after removing the temporary recovery credential.' >&2; exit 13; }
  sleep 3
done
set_mail_route 127.0.0.1
account_inventory > "$work/restored-accounts"
diff -u "$work/source-accounts" "$work/restored-accounts" >/dev/null || {
  echo 'Restored OCI accounts do not match Contabo; keeping the Contabo source intact.' >&2
  exit 11
}

# Merge the mail that already existed on OCI into the restored ops mailbox.
if [[ -s "$work/oci-ops.sqlite" ]]; then
  "$vandelay" export --url https://mail.rekov.co --auth-basic ops@rekov.co \
    --account-name ops@rekov.co --threads 1 "$work/oci-ops.sqlite"
fi

# Recover and merge the pre-migration OCI mailbox from its encrypted R2 snapshot.
# The old Stalwart runs on an isolated Docker network and cannot modify DNS.
recovery_root="$work/recovered-oci"
install -d -m 0700 "$recovery_root"
openssl enc -d -aes-256-cbc -pbkdf2 -salt -pass "file:$recovery_passphrase_file" \
  -in "$snapshot_file" | tar -xzf - -C "$recovery_root" \
  var/lib/docker/volumes/rekov-stalwart-oci_stalwart-data/_data \
  var/lib/docker/volumes/rekov-stalwart-oci_stalwart-etc/_data
docker volume rm rekov-mail-recovery-data rekov-mail-recovery-etc >/dev/null 2>&1 || true
docker volume create rekov-mail-recovery-data >/dev/null
docker volume create rekov-mail-recovery-etc >/dev/null
docker run --rm -v rekov-mail-recovery-data:/dst \
  -v "$recovery_root/var/lib/docker/volumes/rekov-stalwart-oci_stalwart-data/_data:/src:ro" \
  alpine:3.20 sh -ec 'cp -a /src/. /dst/'
docker run --rm -v rekov-mail-recovery-etc:/dst \
  -v "$recovery_root/var/lib/docker/volumes/rekov-stalwart-oci_stalwart-etc/_data:/src:ro" \
  alpine:3.20 sh -ec 'cp -a /src/. /dst/'
docker network create --internal rekov-mail-recovery-net >/dev/null 2>&1 || true
docker run -d --name rekov-stalwart-recovery \
  --network rekov-mail-recovery-net \
  -p 127.0.0.1:18443:443 \
  -p 127.0.0.1:18181:8080 \
  -v rekov-mail-recovery-etc:/etc/stalwart \
  -v rekov-mail-recovery-data:/var/lib/stalwart \
  stalwartlabs/stalwart:v1.2.4 >/dev/null
recovery_running=1
for attempt in $(seq 1 60); do
  if curl --insecure --fail --silent --max-time 3 -H 'Host: mail.rekov.co' \
      https://127.0.0.1:18443/healthz/live >/dev/null 2>&1 || \
     curl --fail --silent --max-time 3 http://127.0.0.1:18181/healthz/live >/dev/null 2>&1; then break; fi
  if [[ "$attempt" == 60 ]]; then
    echo 'Could not start isolated Stalwart from the encrypted OCI snapshot; recovery container log follows.' >&2
    docker inspect --format 'Recovery container state={{.State.Status}} exit={{.State.ExitCode}} error={{.State.Error}} ports={{json .NetworkSettings.Ports}}' rekov-stalwart-recovery >&2 || true
    docker logs --tail 100 rekov-stalwart-recovery >&2 || true
    exit 12
  fi
  sleep 3
done
set_mail_route 127.0.0.1
"$vandelay" import jmap --url https://mail.rekov.co:18443 --auth-basic ops@rekov.co \
  --account-name ops@rekov.co \
  --objects mailbox,email,identity,sievescript,addressbook,contactcard,calendar,calendarevent,participantidentity \
  --threads 1 "$work/oci-ops-before-migration.sqlite"
docker rm -f rekov-stalwart-recovery >/dev/null
recovery_running=0
docker volume rm rekov-mail-recovery-data rekov-mail-recovery-etc >/dev/null
docker network rm rekov-mail-recovery-net >/dev/null 2>&1 || true
"$vandelay" export --url https://mail.rekov.co --auth-basic ops@rekov.co \
  --account-name ops@rekov.co --threads 1 "$work/oci-ops-before-migration.sqlite"

# Catch up all source changes since the stopped snapshot. Vandelay imports are
# additive/idempotent; the source remains online and unchanged.
set_mail_route "$source_ip"
for account in $(cat "$work/source-accounts"); do
  [[ "$account" == *@* ]] || account="$account@rekov.co"
  archive="$work/${account//@/_}.sqlite"
  "$vandelay" import jmap --url https://mail.rekov.co --auth-basic ops@rekov.co \
    --account-name "$account" \
    --objects mailbox,email,identity,sievescript,addressbook,contactcard,calendar,calendarevent,participantidentity \
    --threads 1 "$archive"
  set_mail_route 127.0.0.1
  "$vandelay" export --url https://mail.rekov.co --auth-basic ops@rekov.co \
    --account-name "$account" --update-keywords --threads 1 "$archive"
  set_mail_route "$source_ip"
  echo 'Contabo mailbox catch-up completed for one account.'
done

set_mail_route 127.0.0.1
final_accounts="$(account_inventory | wc -l | tr -d ' ')"
expected_accounts="$(wc -l < "$work/source-accounts" | tr -d ' ')"
[[ "$final_accounts" == "$expected_accounts" ]]
curl --fail --silent --show-error --max-time 10 https://mail.rekov.co/healthz/live >/dev/null
echo "Mail migration completed: $final_accounts accounts are present on OCI; Contabo remains online as rollback source."
migration_success=1
