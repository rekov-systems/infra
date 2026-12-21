#!/usr/bin/env bash
set -Eeuo pipefail

target="${1:?target required (staging|production)}"
release_id="${2:?release id required}"
case "$target" in staging|production) ;; *) exit 2 ;; esac
root="/opt/rekov/cbm/$target"
release="$root/releases/$release_id"
env_file="$root/.env"
archive="/tmp/cbm-$target/cbm.tar.gz"
image_archive="/tmp/cbm-$target/cbm-image.tar.gz"
incoming_env="/tmp/cbm-$target/cbm.env"
caddyfile="/opt/rekov/chattermate/Caddyfile"
caddy_backup="/var/tmp/caddyfile-before-cbm-$target"
compose_file="compose.$target.yml"
compose_project="rekov-cbm-$target"
container="rekov-cbm-web${target/production/}"
[[ "$target" == staging ]] && container=rekov-cbm-web-staging
[[ "$target" == production ]] && container=rekov-cbm-web
host="cbm.rekov.co"
proxy_target="rekov-cbm-web:3000"
[[ "$target" == staging ]] && host=staging.cbm.rekov.co && proxy_target=rekov-cbm-web-staging:3000

prune_inactive_cbm_images() {
  local tag image_id active_id active
  local active_ids=()
  # Stopped CBM containers retain old image layers. CBM state is external to
  # containers, so remove only stopped containers with these exact service names.
  while read -r container_id container_name; do
    container_name="${container_name#/}"
    [[ -n "$container_id" && "$container_name" =~ ^rekov-cbm-(web|mail-relay)(-staging|-production)?$ ]] || continue
    echo "Removing stopped CBM container $container_name"
    docker rm "$container_id" >/dev/null
  done < <(docker ps -aq --filter status=exited | xargs -r docker inspect --format '{{.Id}} {{.Name}}')
  mapfile -t active_ids < <(docker ps -q | xargs -r docker inspect --format '{{.Image}}' | sort -u)
  while read -r tag image_id; do
    [[ "$tag" == rekov/cbm:rollback-* || "$tag" == "rekov/cbm:$release_id" ]] && continue
    active=false
    for active_id in "${active_ids[@]}"; do
      if [[ "$image_id" == "$active_id" ]]; then active=true; break; fi
    done
    [[ "$active" == true ]] && continue
    echo "Removing unused CBM release image tag $tag"
    docker image rm "$tag"
  done < <(docker image ls --no-trunc --format '{{.Repository}}:{{.Tag}} {{.ID}}' | awk '$1 ~ /^rekov\/cbm:/')

  # Older docker-load releases can lose their repository tag while leaving
  # the full image behind. Identify only CBM's unique runtime fingerprint and
  # delete only images that no container (running or stopped) references.
  local working_dir command healthcheck referenced_id referenced
  local referenced_ids=()
  mapfile -t referenced_ids < <(docker ps -aq | xargs -r docker inspect --format '{{.Image}}' | sort -u)
  while read -r image_id; do
    [[ -n "$image_id" ]] || continue
    working_dir="$(docker image inspect --format '{{.Config.WorkingDir}}' "$image_id")"
    command="$(docker image inspect --format '{{.Config.Cmd}}' "$image_id")"
    healthcheck="$(docker image inspect --format '{{.Config.Healthcheck.Test}}' "$image_id")"
    [[ "$working_dir" == /app && "$command" == '[node apps/web/server.js]' && "$healthcheck" == *'/api/config'* ]] || continue
    referenced=false
    for referenced_id in "${referenced_ids[@]}"; do
      if [[ "$image_id" == "$referenced_id" ]]; then referenced=true; break; fi
    done
    [[ "$referenced" == true ]] && continue
    echo "Removing unreferenced CBM runtime image $image_id"
    docker image rm "$image_id"
  done < <(docker image ls -q --filter dangling=true | sort -u)
}

df -h / || true
docker system df || true
prune_inactive_cbm_images
install -d -o root -g root -m 0750 "$root/releases"
rm -rf "$release"
install -d -o root -g root -m 0750 "$release"
tar -xzf "$archive" -C "$release"
install -o root -g root -m 0600 "$incoming_env" "$env_file.next"
if [[ -f "$env_file" ]]; then cp -p "$env_file" "$root/.env.previous"; fi
mv -f "$env_file.next" "$env_file"
rm -f "$archive" "$incoming_env"

