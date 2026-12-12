#!/usr/bin/env bash
# BranchLink server setup for Ubuntu 22.04 / 24.04.
#
# Run from a checkout of the repository:
#   sudo ./deploy/setup.sh
#
# Safe to run again: it updates the app and keeps the database, password and settings.
#
# Optional settings (environment variables):
#   SERVER_NAME=branchlink.example.com   nginx server_name (default: any)
#   BASIC_AUTH_USER=ops                  extra shared password in front of the whole site (optional;
#   BASIC_AUTH_PASSWORD=...              the app has its own sign-in)
#   ENABLE_FIREWALL=yes                  turn on ufw allowing only SSH and HTTP/HTTPS
#   LETSENCRYPT_EMAIL=you@example.com    with SERVER_NAME set to a public DNS name: get an HTTPS certificate
#   ADMIN_EMAIL=you@company.com          first administrator (asked for on first install if not set)
#   ADMIN_NAME="First Last"
set -euo pipefail

APP_NAME=branchlink
APP_DIR=/opt/branchlink
APP_USER=branchlink
ENV_DIR=/etc/branchlink
ENV_FILE=$ENV_DIR/branchlink.env
DB_NAME=branchlink
DB_USER=branchlink
API_PORT=3001
SERVER_NAME=${SERVER_NAME:-_}
SRC_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run with sudo: sudo ./deploy/setup.sh"
[[ -f $SRC_DIR/package.json && -d $SRC_DIR/server ]] || die "Run this from a BranchLink checkout (couldn't find package.json and server/ in $SRC_DIR)."
. /etc/os-release
[[ ${ID:-} == ubuntu ]] || echo "Warning: written for Ubuntu, detected ${PRETTY_NAME:-unknown}. Continuing."

step "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q curl ca-certificates gnupg openssl rsync postgresql nginx ufw

