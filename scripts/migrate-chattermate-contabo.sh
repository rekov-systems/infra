#!/usr/bin/env bash
set -Eeuo pipefail

: "${OCI_POS_IP:?Missing OCI_POS_IP}"
: "${CONTABO_PUBLIC_IP:?Missing CONTABO_PUBLIC_IP}"
: "${CONTABO_SSH_USER:?Missing CONTABO_SSH_USER}"
: "${OCI_NEXT_SSH_PRIVATE_KEY:?Missing OCI SSH key}"
: "${CONTABO_SSH_PRIVATE_KEY:?Missing Contabo SSH key}"
: "${TF_VAR_cloudflare_api_token:?Missing Cloudflare API token}"
: "${TF_VAR_cloudflare_account_id:?Missing Cloudflare account ID}"
: "${TF_VAR_cloudflare_zone_id:?Missing Cloudflare zone ID}"

readonly work="$(mktemp -d)"
readonly api="https://api.cloudflare.com/client/v4"
readonly domain="support.rekov.co"
readonly project="chattermate"
readonly source_user="ubuntu"
readonly target_user="$CONTABO_SSH_USER"
source_stopped=0
target_started=0
config_changed=0
dns_changed=0
rollback_done=0

report_failure() {
  local status=$?
  printf 'Migration failed at shell line %s (exit %s); rollback will run if needed.\n' \
    "${BASH_LINENO[0]:-unknown}" "$status" >&2
}
trap report_failure ERR

cleanup() {
  rm -rf "$work"
}

remote() {
  local host="$1" key="$2" user="$3"
  shift 3
  ssh -i "$key" -o BatchMode=yes -o StrictHostKeyChecking=accept-new \
    -o IdentitiesOnly=yes "$user@$host" "$@"
}

rollback() {
  local exit_code="$1"
  (( rollback_done == 0 )) || return 0
  rollback_done=1
  echo "ChatterMate cutover stopped before completion; restoring support routing and source service where required." >&2
  if (( dns_changed == 1 )) && [[ -s "$work/original-dns.json" ]]; then
    local record_id
    record_id="$(jq -r '.result[0].id' "$work/original-dns.json")"
    curl --silent --show-error --request PUT \
      --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
      --header 'Content-Type: application/json' \
      --data "$(jq -c '.result[0] | {type,name,content,ttl,proxied} + (if .comment then {comment} else {} end) + (if .tags then {tags} else {} end)' "$work/original-dns.json")" \
      "$api/zones/$TF_VAR_cloudflare_zone_id/dns_records/$record_id" >/dev/null || true
  fi
  if (( config_changed == 1 )) && [[ -s "$work/original-tunnel-config.json" && -n "${TUNNEL_ID:-}" ]]; then
    curl --silent --show-error --request PUT \
      --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
      --header 'Content-Type: application/json' \
      --data "$(jq -c '{config:.result.config}' "$work/original-tunnel-config.json")" \
      "$api/accounts/$TF_VAR_cloudflare_account_id/cfd_tunnel/$TUNNEL_ID/configurations" >/dev/null || true
  fi
  if (( target_started == 1 )); then
    remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
      "sudo docker compose --project-name $project --file /opt/rekov/chattermate/docker-compose.json stop backend frontend knowledge_processor ticket_investigator db redis support_proxy || true" \
      >/dev/null 2>&1 || true
  fi
  if (( source_stopped == 1 )); then
    remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
      "sudo docker compose --project-name $project --file /opt/rekov/chattermate/docker-compose.yml start backend frontend knowledge_processor ticket_investigator db redis || true" \
      >/dev/null || true
  fi
}

on_exit() {
  local exit_code=$?
  trap - EXIT ERR
  if (( exit_code != 0 )); then rollback "$exit_code"; fi
  cleanup
  exit "$exit_code"
}
trap on_exit EXIT

