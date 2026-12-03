#!/usr/bin/env bash
set -Eeuo pipefail

root=/opt/rekov/itflow
db_name=rekov_itflow
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
work="$(mktemp -d /var/tmp/itflow-backup.XXXXXX)"
archive="/var/tmp/itflow-${stamp}.tar.gz"
trap 'rm -rf "$work"' EXIT
test -s "$root/config.php"
mariadb-dump --protocol=socket --single-transaction --routines --triggers \
  --hex-blob "$db_name" > "$work/database.sql"
tar -czf "$archive" -C /opt/rekov --exclude='itflow/.git' \
  itflow -C "$work" database.sql
gzip -t "$archive"
chown root:ubuntu "$archive"
chmod 0640 "$archive"
printf '%s\n' "$archive"