step "Installing Node.js 22"
if ! command -v node >/dev/null || [[ $(node -p 'process.versions.node.split(".")[0]') -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -q nodejs
fi
echo "node $(node -v), npm $(npm -v)"

step "Creating the $APP_USER service account"
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
fi
mkdir -p "$APP_DIR"

step "Writing settings to $ENV_FILE"
mkdir -p "$ENV_DIR"
if [[ ! -f $ENV_FILE ]]; then
  DB_PASS=$(openssl rand -hex 24)
  cat >"$ENV_FILE" <<EOF
# BranchLink API settings. Keep this file private.
DATABASE_URL=postgres://$DB_USER:$DB_PASS@127.0.0.1:5432/$DB_NAME
PORT=$API_PORT
HOST=127.0.0.1
NODE_ENV=production
EOF
  echo "Generated a new database password."
else
  echo "Keeping existing settings."
fi
if ! grep -q 'DESKFORGE_' "$ENV_FILE"; then
  cat >>"$ENV_FILE" <<'EOF'

# Get help button: create tickets in the DeskForge help desk.
# Set the key with: sudo ./deploy/helpdesk-key.sh
DESKFORGE_URL=https://helpdesk.drhaupt.ca
# DESKFORGE_API_KEY=
# DESKFORGE_TICKET_TYPE=incident
# Required custom fields for that ticket type, as JSON:
# DESKFORGE_FIELDS={"location":"Remote"}
EOF
fi
chown root:"$APP_USER" "$ENV_FILE"
chmod 640 "$ENV_FILE"
DB_PASS=$(sed -n 's#^DATABASE_URL=postgres://[^:]*:\([^@]*\)@.*#\1#p' "$ENV_FILE")
[[ -n $DB_PASS ]] || die "Couldn't read the database password from $ENV_FILE"

step "Setting up PostgreSQL"
systemctl enable --now postgresql
until pg_isready -q; do sleep 1; done
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<EOF
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$DB_USER') THEN
    CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASS';
  ELSE
    ALTER ROLE $DB_USER WITH LOGIN PASSWORD '$DB_PASS';
  END IF;
END
\$\$;
EOF
if ! sudo -u postgres psql -Atqc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1; then
  sudo -u postgres createdb -O "$DB_USER" "$DB_NAME"
  echo "Created database $DB_NAME."
else
  echo "Database $DB_NAME already exists; keeping its data."
fi

step "Copying the app to $APP_DIR"
rsync -a --delete \
  --exclude node_modules --exclude .git --exclude dist --exclude dist-server \
  --exclude .env --exclude .npm --exclude '*.tsbuildinfo' \
  "$SRC_DIR/" "$APP_DIR/"
chown -R "$APP_USER":"$APP_USER" "$APP_DIR"

step "Installing dependencies and building (a minute or two)"
cd "$APP_DIR"
sudo -u "$APP_USER" -H env npm_config_cache="$APP_DIR/.npm" npm ci --no-audit --no-fund --loglevel=error
sudo -u "$APP_USER" -H env npm_config_cache="$APP_DIR/.npm" npm run build --silent

step "First administrator"
systemctl stop "$APP_NAME" 2>/dev/null || true
run_app() { sudo -u "$APP_USER" bash -c "set -a; . '$ENV_FILE'; set +a; cd '$APP_DIR'; node dist-server/index.cjs $*"; }
ADMIN_RESULT=""
if [[ $(run_app account-count) == 0 ]]; then
  if [[ -z ${ADMIN_EMAIL:-} && -t 0 ]]; then read -r -p "Administrator email: " ADMIN_EMAIL; fi
  if [[ -z ${ADMIN_NAME:-} && -t 0 ]]; then read -r -p "Administrator full name: " ADMIN_NAME; fi
  if [[ -n ${ADMIN_EMAIL:-} && -n ${ADMIN_NAME:-} ]]; then
    ADMIN_RESULT=$(run_app create-admin --email "$(printf %q "$ADMIN_EMAIL")" --name "$(printf %q "$ADMIN_NAME")")
    echo "$ADMIN_RESULT"
  else
    echo "No administrator yet. Create one later with: sudo ./deploy/create-admin.sh"
  fi
else
  echo "Sign-in accounts already exist; skipping."
fi

step "Installing the systemd service"
cat >/etc/systemd/system/$APP_NAME.service <<EOF
[Unit]
Description=BranchLink API
After=network.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$(command -v node) $APP_DIR/dist-server/index.cjs
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$APP_DIR

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$APP_NAME" >/dev/null
systemctl restart "$APP_NAME"

step "Configuring nginx"
AUTH_BLOCK=""
if [[ -n ${BASIC_AUTH_USER:-} ]]; then
  if [[ -z ${BASIC_AUTH_PASSWORD:-} ]]; then
    read -r -s -p "Password for $BASIC_AUTH_USER: " BASIC_AUTH_PASSWORD
    echo
  fi
  printf '%s:%s\n' "$BASIC_AUTH_USER" "$(openssl passwd -apr1 "$BASIC_AUTH_PASSWORD")" >/etc/nginx/branchlink.htpasswd
  chown root:www-data /etc/nginx/branchlink.htpasswd
  chmod 640 /etc/nginx/branchlink.htpasswd
  AUTH_BLOCK='auth_basic "BranchLink"; auth_basic_user_file /etc/nginx/branchlink.htpasswd;'
  echo "Password protection on for user $BASIC_AUTH_USER."
elif [[ -f /etc/nginx/branchlink.htpasswd ]]; then
  AUTH_BLOCK='auth_basic "BranchLink"; auth_basic_user_file /etc/nginx/branchlink.htpasswd;'
  echo "Keeping existing password protection."
fi

cat >/etc/nginx/sites-available/$APP_NAME <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $SERVER_NAME;

    root $APP_DIR/dist;
    index index.html;
    client_max_body_size 2m;
    $AUTH_BLOCK

    gzip on;
    gzip_types application/json application/javascript text/css image/svg+xml;
    gzip_min_length 1024;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy same-origin always;

    # Live updates: a long-lived stream that must not be buffered.
    location = /api/events {
        proxy_pass http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:$API_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files \$uri =404;
    }

    location / {
        add_header Cache-Control "no-cache";
        try_files \$uri /index.html;
    }
}
EOF
ln -sf /etc/nginx/sites-available/$APP_NAME /etc/nginx/sites-enabled/$APP_NAME
rm -f /etc/nginx/sites-enabled/default
nginx -t -q
systemctl enable --now nginx >/dev/null
systemctl reload nginx

if [[ -n ${LETSENCRYPT_EMAIL:-} && $SERVER_NAME != "_" ]]; then
  step "Requesting an HTTPS certificate for $SERVER_NAME"
  apt-get install -y -q certbot python3-certbot-nginx
  certbot --nginx --non-interactive --agree-tos --redirect -m "$LETSENCRYPT_EMAIL" -d "$SERVER_NAME"
fi

step "Firewall"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
if [[ ${ENABLE_FIREWALL:-} == yes ]]; then
  ufw --force enable >/dev/null
  echo "ufw enabled: SSH and HTTP/HTTPS allowed."
else
  echo "Rules added for SSH and HTTP/HTTPS but ufw left as it was ($(ufw status | head -1))."
  echo "Turn it on with: sudo ENABLE_FIREWALL=yes ./deploy/setup.sh"
fi

step "Nightly database backups"
mkdir -p /var/backups/branchlink
chown postgres:postgres /var/backups/branchlink
chmod 750 /var/backups/branchlink
cat >/etc/cron.daily/branchlink-backup <<'EOF'
#!/bin/sh
# Keeps 14 days of BranchLink database dumps in /var/backups/branchlink.
set -e
cd /var/backups/branchlink
sudo -u postgres pg_dump -Fc branchlink > "branchlink-$(date +%F).dump"
find . -name 'branchlink-*.dump' -mtime +14 -delete
EOF
chmod 755 /etc/cron.daily/branchlink-backup

step "Checking the app"
ok=""
for _ in $(seq 1 30); do
  if curl -fs http://127.0.0.1:$API_PORT/api/health >/dev/null; then ok=1; break; fi
  sleep 1
done
[[ -n $ok ]] || { journalctl -u "$APP_NAME" -n 40 --no-pager; die "The API didn't start. Log above."; }
curl -fs http://127.0.0.1:$API_PORT/api/health; echo

IP=$(hostname -I | awk '{print $1}')
cat <<EOF

BranchLink is running.

  Open:      http://${SERVER_NAME/#_/$IP}/
  Logs:      sudo journalctl -u $APP_NAME -f
  Restart:   sudo systemctl restart $APP_NAME
  Settings:  $ENV_FILE
  Backups:   /var/backups/branchlink (nightly, 14 days)
  Update:    ./deploy/update.sh
  Users:     sign in as an administrator, then open Users and access
EOF
if [[ -n $ADMIN_RESULT ]]; then
  printf '\n%s\n' "$ADMIN_RESULT"
fi
if [[ -z ${LETSENCRYPT_EMAIL:-} ]]; then
  cat <<EOF

Note: the site is served over plain HTTP, so passwords cross the network unencrypted.
Keep it on your internal network or VPN, or give it a DNS name and HTTPS:
  sudo SERVER_NAME=branchlink.yourcompany.com LETSENCRYPT_EMAIL=you@yourcompany.com ./deploy/setup.sh
EOF
fi