umask 077
printf '%s\n' "$OCI_NEXT_SSH_PRIVATE_KEY" | perl -pe 's/\\\\n/\n/g; s/\r//g' > "$work/oci_key"
printf '%s\n' "$CONTABO_SSH_PRIVATE_KEY" | perl -pe 's/\\\\n/\n/g; s/\r//g' > "$work/contabo_key"
chmod 0600 "$work/oci_key" "$work/contabo_key"
ssh-keygen -y -f "$work/oci_key" >/dev/null
ssh-keygen -y -f "$work/contabo_key" >/dev/null

echo 'Preflight: verify both hosts, source mail proxy identity, target capacity, and free local origin port.'
[[ "$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" 'hostname')" == rekov-control ]]
[[ "$(remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" 'hostname')" == vmi3742078 ]]
remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  "sudo docker inspect --format '{{.State.Health.Status}}' rekov-stalwart-oci | grep -Fx healthy >/dev/null && sudo docker inspect --format '{{.State.Running}}' chattermate-caddy-1 | grep -Fx true >/dev/null"
curl -fsS --output /dev/null --max-time 20 "https://$domain/"
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" 'bash -s' <<'TARGET_PREFLIGHT'
set -Eeuo pipefail
if test -e /opt/rekov/chattermate; then
  test -f /opt/rekov/chattermate/docker-compose.json
  test -f /opt/rekov/chattermate/Caddyfile.support
  ! docker ps --format '{{.Names}}' | grep -Eq '^chattermate-(backend|frontend|db|redis|support_proxy|ticket_investigator|knowledge_processor|crm_sync)-'
fi
available="$(awk '/MemAvailable:/ {print $2 * 1024}' /proc/meminfo)"
disk="$(df -PB1 /opt | awk 'NR == 2 {print $4}')"
(( available > 3 * 1024 * 1024 * 1024 ))
(( disk > 12 * 1024 * 1024 * 1024 ))
! ss -lntH | awk '{print $4}' | grep -Eq '(^|:)18080$'
for stale in chattermate-backend-1 chattermate-frontend-1 chattermate-knowledge_processor-1 chattermate-ticket_investigator-1 chattermate-support_proxy-1; do
  if docker inspect "$stale" >/dev/null 2>&1; then
    if [[ "$(docker inspect --format '{{.State.Running}}' "$stale")" == true ]]; then
      echo "Refusing to replace active target container $stale." >&2
      exit 1
    fi
    docker rm "$stale" >/dev/null
  fi
done
containers="$(docker ps -a --filter name='chattermate-' --format '{{.Names}}')"
while IFS= read -r container; do
  [[ -z "$container" || "$container" == chattermate-db-1 || "$container" == chattermate-redis-1 ]]
done <<<"$containers"
docker stop chattermate-db-1 chattermate-redis-1 >/dev/null 2>&1 || true
! docker ps --filter name='chattermate-' --format '{{.Names}}' | grep -q .
[[ "$(uname -m)" == x86_64 || "$(uname -m)" == amd64 ]]
docker inspect --format '{{.State.Running}}' rekov-workspace-tunnel | grep -Fx true >/dev/null
TARGET_PREFLIGHT

echo 'Read the current support DNS and existing Contabo Tunnel configuration; preserve every unrelated hostname.'
curl -fsS --get --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
  --data-urlencode "name=$domain" --data-urlencode 'per_page=100' \
  "$api/zones/$TF_VAR_cloudflare_zone_id/dns_records" > "$work/original-dns.json"
jq -e '.success == true and (.result|length) == 1' "$work/original-dns.json" >/dev/null
current_dns_type="$(jq -r '.result[0].type' "$work/original-dns.json")"
current_dns_content="$(jq -r '.result[0].content' "$work/original-dns.json")"
current_dns_proxied="$(jq -r '.result[0].proxied' "$work/original-dns.json")"
if [[ "$current_dns_type" != A || "$current_dns_content" != "$OCI_POS_IP" || "$current_dns_proxied" != false ]]; then
  echo 'support.rekov.co is not the expected single OCI A record; refusing to replace it.' >&2
  exit 1
fi

tunnels="$(curl -fsS --get --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
  --data-urlencode 'name=rekov-workspace-contabo' --data-urlencode 'is_deleted=false' \
  "$api/accounts/$TF_VAR_cloudflare_account_id/cfd_tunnel")"
jq -e '.success == true and (.result|length) == 1' <<<"$tunnels" >/dev/null
TUNNEL_ID="$(jq -er '.result[0].id' <<<"$tunnels")"
export TUNNEL_ID
curl -fsS --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
  "$api/accounts/$TF_VAR_cloudflare_account_id/cfd_tunnel/$TUNNEL_ID/configurations" \
  > "$work/original-tunnel-config.json"
jq -e '.success == true and (.result.config.ingress|type) == "array"' "$work/original-tunnel-config.json" >/dev/null
jq -e '[.result.config.ingress[] | select(.service == "http_status:404")] | length == 1' "$work/original-tunnel-config.json" >/dev/null
tunnel_status="$(curl -fsS --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
  "$api/accounts/$TF_VAR_cloudflare_account_id/cfd_tunnel/$TUNNEL_ID")"