rollback() {
  status=$?
  if [[ $status -ne 0 ]]; then
    echo "CBM $target rollout failed; restoring the prior container and Caddy configuration where available." >&2
    if [[ -f "$root/.env.previous" ]]; then
      cp -p "$root/.env.previous" "$env_file"
      docker compose -p "$compose_project" --env-file "$env_file" -f "$release/$compose_file" up -d --no-build || true
    else
      docker compose -p "$compose_project" --env-file "$env_file" -f "$release/$compose_file" down || true
    fi
    if [[ -f "$caddy_backup" ]]; then
      cp -p "$caddy_backup" "$caddyfile"
      reload_caddy || true
    fi
  fi
  exit "$status"
}

reload_caddy() {
  local caddy_id
  caddy_id="$(docker compose -p chattermate -f /opt/rekov/chattermate/docker-compose.yml ps -q caddy)"
  [[ -n "$caddy_id" ]]
  docker exec "$caddy_id" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
  docker exec "$caddy_id" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
}
trap rollback EXIT

docker network inspect chattermate_chattermate-network >/dev/null
[[ -f "$caddyfile" ]]
[[ -s /opt/rekov/chattermate/backend/.env ]] || {
  echo "ChatterMate backend environment is unavailable; refusing to start the CBM mail relay." >&2
  exit 1
}
CHATTERMATE_BACKEND_IMAGE="$(docker inspect --format '{{.Config.Image}}' chattermate-backend-1)"
[[ "$CHATTERMATE_BACKEND_IMAGE" == *chattermate*backend* ]] || {
  echo "The configured ChatterMate backend image could not be verified; refusing to start the CBM mail relay." >&2
  exit 1
}
# Derive the relay credential from the backend container configuration. Use
# exec when it is running; otherwise read its configured environment through
# Docker inspect so a stopped backend does not block this independent relay.
backend_running="$(docker inspect --format '{{.State.Running}}' chattermate-backend-1)"
if [[ "$backend_running" == true ]]; then
  CBM_EMAIL_RELAY_TOKEN="$(docker exec chattermate-backend-1 python -c 'import hashlib,hmac,os,sys; key=os.environ.get("CONVERSATION_SECRET_KEY", "").encode(); sys.exit("ChatterMate conversation signing key is unavailable") if len(key)<32 else print(hmac.new(key,b"rekov-itflow-mcp-identity-v1",hashlib.sha256).hexdigest())')"
else
  backend_env="$(docker inspect --format '{{json .Config.Env}}' chattermate-backend-1)"
  CBM_EMAIL_RELAY_TOKEN="$(python3 - "$backend_env" <<'PY'
import hashlib, hmac, json, sys
entries = json.loads(sys.argv[1])
key = next((entry.split('=', 1)[1] for entry in entries if entry.startswith('CONVERSATION_SECRET_KEY=')), '').encode()
if len(key) < 32:
    raise SystemExit('ChatterMate conversation signing key is unavailable')
