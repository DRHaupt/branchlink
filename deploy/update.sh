#!/usr/bin/env bash
# Pull the latest code and redeploy. Data in the database is kept.
#   ./deploy/update.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
git pull --ff-only
sudo ./deploy/setup.sh
