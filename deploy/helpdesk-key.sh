#!/usr/bin/env bash
# Connect BranchLink's Get help button to the DeskForge help desk.
#   sudo ./deploy/helpdesk-key.sh
# In DeskForge: Administration -> API keys -> New key, with the permissions
# ticket.create and ticket.create_on_behalf. Paste the key when asked.
set -euo pipefail
ENV_FILE=/etc/branchlink/branchlink.env
[[ $EUID -eq 0 ]] || { echo "Run with sudo: sudo ./deploy/helpdesk-key.sh" >&2; exit 1; }
[[ -f $ENV_FILE ]] || { echo "No $ENV_FILE yet. Run sudo ./deploy/setup.sh first." >&2; exit 1; }

read -r -p "Help desk address [https://helpdesk.drhaupt.ca]: " URL
URL=${URL:-https://helpdesk.drhaupt.ca}
URL=${URL%/}
read -r -s -p "DeskForge API key (starts with dfk_, typing is hidden): " KEY; echo
[[ -n $KEY ]] || { echo "No key entered. Nothing changed."; exit 1; }
read -r -p "Ticket type [incident]: " TYPE
TYPE=${TYPE:-incident}

echo "Checking the key with $URL ..."
code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $KEY" "$URL/api/v1/meta" || true)
case $code in
  200) echo "Key accepted." ;;
  401|403) echo "The help desk refused this key (HTTP $code). Nothing changed."; exit 1 ;;
  *) echo "Warning: couldn't confirm the key (HTTP ${code:-no answer}). Saving it anyway; check the address and that this server can reach it." ;;
esac

set_var() {
  local name=$1 value=$2
  sed -i "/^#\{0,1\} *$name=/d" "$ENV_FILE"
  printf '%s=%s\n' "$name" "$value" >>"$ENV_FILE"
}
set_var DESKFORGE_URL "$URL"
set_var DESKFORGE_API_KEY "$KEY"
set_var DESKFORGE_TICKET_TYPE "$TYPE"
chmod 640 "$ENV_FILE"

systemctl restart branchlink
echo "Done. Get help now creates tickets in the help desk directly."
echo "If the ticket type has required fields, add them to $ENV_FILE, for example:"
echo "  DESKFORGE_FIELDS={\"location\":\"Remote\"}"
echo "then run: sudo systemctl restart branchlink"
