#!/bin/sh
set -eu

persisted_config=/var/lib/itflow/config.php
app_config=/var/www/html/config.php
for secret in ITFLOW_ADMIN_PASSWORD ITFLOW_DB_PASSWORD ITFLOW_API_KEY ITFLOW_API_KEY_PASSWORD MCP_API_KEY INTERNAL_JCFLOW_API_KEY; do
    secret_file="$(printenv "${secret}_FILE" 2>/dev/null || true)"
    if [ -n "$secret_file" ]; then
        [ -r "$secret_file" ] || { echo "Missing secret file for $secret" >&2; exit 1; }
        secret_value="$(cat "$secret_file")"
        export "$secret=$secret_value"
        unset secret_value
    fi
done
if [ ! -e "$persisted_config" ]; then
    : "${ITFLOW_ADMIN_PASSWORD:?Set ITFLOW_ADMIN_PASSWORD for the first install}"
    : "${ITFLOW_DB_PASSWORD:?Set ITFLOW_DB_PASSWORD}"
    # setupCreateFirstUser() creates uploads/users/<id> with a non-recursive
    # mkdir. A Docker volume mounted at uploads starts empty, so prepare its
    # parent before invoking ITFlow's first-install CLI.
    install -d -o www-data -g www-data /var/www/html/uploads/users
    public_url="${ITFLOW_PUBLIC_URL:-https://management.rekov.co}"
    host="${public_url#https://}"
    host="${host#http://}"
    host="${host%%/*}"
    export ITFLOW_SETUP_PASSWORD="$ITFLOW_DB_PASSWORD"
    export ITFLOW_SETUP_USER_PASSWORD="$ITFLOW_ADMIN_PASSWORD"
    php /var/www/html/scripts/setup_cli.php \
        --host="${ITFLOW_DB_HOST:-database}" \
        --username="${ITFLOW_DB_USER:-itflow}" \
        --database="${ITFLOW_DB_NAME:-itflow}" \
        --base-url="$host" \
        --repo-branch=rekov \
        --user-name="${ITFLOW_ADMIN_NAME:-Rekov Operations}" \
        --user-email="${ITFLOW_ADMIN_EMAIL:-ops@rekov.co}" \
        --company-name="${ITFLOW_COMPANY_NAME:-Rekov Systems}" \
        --country=Colombia --company-email="${ITFLOW_ADMIN_EMAIL:-ops@rekov.co}" \
        --website=https://rekov.co --locale=es_CO --currency=COP \
        --timezone=America/Bogota --non-interactive --skip-get-started --json >/dev/null 2>&1
    unset ITFLOW_SETUP_PASSWORD ITFLOW_SETUP_USER_PASSWORD
    chmod 0640 "$app_config"
    chown www-data:www-data "$app_config"
    mv "$app_config" "$persisted_config"
fi

if [ ! -e "$app_config" ]; then
    ln -s "$persisted_config" "$app_config"
fi
# Apply migrations bundled in this image only. update_cli's --update_db mode
# never fetches or resets code, so the repository remains the sole update source.
runuser -u www-data -- php /var/www/html/scripts/update_cli.php --update_db
runuser -u www-data -- env \
    ITFLOW_API_KEY="$ITFLOW_API_KEY" \
    ITFLOW_API_KEY_PASSWORD="$ITFLOW_API_KEY_PASSWORD" \
    ITFLOW_ADMIN_PASSWORD="$ITFLOW_ADMIN_PASSWORD" \
    php /var/www/html/scripts/rekov_provision_mcp_key.php
chown -R www-data:www-data /var/www/html/uploads /var/lib/itflow
exec "$@"