jq -e '.success == true and .result.status == "healthy"' <<<"$tunnel_status" >/dev/null

echo 'Inspect the active ChatterMate image identities and create a resolved, private compose definition.'
for container in chattermate-backend-1 chattermate-frontend-1 chattermate-db-1 chattermate-redis-1; do
  remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo docker inspect '$container' >/dev/null"
done
backend_image="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo docker inspect --format '{{.Config.Image}}' chattermate-backend-1")"
frontend_image="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo docker inspect --format '{{.Config.Image}}' chattermate-frontend-1")"
database_image="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo docker inspect --format '{{.Config.Image}}' chattermate-db-1")"
redis_image="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo docker inspect --format '{{.Config.Image}}' chattermate-redis-1")"
printf 'Source images: backend=%s frontend=%s database=%s redis=%s\n' \
  "$backend_image" "$frontend_image" "$database_image" "$redis_image"
[[ -n "$backend_image" && -n "$frontend_image" && -n "$database_image" && -n "$redis_image" ]]
[[ "$backend_image" == rekov/chattermate-backend:1.0.35-stalwart-mta ]]
[[ "$frontend_image" == rekov/chattermate-frontend:1.0.35-stalwart-mta ]]
[[ ( "$database_image" == chattermate-db || "$database_image" == chattermate-db:latest ) && "$redis_image" == redis:7-alpine ]]
remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  "sudo bash -lc 'cd /opt/rekov/chattermate && docker compose --project-name chattermate --file docker-compose.yml config --format json'" \
  > "$work/source-compose.json"
printf 'Resolved ChatterMate compose services: %s\n' "$(jq -r '.services | keys | join(", ")' "$work/source-compose.json")"
jq -e '.services.backend and .services.frontend and .services.db and .services.redis' "$work/source-compose.json" >/dev/null
BACKEND_IMAGE="$backend_image" FRONTEND_IMAGE="$frontend_image" DATABASE_IMAGE="$database_image" REDIS_IMAGE="$redis_image" \
python3 - "$work/source-compose.json" "$work/target-compose.json" <<'PY'
import json, os, sys
source = json.load(open(sys.argv[1], encoding="utf-8"))
services = source["services"]
services.pop("crm_sync", None)
for required in ("backend", "frontend", "db", "redis"):
    if required not in services:
        raise SystemExit(f"Missing expected service: {required}")
