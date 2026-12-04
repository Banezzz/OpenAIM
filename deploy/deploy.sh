#!/usr/bin/env bash
set -euo pipefail

HOST="${DEPLOY_HOST:-HostDzire-NI}"
REMOTE_DIR="${DEPLOY_DIR:-/home/dev/mslab-local}"
LOCAL_PORT="${DEPLOY_PORT:-41880}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [ -d "/opt/homebrew/opt/node@22/bin" ]; then
  export PATH="/opt/homebrew/opt/node@22/bin:${PATH}"
fi

cd "${ROOT_DIR}"
pnpm build

ssh "${HOST}" "mkdir -p '${REMOTE_DIR}/dist'"
rsync -az --delete "${ROOT_DIR}/dist/" "${HOST}:${REMOTE_DIR}/dist/"
rsync -az "${SCRIPT_DIR}/nginx.conf" "${SCRIPT_DIR}/docker-compose.yml" "${HOST}:${REMOTE_DIR}/"

ssh "${HOST}" "cd '${REMOTE_DIR}' && docker compose up -d --force-recreate && sleep 1 && curl -fsS http://127.0.0.1:${LOCAL_PORT}/healthz"
echo "Deployed to ${HOST}:${REMOTE_DIR} (loopback 127.0.0.1:${LOCAL_PORT})"
