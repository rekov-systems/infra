#!/usr/bin/env bash
set -Eeuo pipefail

mode="${1:-check}"
role="${CLEAN_HOST_ROLE:?Set CLEAN_HOST_ROLE to oci or contabo}"
case "$role" in
  oci)
    expected_host="rekov-control"
    expected_containers=$'desk-web\nrms-caddy\nrms-pos-web'
    ;;
  contabo)
    expected_host="vmi3742078"
    expected_containers=$'realtime-dev.supabase-realtime\nrms-caddy\nsupabase-auth\nsupabase-db\nsupabase-edge-functions\nsupabase-envoy\nsupabase-imgproxy\nsupabase-meta\nsupabase-pooler\nsupabase-rest\nsupabase-storage\nsupabase-studio'
    ;;
  *)
    echo "Refusing unknown CLEAN_HOST_ROLE: $role" >&2
    exit 64
    ;;
esac

if [[ "$(hostname)" != "$expected_host" ]]; then
  echo "Refusing unexpected host for $role cleanup." >&2
  exit 65
fi

actual_containers="$(docker ps -a --format '{{.Names}}' | sort)"
expected_containers="$(printf '%s\n' "$expected_containers" | sort)"
if [[ -n "$actual_containers" && "$actual_containers" != "$expected_containers" ]]; then
  echo "Refusing cleanup: Docker container set differs from the audited legacy stack on $role." >&2
  printf 'Observed containers:\n%s\n' "$actual_containers" >&2
  exit 66
fi

case "$mode" in
  check)
    if [[ -z "$actual_containers" ]]; then
      printf 'PRECHECK OK: %s (%s) has no containers; residual volumes may be cleaned.\n' "$role" "$expected_host"
    else
      printf 'PRECHECK OK: %s (%s) has only the audited legacy containers.\n' "$role" "$expected_host"
    fi
    exit 0
    ;;
  clean)
    ;;
  *)
    echo "Usage: $0 [check|clean]" >&2
    exit 64
    ;;
esac

container_ids="$(docker ps -aq)"
if [[ -n "$container_ids" ]]; then
  xargs -r docker stop <<<"$container_ids"
  xargs -r docker rm -f <<<"$container_ids"
fi
volume_names="$(docker volume ls -q)"
if [[ -n "$volume_names" ]]; then
  xargs -r docker volume rm <<<"$volume_names"
fi
docker system prune --all --force --volumes

for service in nginx supervisor mariadb mysql mysqld redis-server; do
  systemctl disable --now "$service" 2>/dev/null || true
done

rm -rf /opt/rms /home/frappe /home/ubuntu/pilot /home/ubuntu/.cache/pilot
rm -rf /var/lib/mysql /var/lib/redis /etc/nginx /etc/caddy /etc/supervisor
find /etc/systemd/system -maxdepth 2 -type f \
  \( -iname '*pilot*' -o -iname '*press*' -o -iname '*frappe*' -o -iname '*rms*' \) -delete
userdel frappe 2>/dev/null || true
systemctl daemon-reload

if [[ -n "$(docker ps -aq)" || -n "$(docker volume ls -q)" || -e /opt/rms ]]; then
  echo "Cleanup verification failed on $role." >&2
  exit 67
fi
printf 'CLEANED: %s application containers, Docker volumes, and legacy app data. VPS and OS remain.\n' "$role"
