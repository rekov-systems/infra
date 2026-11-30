#!/usr/bin/env bash
set -Eeuo pipefail

mode="${1:-check}"
role="${CLEAN_HOST_ROLE:?Set CLEAN_HOST_ROLE to oci or contabo}"
case "$role" in
  oci)
    expected_host="rekov-control"
    expected_containers=$'desk-web\nrms-caddy\nrms-pos-web'
    expected_user_services=$'main-redis_cache.service\nmain-redis_queue.service\npilot-mariadb.service\npilot-monitor.service'
    ;;
  contabo)
    expected_host="vmi3742078"
    expected_containers=$'realtime-dev.supabase-realtime\nrms-caddy\nsupabase-auth\nsupabase-db\nsupabase-edge-functions\nsupabase-envoy\nsupabase-imgproxy\nsupabase-meta\nsupabase-pooler\nsupabase-rest\nsupabase-storage\nsupabase-studio'
    expected_user_services=""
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

actual_user_services=""
if [[ "$role" == oci && -S /run/user/1000/bus ]]; then
  actual_user_services="$(sudo -u ubuntu env XDG_RUNTIME_DIR=/run/user/1000 \
    DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus \
    systemctl --user list-units --type=service --state=running --no-legend \
    | awk '{print $1}' | grep -Ei 'pilot|main-redis|rms|frappe|press|maria|mysql' | sort || true)"
fi
expected_user_services="$(printf '%s\n' "$expected_user_services" | sed '/^$/d' | sort)"
if [[ -n "$actual_user_services" && "$actual_user_services" != "$expected_user_services" ]]; then
  echo "Refusing cleanup: user-service set differs from the audited legacy stack on $role." >&2
  printf 'Observed app services:\n%s\n' "$actual_user_services" >&2
  exit 66
fi

case "$mode" in
  check)
    if [[ -z "$actual_containers" ]]; then
      printf 'PRECHECK OK: %s (%s) has no containers; residual volumes may be cleaned.\n' "$role" "$expected_host"
    else
      printf 'PRECHECK OK: %s (%s) has only the audited legacy containers.\n' "$role" "$expected_host"
    fi
    if [[ -n "$actual_user_services" ]]; then
      printf 'PRECHECK OK: %s has only the audited legacy user services.\n' "$role"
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

if [[ "$role" == oci && -n "$actual_user_services" ]]; then
  userctl=(sudo -u ubuntu env XDG_RUNTIME_DIR=/run/user/1000 \
    DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus systemctl --user)
  for service in pilot-monitor.service $actual_user_services; do
    "${userctl[@]}" stop "$service" 2>/dev/null || true
  done
  for process in mariadbd redis-server; do
    for pid in $(pgrep -x "$process" || true); do
      if grep -Eq '/(pilot-mariadb|pilot-monitor|main-redis_cache|main-redis_queue)\.service' "/proc/$pid/cgroup"; then
        kill "$pid" 2>/dev/null || true
      fi
    done
  done
  for service in pilot-monitor.service $actual_user_services; do
    "${userctl[@]}" disable "$service" 2>/dev/null || true
  done
  "${userctl[@]}" daemon-reload
  rm -f /home/ubuntu/.config/systemd/user/pilot-mariadb.service \
    /home/ubuntu/.config/systemd/user/pilot-monitor.service \
    /home/ubuntu/.config/systemd/user/main-redis_cache.service \
    /home/ubuntu/.config/systemd/user/main-redis_queue.service
fi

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
if [[ "$role" == oci ]]; then
  remaining_user_services="$(sudo -u ubuntu env XDG_RUNTIME_DIR=/run/user/1000 \
    DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus \
    systemctl --user list-units --type=service --state=running --no-legend \
    | awk '{print $1}' | grep -Ei 'pilot|main-redis|rms|frappe|press|maria|mysql' | sort || true)"
  if [[ -n "$remaining_user_services" ]]; then
    echo "Cleanup verification failed: legacy user services remain on OCI." >&2
    printf '%s\n' "$remaining_user_services" >&2
    exit 67
  fi
fi
printf 'CLEANED: %s application containers, Docker volumes, and legacy app data. VPS and OS remain.\n' "$role"
