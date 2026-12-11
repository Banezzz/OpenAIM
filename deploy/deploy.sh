#!/usr/bin/env bash
set -euo pipefail

HOST="${DEPLOY_HOST:?Set DEPLOY_HOST (your SSH host alias) before running deploy.sh}"
REMOTE_DIR="${DEPLOY_DIR:-/opt/openaim}"
LOCAL_PORT="${DEPLOY_PORT:-41880}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [ -d "/opt/homebrew/opt/node@22/bin" ]; then
  export PATH="/opt/homebrew/opt/node@22/bin:${PATH}"
fi

cd "${ROOT_DIR}"
pnpm build

ssh "${HOST}" "rm -rf '${REMOTE_DIR}/dist.new' && mkdir -p '${REMOTE_DIR}/dist.new'"
COPYFILE_DISABLE=1 tar -C "${ROOT_DIR}/dist" -cf - . \
  | ssh "${HOST}" "tar --warning=no-unknown-keyword -C '${REMOTE_DIR}/dist.new' -xf -"

# Keep superseded hashed chunks for 14 days so tabs opened on an earlier release can still lazy-load
# them, then swap the release in. The 14 days start when a chunk leaves the live release, not when it
# was built: release-assets.txt lists the live release's own chunks, and only those are re-stamped.
ssh "${HOST}" "sh -s -- '${REMOTE_DIR}'" <<'REMOTE'
set -eu
cd "$1"
mkdir -p dist.new/assets
ls dist.new/assets > release-assets.new
if [ -d dist/assets ]; then
  for file in dist/assets/*; do
    [ -f "$file" ] || continue
    name="${file##*/}"
    if [ -e "dist.new/assets/$name" ]; then continue; fi
    cp -p "$file" "dist.new/assets/$name"
    if [ ! -f release-assets.txt ] || grep -Fxq -- "$name" release-assets.txt; then
      touch "dist.new/assets/$name"
    fi
  done
  find dist.new/assets -type f -mtime +14 -delete
fi
rm -rf dist.old
if [ -d dist ]; then mv dist dist.old; fi
mv dist.new dist
mv release-assets.new release-assets.txt
rm -rf dist.old
REMOTE

scp -q "${SCRIPT_DIR}/nginx.conf" "${SCRIPT_DIR}/docker-compose.yml" "${HOST}:${REMOTE_DIR}/"

ssh "${HOST}" "cd '${REMOTE_DIR}' && docker compose up -d --force-recreate && sleep 1 && curl -fsS http://127.0.0.1:${LOCAL_PORT}/healthz"
echo "Deployed to ${HOST}:${REMOTE_DIR} (loopback 127.0.0.1:${LOCAL_PORT})"
