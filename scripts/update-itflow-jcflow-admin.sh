#!/usr/bin/env bash
set -Eeuo pipefail

source_file="${1:?Usage: update-itflow-jcflow-admin.sh /path/to/jcflow.php}"
target=/opt/rekov/itflow/admin/jcflow.php
backup_dir=/var/backups/rekov/itflow

[[ -s "$source_file" ]] || { echo 'JCFlow admin source is missing or empty.' >&2; exit 1; }
[[ -s "$target" ]] || { echo 'Installed ITFlow JCFlow admin page is missing.' >&2; exit 1; }

install -d -o root -g root -m 0700 "$backup_dir"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup="$backup_dir/jcflow.php.$timestamp"
temporary="$(mktemp "$(dirname "$target")/.jcflow.php.XXXXXX")"
trap 'rm -f "$temporary"' EXIT

cp -p "$target" "$backup"
chmod 0600 "$backup"
install -o www-data -g www-data -m 0640 "$source_file" "$temporary"
php -l "$temporary"
mv -f "$temporary" "$target"
trap - EXIT

if ! apache2ctl configtest || ! systemctl reload apache2; then
    cp -p "$backup" "$target"
    chown www-data:www-data "$target"
    chmod 0640 "$target"
    systemctl reload apache2 || true
    echo 'Apache reload failed; restored the previous JCFlow page.' >&2
    exit 1
fi

echo "Updated ITFlow JCFlow admin page; previous file backed up at $backup."