print(hmac.new(key, b'rekov-itflow-mcp-identity-v1', hashlib.sha256).hexdigest())
PY
)"
fi
[[ ${#CBM_EMAIL_RELAY_TOKEN} -eq 64 ]] || {
  echo "The private CBM email relay credential could not be derived from the active ChatterMate backend." >&2
  exit 1
}
export CBM_EMAIL_RELAY_TOKEN
export CHATTERMATE_BACKEND_IMAGE
if docker inspect "$container" >/dev/null 2>&1; then
  old_image="$(docker inspect --format '{{.Image}}' "$container")"
  docker image tag "$old_image" "rekov/cbm:rollback-$target"
  sed -i "s/^CBM_IMAGE_TAG=.*/CBM_IMAGE_TAG=rollback-$target/" "$root/.env.previous" 2>/dev/null || true
fi

cd "$release"
docker compose -p "$compose_project" --env-file "$env_file" -f "$compose_file" config --quiet
if [[ -f "$image_archive" ]]; then
  docker load --input "$image_archive"
  rm -f "$image_archive"
elif [[ "$target" == staging ]]; then
  # Staging streams the image archive over SSH to avoid needing a second copy
  # on the already space-constrained OCI filesystem.
  docker load
fi
docker image inspect "rekov/cbm:$release_id" >/dev/null || {
  echo "The prebuilt CBM image rekov/cbm:$release_id is unavailable; refusing to build on the shared server." >&2
  exit 1
}
docker compose -p "$compose_project" --env-file "$env_file" -f "$compose_file" up -d --no-build --force-recreate
for attempt in $(seq 1 60); do
  health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container" 2>/dev/null || true)"
  [[ "$health" == healthy ]] && break
  if [[ "$attempt" == 60 ]]; then docker logs --tail 100 "$container"; exit 1; fi
  sleep 5
done

relay_container=rekov-cbm-mail-relay-$target
for attempt in $(seq 1 60); do
  relay_health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$relay_container" 2>/dev/null || true)"
  [[ "$relay_health" == healthy ]] && break
  if [[ "$attempt" == 60 ]]; then
    echo "CBM $target mail relay did not become healthy." >&2
    docker logs --tail 100 "$relay_container" >&2 || true
    exit 1
  fi
  sleep 5
done
for endpoint in \
  "http://127.0.0.1:3000/api/config" \
  "${CBM_CLOUD_API_URL:-$(sed -n 's/^CBM_CLOUD_API_URL=//p' "$env_file" | head -n1)}/health" \
  "http://$relay_container:8010/health"; do
  for attempt in $(seq 1 15); do
    if docker exec "$container" node -e 'fetch(process.argv[1]).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' "$endpoint"; then
      break
    fi
    if [[ "$attempt" == 15 ]]; then
      echo "CBM $target service check failed: $endpoint" >&2
      docker logs --tail 80 "$container" >&2 || true
      exit 1
    fi
    sleep 2
  done
done

cp -p "$caddyfile" "$caddy_backup"
python3 - "$caddyfile" "$host" "$proxy_target" <<'PY'
import re, sys
from pathlib import Path
path = Path(sys.argv[1])
host, upstream = sys.argv[2], sys.argv[3]
text = path.read_text()
marker = f"# Rekov CBM {host}"
block = f'''{marker}
{host} {{
  encode gzip
  tls {{
    dns cloudflare {{env.CLOUDFLARE_API_TOKEN}}
  }}
  reverse_proxy {upstream}
}}
'''
pattern = re.compile(rf"(?ms)^# Rekov CBM {re.escape(host)}\n.*?^\}}\s*\n?")
if pattern.search(text):
    text = pattern.sub(block + "\n", text, count=1)
elif re.search(rf"(?m)^{re.escape(host)}\s*\{{", text):
    raise SystemExit(f"An unmanaged Caddy site already uses {host}; refusing to overwrite it")
else:
    anchor = "# Rekov ITFlow"
    if anchor in text:
        text = text.replace(anchor, block + "\n" + anchor, 1)
    else:
        text += "\n" + block
path.write_text(text)
PY
reload_caddy

rm -f "$root/.env.previous" "$caddy_backup"
trap - EXIT
echo "CBM $target is healthy and routed at https://$host"

if [[ "$target" == production ]]; then
  staging_root=/opt/rekov/cbm/staging
  if [[ -f "$staging_root/.env" && -f "$staging_root/releases/$(awk -F= '/^CBM_IMAGE_TAG=/{print $2}' "$staging_root/.env")/compose.staging.yml" ]]; then
    staging_release="$staging_root/releases/$(awk -F= '/^CBM_IMAGE_TAG=/{print $2}' "$staging_root/.env")"
    docker compose -p rekov-cbm-staging --env-file "$staging_root/.env" -f "$staging_release/compose.staging.yml" down || true
    python3 - "$caddyfile" <<'PY'
import re, sys
from pathlib import Path
p = Path(sys.argv[1]); text = p.read_text()
text = re.sub(r"(?ms)^# Rekov CBM staging\.cbm\.rekov\.co\n.*?^\}\s*\n?", "", text)
p.write_text(text)
PY
    reload_caddy
  fi
fi
