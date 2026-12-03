#!/usr/bin/env bash
set -Eeuo pipefail

# Called only after management.rekov.co/login.php has passed its health check.
# This is a deliberate retirement: Rekov confirmed the FreeITSM instance has no
# production data to preserve.
root=/opt/rekov
compose_dir="$root/freeitsm"
caddyfile="$root/chattermate/Caddyfile"
compose="$compose_dir/docker-compose.yml"

if [[ -f "$compose" ]]; then
  docker compose -p freeitsm -f "$compose" down --volumes --remove-orphans
fi
if [[ -f "$caddyfile" ]]; then
  python3 - "$caddyfile" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
text = path.read_text()
marker = "# Rekov FreeITSM at itsm.rekov.co"
if marker in text:
    start = text.index(marker)
    opening = text.index("{", start)
    depth = 0
    end = None
    for i in range(opening, len(text)):
        if text[i] == "{": depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                end = i + 1
                break
    if end is None:
        raise SystemExit("Malformed legacy FreeITSM Caddy route; refusing unsafe edit")
    if end < len(text) and text[end] == "\n": end += 1
    path.write_text(text[:start] + text[end:])
PY
  caddy_compose="$root/chattermate/docker-compose.yml"
  docker compose -p chattermate -f "$caddy_compose" run --rm --no-deps \
    --entrypoint caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
  caddy="$(docker compose -p chattermate -f "$caddy_compose" ps -q caddy)"
  test -n "$caddy"
  docker exec "$caddy" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
fi
rm -rf -- "$compose_dir"
echo 'FreeITSM containers, volumes, files, and Caddy route removed after ITFlow health check.'