services.pop("caddy", None)
images = {
    "backend": os.environ["BACKEND_IMAGE"],
    "frontend": os.environ["FRONTEND_IMAGE"],
    "db": os.environ["DATABASE_IMAGE"],
    "redis": os.environ["REDIS_IMAGE"],
    "knowledge_processor": os.environ["BACKEND_IMAGE"],
    "ticket_investigator": os.environ["BACKEND_IMAGE"],
}
for name, service in services.items():
    if name in images:
        service["image"] = images[name]
    service.pop("build", None)
    service.pop("ports", None)
    environment = service.get("environment")
    if isinstance(environment, dict):
        for key in list(environment):
            if any(marker in key.upper() for marker in (
                "ITFLOW", "JCFLOW", "CRM_SYNC", "REKOV_OPS", "CREEM"
            )):
                environment.pop(key, None)
    if "depends_on" in service:
        if isinstance(service["depends_on"], dict):
            for retired in ("caddy", "crm_sync"):
                service["depends_on"].pop(retired, None)
        else:
            service["depends_on"] = [item for item in service["depends_on"]
                                      if item not in ("caddy", "crm_sync")]
        if not service["depends_on"]:
            service.pop("depends_on")
    kept_mounts = []
    for mount in service.get("volumes", []):
        if mount.get("type") == "bind":
            path = mount.get("source", "")
            allowed = ("/opt/rekov/chattermate/",)
            if not path.startswith(allowed):
                raise SystemExit(f"Refusing unreviewed bind mount: {path}")
        kept_mounts.append(mount)
    if "volumes" in service:
        service["volumes"] = kept_mounts
for name in ("backend", "ticket_investigator"):
    service = services.get(name)
    if service is None:
        continue
    environment = service.setdefault("environment", {})
    if isinstance(environment, dict):
        environment["PYTHONPATH"] = "/opt/rekov/mcp-compat"
    volumes = service.setdefault("volumes", [])
    if not any(isinstance(mount, dict) and
               mount.get("source") == "/opt/rekov/chattermate/mcp-compat" for mount in volumes):
        volumes.append({
            "type": "bind",
            "source": "/opt/rekov/chattermate/mcp-compat",
            "target": "/opt/rekov/mcp-compat",
            "read_only": True,
        })
def network_names(service):
    configured = service.get("networks", {})
    if isinstance(configured, dict):
        return set(configured)
    if isinstance(configured, list):
        return set(configured)
    return {"default"}

shared_app_networks = (network_names(services["frontend"])
                       & network_names(services["backend"]))
if not shared_app_networks:
    raise SystemExit("Frontend and backend do not share a Docker network; refusing to generate proxy config")
services["support_proxy"] = {
    "image": "caddy:2-alpine",
    "restart": "unless-stopped",
    "depends_on": ["backend", "frontend"],
    "networks": {network: {} for network in sorted(shared_app_networks)},
    "ports": [{"target": 80, "published": "18080", "host_ip": "127.0.0.1", "protocol": "tcp"}],
    "volumes": [{"type": "bind", "source": "/opt/rekov/chattermate/Caddyfile.support", "target": "/etc/caddy/Caddyfile", "read_only": True}],
}
proxy_networks = network_names(services["support_proxy"])
if not proxy_networks.intersection(network_names(services["frontend"])):
    raise SystemExit("Generated support proxy cannot reach the frontend network")
if not proxy_networks.intersection(network_names(services["backend"])):
    raise SystemExit("Generated support proxy cannot reach the backend network")
source["name"] = "chattermate"
with open(sys.argv[2], "w", encoding="utf-8") as f:
    json.dump(source, f, separators=(",", ":"))
    f.write("\n")
PY
chmod 0600 "$work/source-compose.json" "$work/target-compose.json"

