#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
app_root="$repo_root/apps/rekov-ops"
output="$app_root/itflow/rekov-ops-source.tar.gz"

[[ -f "$app_root/itflow/LICENSE" && -f "$app_root/mcp/LICENSE" ]] || {
  echo 'Vendored source trees or license files are missing.' >&2
  exit 1
}

tar -C "$app_root" \
  --exclude='./itflow/rekov-ops-source.tar.gz' \
  --exclude='./itflow/uploads' \
  --exclude='./itflow/logs' \
  --exclude='./secrets/*' \
  --exclude='./.env' \
  --exclude='*/.git' \
  --exclude='*/.venv' \
  --exclude='*/.pytest_cache' \
  --exclude='*/__pycache__' \
  --exclude='*/node_modules' \
  -czf "$output" .

chmod 0644 "$output"
echo "Created public Corresponding Source bundle: $output"
