#!/usr/bin/env bash
set -Eeuo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -f "$script_dir/compose.yml" ]]; then
  app_root="$script_dir"
elif [[ -f "$script_dir/../apps/rekov-ops/compose.yml" ]]; then
  app_root="$(cd "$script_dir/../apps/rekov-ops" && pwd)"
else
  app_root="${REKOV_OPS_ROOT:-/opt/rekov/rekov-ops}"
fi
compose_file="$app_root/compose.yml"
env_file="$app_root/.env"
backup_root="${1:-/var/tmp}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
stage="$(mktemp -d)"
archive="$backup_root/rekov-ops-$stamp.tar.gz"
secrets_dir="${REKOV_OPS_SECRETS_DIR:-$app_root/secrets}"
trap 'rm -rf "$stage"' EXIT

[[ -s "$env_file" ]] || { echo 'Missing apps/rekov-ops/.env.' >&2; exit 1; }
[[ -d "$secrets_dir" ]] || { echo 'Missing Rekov Ops secret files.' >&2; exit 1; }
mkdir -p "$backup_root"
chmod 0700 "$backup_root"

docker compose --env-file "$env_file" -f "$compose_file" exec -T database sh -ec \
  'root_password="$(cat /run/secrets/itflow_db_root_password)"; exec mariadb-dump -uroot --password="$root_password" --single-transaction --routines --events "$MARIADB_DATABASE"' \
  > "$stage/database.sql"
docker compose --env-file "$env_file" -f "$compose_file" exec -T itflow \
  tar -C /var/lib/itflow -cf - . > "$stage/itflow-config.tar"
docker compose --env-file "$env_file" -f "$compose_file" exec -T itflow \
  tar -C /var/www/html/uploads -cf - . > "$stage/uploads.tar"
docker compose --env-file "$env_file" -f "$compose_file" exec -T mcp \
  tar -C /data -cf - . > "$stage/mcp-data.tar"
secret_files=(itflow_admin_password itflow_db_password itflow_db_root_password itflow_api_key itflow_api_key_password mcp_api_key mcp_identity_signing_secret)
for secret_file in "${secret_files[@]}"; do
  [[ -s "$secrets_dir/$secret_file" ]] || { echo "Missing required runtime secret: $secret_file" >&2; exit 1; }
done
tar -C "$secrets_dir" -cf "$stage/secrets.tar" "${secret_files[@]}"

cp "$env_file" "$stage/rekov-ops.env"
tar -C "$stage" -czf "$archive" database.sql itflow-config.tar uploads.tar mcp-data.tar secrets.tar rekov-ops.env
chmod 0600 "$archive"
echo 'The backup contains database credentials, customer records, uploaded files, and MCP identity state; encrypt it before copying off-server.' >&2
printf '%s\n' "$archive"
