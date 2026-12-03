#!/usr/bin/env bash
set -Eeuo pipefail

# Installs the pinned ITFlow instance on the existing Rekov OCI VM.
# Apache is private to the host; the existing Caddy container provides HTTPS.
domain="management.rekov.co"
root="/opt/rekov/itflow"
repo="https://github.com/itflow-org/itflow.git"
commit="e978f34b206c9edbef4a9d592309af22d65e9622"
admin_patch="/opt/rekov/itflow-jcflow-admin.patch"
db_name="rekov_itflow"
db_user="rekov_itflow"
bind_ip="${ITFLOW_BIND_IP:-}"
admin_password_file="${ITFLOW_ADMIN_PASSWORD_FILE:-}"

if [[ $EUID -ne 0 ]]; then echo 'Run as root.' >&2; exit 1; fi
if [[ -z "$bind_ip" ]]; then echo 'ITFLOW_BIND_IP must be the ChatterMate Docker bridge gateway.' >&2; exit 1; fi
if [[ ! -r /etc/os-release ]]; then echo 'Unsupported host: missing os-release.' >&2; exit 1; fi
. /etc/os-release
case "${ID:-}" in debian|ubuntu) ;; *) echo "Unsupported ITFlow OS: ${ID:-unknown}; expected Debian or Ubuntu." >&2; exit 1;; esac
if [[ ! -s "$admin_password_file" ]]; then echo 'ITFLOW_ADMIN_PASSWORD_FILE is required.' >&2; exit 1; fi
if [[ ! -s "$admin_patch" ]]; then echo 'The reviewed JCFlow admin module patch is missing.' >&2; exit 1; fi

install -d -o root -g root -m 0750 /opt/rekov "$root"
chmod 0711 /opt/rekov

# Prevent apt package post-install scripts from starting services before the
# loopback-only Apache configuration is installed. Restore the prior policy.
policy=/usr/sbin/policy-rc.d
had_policy=0
policy_backup="$(mktemp /tmp/itflow-policy-rc.d.XXXXXX)"
if [[ -e "$policy" ]]; then cp -a "$policy" "$policy_backup"; had_policy=1; fi
cleanup() {
  restore_service_policy
  rm -f "$admin_password_file" "$root/.db-password.new"
  unset db_password
}
restore_service_policy() {
  if [[ -e "$policy" ]]; then
    if [[ $had_policy == 1 ]]; then mv -f "$policy_backup" "$policy"; else rm -f "$policy"; fi
  fi
  rm -f "$policy_backup"
}
trap cleanup EXIT
cat > "$policy" <<'POLICY'
#!/bin/sh
exit 101
POLICY
chmod 0755 "$policy"

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends \
  apache2 git curl ca-certificates cron mariadb-server mariadb-client \
  php libapache2-mod-php php-cli php-curl php-gd php-mbstring php-mysql \
  php-xml php-zip php-bcmath php-intl php-imap php-ldap php-soap php-common \
  unzip sudo

if [[ ! -d "$root/.git" ]]; then
  git clone --no-checkout "$repo" "$root"
fi
git_safe() { git -c "safe.directory=$root" -C "$root" "$@"; }

# Keep Apache private to the host. Caddy remains the only public HTTP/TLS entry.
printf 'Listen %s:8091\n' "$bind_ip" > /etc/apache2/ports.conf
cat > /etc/apache2/sites-available/rekov-itflow.conf <<APACHE
<VirtualHost $bind_ip:8091>
    ServerName $domain
    DocumentRoot $root
    <Directory $root>
        Options -Indexes +FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>
    ErrorLog \${APACHE_LOG_DIR}/itflow-error.log
    CustomLog \${APACHE_LOG_DIR}/itflow-access.log combined
</VirtualHost>
APACHE
a2dissite 000-default >/dev/null 2>&1 || true
a2ensite rekov-itflow >/dev/null
a2enmod rewrite headers >/dev/null
php_version="$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')"
php_ini="/etc/php/$php_version/apache2/php.ini"
test -f "$php_ini"
sed -ri 's/^[;[:space:]]*upload_max_filesize[[:space:]]*=.*/upload_max_filesize = 500M/' "$php_ini"
sed -ri 's/^[;[:space:]]*post_max_size[[:space:]]*=.*/post_max_size = 500M/' "$php_ini"
sed -ri 's/^[;[:space:]]*max_execution_time[[:space:]]*=.*/max_execution_time = 300/' "$php_ini"

