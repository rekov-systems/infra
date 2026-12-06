#!/bin/sh
set -eu

for secret in ITFLOW_API_KEY ITFLOW_API_KEY_PASSWORD MCP_API_KEY MCP_IDENTITY_SIGNING_SECRET INTERNAL_JCFLOW_API_KEY; do
    secret_file="$(printenv "${secret}_FILE" 2>/dev/null || true)"
    if [ -n "$secret_file" ]; then
        [ -r "$secret_file" ] || { echo "Missing secret file for $secret" >&2; exit 1; }
        secret_value="$(cat "$secret_file")"
        export "$secret=$secret_value"
        unset secret_value
    fi
done

exec "$@"