echo 'Prepare Contabo project files and transfer only ChatterMate images/configuration.'
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo install -d -o root -g root -m 0700 /opt/rekov/chattermate /opt/rekov/chattermate/config /opt/rekov/chattermate/mcp-compat'
scp -q -i "$work/contabo_key" -o BatchMode=yes -o StrictHostKeyChecking=accept-new \
  -o IdentitiesOnly=yes "$work/target-compose.json" \
  "$target_user@$CONTABO_PUBLIC_IP:/tmp/chattermate-compose.json"
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo install -o root -g root -m 0600 /tmp/chattermate-compose.json /opt/rekov/chattermate/docker-compose.json && sudo rm -f /tmp/chattermate-compose.json'
cat > "$work/Caddyfile.support" <<'CADDY'
http://support.rekov.co {
  encode gzip
  @backend path /api/* /socket.io/* /help/* /assets/widget.js /assets/widget.css
  reverse_proxy @backend backend:8000
  reverse_proxy frontend:80
}
CADDY
scp -q -i "$work/contabo_key" -o BatchMode=yes -o StrictHostKeyChecking=accept-new \
  -o IdentitiesOnly=yes "$work/Caddyfile.support" "$target_user@$CONTABO_PUBLIC_IP:/tmp/Caddyfile.support"
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo install -o root -g root -m 0644 /tmp/Caddyfile.support /opt/rekov/chattermate/Caddyfile.support && sudo rm -f /tmp/Caddyfile.support'

if [[ -n "${CHATTERMATE_IMAGE_ARCHIVE:-}" ]]; then
  gzip -t "$CHATTERMATE_IMAGE_ARCHIVE"
  echo 'Transfer the verified native x86_64 ChatterMate images to Contabo.'
  cat "$CHATTERMATE_IMAGE_ARCHIVE" \
    | remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" 'sudo sh -c "gzip -dc | docker image load"'
else
  echo 'Reuse the exact image set already loaded on Contabo by the previous verified build.'
fi
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'bash -s' <<'TARGET_IMAGE_CHECK'
set -Eeuo pipefail
for image in rekov/chattermate-backend:1.0.35-stalwart-mta rekov/chattermate-frontend:1.0.35-stalwart-mta chattermate-db:latest redis:7-alpine; do
  test "$(sudo docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = linux/amd64
done
revision=0b0153463d6a3206a7fb88fd7c21ab6d33bd2fe9
for image in rekov/chattermate-backend:1.0.35-stalwart-mta rekov/chattermate-frontend:1.0.35-stalwart-mta; do
  test "$(sudo docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$revision"
done
TARGET_IMAGE_CHECK
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo docker image inspect caddy:2-alpine >/dev/null 2>&1 || sudo docker pull caddy:2-alpine >/dev/null'
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo docker compose --project-name chattermate --file /opt/rekov/chattermate/docker-compose.json config --quiet && sudo docker run --rm -v /opt/rekov/chattermate/Caddyfile.support:/etc/caddy/Caddyfile:ro caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null'

echo 'Transfer ChatterMate bind-mounted configuration files while the source remains online.'
mapfile -t bind_sources < <(jq -r '[.services[]?.volumes[]? | select(.type=="bind" and .source != "/opt/rekov/chattermate/Caddyfile.support") | .source] | unique[]' "$work/target-compose.json")
for path in "${bind_sources[@]}"; do
  [[ "$path" =~ ^/opt/rekov/[A-Za-z0-9_./-]+$ ]]
  [[ "$path" == /opt/rekov/chattermate/* ]]
  remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo test -e '$path'"
  remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo tar -C / -czf - '${path#/}'" \
    | remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" 'sudo tar -C / -xzf -'
done

echo 'Check destination volume names and pre-create ChatterMate data volumes.'
mounts="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  "sudo docker inspect chattermate-backend-1 chattermate-db-1 chattermate-redis-1 --format '{{range .Mounts}}{{if eq .Type \"volume\"}}{{.Name}} {{.Destination}}{{println}}{{end}}{{end}}'")"
backend_volume="$(awk '$2=="/app/uploads" {print $1}' <<<"$mounts")"
redis_volume="$(awk '$2=="/data" {print $1}' <<<"$mounts")"
database_volume="$(awk '$2=="/var/lib/postgresql/data" {print $1}' <<<"$mounts")"
[[ "$backend_volume" == chattermate_backend_data && "$redis_volume" == chattermate_redis_data && "$database_volume" == chattermate_postgres_data ]]
for volume in "$backend_volume" "$redis_volume" "$database_volume"; do
  remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" "sudo docker volume create '$volume' >/dev/null"
done

echo 'Stop ChatterMate writers, Redis, and the retired ITFlow connector on OCI; mail and shared Caddy stay untouched.'
source_stopped=1
remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  'sudo docker compose --project-name chattermate --file /opt/rekov/chattermate/docker-compose.yml stop backend frontend knowledge_processor ticket_investigator redis && sudo docker stop chattermate-crm_sync-1 >/dev/null'

echo 'Stream ChatterMate uploads and Redis state to their target volumes.'
for pair in "$backend_volume:$backend_volume" "$redis_volume:$redis_volume"; do
  source_volume="${pair%%:*}"
  target_volume="${pair##*:}"
  source_path="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo docker volume inspect --format '{{.Mountpoint}}' '$source_volume'")"
  target_path="$(remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" "sudo docker volume inspect --format '{{.Mountpoint}}' '$target_volume'")"
  [[ "$source_path" == /var/lib/docker/volumes/*/_data && "$target_path" == /var/lib/docker/volumes/*/_data ]]
  remote "$OCI_POS_IP" "$work/oci_key" "$source_user" "sudo tar -C '$source_path' -czf - ." \
    | remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" "sudo tar -C '$target_path' -xzf -"
done

echo 'Start the isolated target database and Redis, then stream the live ChatterMate database directly into the target.'
target_started=1
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo docker compose --project-name chattermate --file /opt/rekov/chattermate/docker-compose.json up -d --force-recreate db redis'
for attempt in $(seq 1 36); do
  if remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
    'sudo docker exec chattermate-db-1 pg_isready' >/dev/null 2>&1; then
    break
  fi
  if [[ "$attempt" == 36 ]]; then echo 'Target database did not become ready.' >&2; exit 1; fi
  sleep 5
done
database_name="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  "sudo docker exec chattermate-db-1 sh -lc 'printf %s \"\${POSTGRES_DB:-\${POSTGRES_USER:-postgres}}\"'")"
database_user="$(remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  "sudo docker exec chattermate-db-1 sh -lc 'printf %s \"\${POSTGRES_USER:-postgres}\"'")"
[[ "$database_name" =~ ^[A-Za-z0-9_]+$ && "$database_user" =~ ^[A-Za-z0-9_]+$ ]]
echo 'Recreate only the unpublished target database empty before restoring the authoritative OCI dump.'
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  "sudo docker exec chattermate-db-1 dropdb --if-exists --force -U '$database_user' '$database_name' && sudo docker exec chattermate-db-1 createdb -U '$database_user' --owner='$database_user' '$database_name'"
remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  "sudo docker exec chattermate-db-1 pg_dump -Fc -U '$database_user' '$database_name'" \
  | remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
    "sudo docker exec -i chattermate-db-1 pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error -U '$database_user' -d '$database_name'"

echo 'Start ChatterMate on Contabo and verify its private origin before changing public routing.'
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo docker compose --project-name chattermate --file /opt/rekov/chattermate/docker-compose.json up -d --force-recreate'
for attempt in $(seq 1 36); do
  code="$(remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
    "curl --silent --output /dev/null --write-out '%{http_code}' --max-time 10 -H 'Host: $domain' http://127.0.0.1:18080/" 2>/dev/null || true)"
  if [[ "$code" =~ ^(2|3)[0-9][0-9]$ ]]; then break; fi
  if [[ "$attempt" == 36 ]]; then echo "Contabo ChatterMate origin returned HTTP $code." >&2; exit 1; fi
  sleep 5
done

echo 'Add the support hostname to the existing Contabo Tunnel without changing workspace or any other hostname.'
current_config="$(curl -fsS --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
  "$api/accounts/$TF_VAR_cloudflare_account_id/cfd_tunnel/$TUNNEL_ID/configurations")"
jq -e '.success == true' <<<"$current_config" >/dev/null
updated_config="$(jq -c '
  .result.config as $config |
  ($config.ingress // []) as $rules |
  ($rules | map(select(.hostname == "workspace.rekov.co"))) as $workspace |
  if ($workspace|length) != 1 or $workspace[0].service != "http://127.0.0.1:11000" then error("Unexpected workspace tunnel route") else . end |
  ($rules | map(select(.hostname != "support.rekov.co" and .service != "http_status:404"))) as $kept |
  ($rules | map(select(.service == "http_status:404"))) as $fallback |
  {config:($config + {ingress:($kept + [{hostname:"support.rekov.co",service:"http://127.0.0.1:18080",originRequest:{httpHostHeader:"support.rekov.co"}}] + $fallback)})}
' <<<"$current_config")"
curl -fsS --request PUT --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
  --header 'Content-Type: application/json' --data "$updated_config" \
  --output "$work/updated-tunnel-config.json" \
  "$api/accounts/$TF_VAR_cloudflare_account_id/cfd_tunnel/$TUNNEL_ID/configurations" \
  || { config_changed=1; false; }
config_changed=1
jq -e '.success == true' "$work/updated-tunnel-config.json" >/dev/null
config_changed=1

target="$TUNNEL_ID.cfargotunnel.com"
record_id="$(jq -er '.result[0].id' "$work/original-dns.json")"
updated_dns="$(jq -n --arg target "$target" '{type:"CNAME",name:"support.rekov.co",content:$target,ttl:1,proxied:true}')"
curl -fsS --request PUT --header "Authorization: Bearer $TF_VAR_cloudflare_api_token" \
  --header 'Content-Type: application/json' --data "$updated_dns" \
  "$api/zones/$TF_VAR_cloudflare_zone_id/dns_records/$record_id" > "$work/updated-dns.json" \
  || { dns_changed=1; false; }
dns_changed=1
jq -e --arg target "$target" '.success == true and .result.type == "CNAME" and .result.content == $target and .result.proxied == true' "$work/updated-dns.json" >/dev/null

echo 'Verify the public support URL through Cloudflare. The OCI mail service and its shared Caddy remain running.'
cloudflare_edge_ip="$(getent ahostsv4 workspace.rekov.co | awk 'NR == 1 {print $1}')"
[[ "$cloudflare_edge_ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]
echo "Use the current Cloudflare edge $cloudflare_edge_ip to avoid the runner's cached pre-cutover support DNS answer."
for attempt in $(seq 1 24); do
  code="$(curl --silent --output /dev/null --write-out '%{http_code}' --resolve "$domain:443:$cloudflare_edge_ip" --location --max-time 15 "https://$domain/" || true)"
  if [[ "$code" =~ ^2[0-9][0-9]$ ]]; then break; fi
  if [[ "$attempt" == 24 ]]; then
    echo "Public ChatterMate URL returned HTTP $code." >&2
    echo 'Public response headers and first-hop status:' >&2
    curl --silent --show-error --output /dev/null --dump-header - --resolve "$domain:443:$cloudflare_edge_ip" --max-time 15 "https://$domain/" \
      | sed -n -E '/^HTTP\//Ip; /^location:/Ip; /^server:/Ip; /^cf-ray:/Ip' >&2 || true
    echo 'Private Contabo origin headers:' >&2
    remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
      "curl --silent --show-error --output /dev/null --dump-header - --max-time 10 -H 'Host: $domain' http://127.0.0.1:18080/" \
      | sed -n -E '/^HTTP\//Ip; /^location:/Ip; /^server:/Ip' >&2 || true
    echo 'Contabo support proxy recent errors:' >&2
    remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
      'sudo docker logs --tail 40 chattermate-support_proxy-1 2>&1 | tail -20' >&2 || true
    exit 1
  fi
  sleep 5
done

echo 'ChatterMate is serving from Contabo; leave only the OCI mail service and shared proxy active there.'
remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  'sudo docker compose --project-name chattermate --file /opt/rekov/chattermate/docker-compose.yml stop backend frontend knowledge_processor ticket_investigator db redis && sudo docker rm chattermate-crm_sync-1 >/dev/null'
remote "$OCI_POS_IP" "$work/oci_key" "$source_user" \
  'sudo docker ps --filter name=chattermate --format "{{.Names}} {{.Status}}"'
remote "$CONTABO_PUBLIC_IP" "$work/contabo_key" "$target_user" \
  'sudo docker compose --project-name chattermate --file /opt/rekov/chattermate/docker-compose.json ps'
echo "Verified https://$domain/ on Contabo. No ITFlow data was accessed or copied."
trap - ERR
cleanup