restore_service_policy
service mariadb start
service cron start
service apache2 start

git_safe fetch --depth 1 origin "$commit"
git_safe checkout --detach "$commit"
git_safe reset --hard "$commit"
test "$(git_safe rev-parse HEAD)" = "$commit"
rm -f "$root/admin/jcflow.php"
git_safe apply --check "$admin_patch"
git_safe apply "$admin_patch"
grep -q 'JCFlow · Facturación electrónica DIAN' "$root/admin/jcflow.php"

if [[ ! -f "$root/config.php" ]]; then
  # First install: create a private DB account. Subsequent deployments retain
  # the existing config and credentials rather than rotating them unexpectedly.
  db_password="$(openssl rand -base64 36 | tr -d '\n')"
  umask 077
  printf '%s' "$db_password" > "$root/.db-password.new"
  chmod 0600 "$root/.db-password.new"
  mariadb --protocol=socket <<SQL
CREATE DATABASE IF NOT EXISTS \`$db_name\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$db_user'@'localhost' IDENTIFIED BY '$db_password';
ALTER USER '$db_user'@'localhost' IDENTIFIED BY '$db_password';
GRANT ALL PRIVILEGES ON \`$db_name\`.* TO '$db_user'@'localhost';
FLUSH PRIVILEGES;
SQL
  admin_password="$(cat "$admin_password_file")"
  [[ ${#admin_password} -ge 16 ]] || { echo 'ITFlow admin password must be at least 16 characters.' >&2; exit 1; }
  chown -R www-data:www-data "$root"
  chmod 0750 "$root"
  ITFLOW_SETUP_PASSWORD="$db_password" \
    ITFLOW_SETUP_USER_PASSWORD="$admin_password" \
    php "$root/scripts/setup_cli.php" \
      --host=localhost --username="$db_user" --database="$db_name" \
      --base-url="$domain" --repo-branch=master \
      --user-name='Rekov Operations' --user-email=ops@rekov.co \
      --company-name='Rekov Systems' --country=Colombi \
      --company-email=ops@rekov.co --website=https://rekov.co \
      --locale=es_CO --currency=COP --timezone=America/Bogota \
      --non-interactive --skip-get-started --json \
      > /tmp/itflow-setup-output 2>&1
  python3 - /tmp/itflow-setup-output <<'PY'
import json
import re
import sys
from pathlib import Path

output = Path(sys.argv[1]).read_text()
match = re.search(r'(?m)^\{\s*"ok"\s*:', output)
if match:
    summary = json.loads(output[match.start():])
    key = summary.get("backup_key")
    if key:
        output = output.replace(key, "[masked]")
Path(sys.argv[1]).unlink(missing_ok=True)
print(output, end="")
PY
  chown -R www-data:www-data "$root"
  # This pinned upstream revision misspells Colombia as "Colombi" in its
  # setup country list. Setup requires that label, so normalize the company
  # record immediately afterward without forking upstream code.
  mariadb "$db_name" -e "UPDATE companies SET company_country='Colombia' WHERE company_id=1"
  unset admin_password
fi

cat > /etc/cron.d/itflow <<CRON
* * * * * www-data /usr/bin/php $root/cron/cron.php >/dev/null 2>&1
CRON
chmod 0644 /etc/cron.d/itflow
chown -R www-data:www-data "$root"
chmod 0640 "$root/config.php"
rm -f "$root/.db-password.new"

apache2ctl configtest
service apache2 restart
for attempt in $(seq 1 30); do
  code="$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 3 \
    -H "Host: $domain" "http://$bind_ip:8091/login.php" || true)"
  if [[ "$code" =~ ^[23][0-9][0-9]$ ]]; then break; fi
  if [[ $attempt == 30 ]]; then
    echo "ITFlow health check failed (last HTTP status: ${code:-none})." >&2
    apache2ctl -S >&2 || true
    ss -lntp '( sport = :8091 )' >&2 || true
    tail -n 80 /var/log/apache2/itflow-error.log /var/log/apache2/error.log >&2 || true
    exit 1
  fi
  sleep 2
done
echo "ITFlow initialized at https://$domain; admin is ops@rekov.co."
