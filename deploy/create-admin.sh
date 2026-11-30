#!/usr/bin/env bash
# Create an administrator sign-in (for example if everyone is locked out).
#   sudo ./deploy/create-admin.sh you@company.com "First Last"
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo." >&2; exit 1; }
EMAIL=${1:-}
NAME=${2:-}
if [[ -z $EMAIL ]]; then read -r -p "Administrator email: " EMAIL; fi
if [[ -z $NAME ]]; then read -r -p "Administrator full name: " NAME; fi
systemctl stop branchlink
trap 'systemctl start branchlink' EXIT
sudo -u branchlink bash -c "set -a; . /etc/branchlink/branchlink.env; set +a; cd /opt/branchlink; node dist-server/index.cjs create-admin --email $(printf %q "$EMAIL") --name $(printf %q "$NAME")"
