#!/usr/bin/env bash
set -euo pipefail

HOST="${DEPLOY_HOST:?Set DEPLOY_HOST (your SSH host alias) before running deploy.sh}"
REMOTE_DIR="${DEPLOY_DIR:-/opt/openaim}"
LOCAL_PORT="${DEPLOY_PORT:-41880}"
# Every run uploads into its own directory, so concurrent runs never write to the same files.
RUN_ID="$$-$(date +%s)"
STAGE_DIR="${REMOTE_DIR}/.dist.stage.${RUN_ID}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [ -d "/opt/homebrew/opt/node@22/bin" ]; then
  export PATH="/opt/homebrew/opt/node@22/bin:${PATH}"
fi

cd "${ROOT_DIR}"
pnpm build
[ -s "${ROOT_DIR}/dist/index.html" ] || { echo "Build produced no dist/index.html" >&2; exit 1; }

ssh "${HOST}" "mkdir -p '${REMOTE_DIR}' && mkdir '${STAGE_DIR}'"
COPYFILE_DISABLE=1 tar -C "${ROOT_DIR}/dist" -cf - . \
  | ssh "${HOST}" "tar --warning=no-unknown-keyword -C '${STAGE_DIR}' -xf -"

ssh "${HOST}" "mkdir '${STAGE_DIR}/.config'"
scp -q "${SCRIPT_DIR}/nginx.conf" "${SCRIPT_DIR}/docker-compose.yml" "${HOST}:${STAGE_DIR}/.config/"

# Swap the release in, restart, and verify it, all under one lock. Superseded hashed chunks are kept
# for 14 days so tabs opened on an earlier release can still lazy-load them. The 14 days start when a
# chunk leaves the live release, not when it was built: release-assets.txt lists the live release's
# own chunks, and only those are re-stamped.
ssh "${HOST}" "sh -s -- '${REMOTE_DIR}' '${RUN_ID}' '${LOCAL_PORT}'" <<'REMOTE'
set -eu
REMOTE_DIR="$1"
RUN_ID="$2"
LOCAL_PORT="$3"
cd "${REMOTE_DIR}"
# Relative from here on, so that DEPLOY_DIR may be relative to the SSH home directory
STAGE_DIR=".dist.stage.${RUN_ID}"
OLD_DIR="dist.old.${RUN_ID}"
LOCK_DIR=""

cleanup() {
  # Interrupted between the two renames: put the previous release back.
  if [ ! -d dist ] && [ -d "${OLD_DIR}" ]; then mv "${OLD_DIR}" dist; fi
  rm -rf "${STAGE_DIR}" "${OLD_DIR}"
  if [ -n "${LOCK_DIR}" ]; then rmdir "${LOCK_DIR}" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

if command -v flock >/dev/null 2>&1; then
  exec 9>.deploy.lock
  flock 9
else
  waited=0
  until mkdir .deploy.lockdir 2>/dev/null; do
    if [ "${waited}" -ge 300 ]; then
      echo "Another deploy holds ${REMOTE_DIR}/.deploy.lockdir. Remove it if that deploy is gone." >&2
      exit 1
    fi
    waited=$((waited + 1))
    sleep 1
  done
  LOCK_DIR=.deploy.lockdir
fi

# An upload that was cut short must never become the live release.
verify_stage() {
  if [ ! -s "${STAGE_DIR}/index.html" ]; then
    echo "Staged release has no index.html" >&2
    exit 1
  fi
  for asset in $(grep -o '/assets/[^"]*' "${STAGE_DIR}/index.html"); do
    if [ ! -s "${STAGE_DIR}${asset}" ]; then
      echo "Staged release is missing ${asset}" >&2
      exit 1
    fi
  done
}

verify_stage
mkdir -p "${STAGE_DIR}/assets"
ls "${STAGE_DIR}/assets" > "${STAGE_DIR}/.release-assets.txt"
if [ -d dist/assets ]; then
  for file in dist/assets/*; do
    [ -f "$file" ] || continue
    name="${file##*/}"
    if [ -e "${STAGE_DIR}/assets/$name" ]; then continue; fi
    cp -p "$file" "${STAGE_DIR}/assets/$name"
    if [ ! -f release-assets.txt ] || grep -Fxq -- "$name" release-assets.txt; then
      touch "${STAGE_DIR}/assets/$name"
    fi
  done
  find "${STAGE_DIR}/assets" -type f -mtime +14 -delete
fi
verify_stage

mv "${STAGE_DIR}/.config/nginx.conf" nginx.conf
mv "${STAGE_DIR}/.config/docker-compose.yml" docker-compose.yml
rmdir "${STAGE_DIR}/.config"
if [ -d dist ]; then mv dist "${OLD_DIR}"; fi
mv "${STAGE_DIR}" dist
mv dist/.release-assets.txt release-assets.txt
# Uploads abandoned by runs that died before they reached this script
find . -maxdepth 1 -type d -name '.dist.stage.*' -mtime +1 -exec rm -rf {} +

# The running container keeps serving the old directory until it is recreated, so that directory is
# only removed afterwards, by `cleanup`.
# stdin carries this script and fd 9 the lock, so the child must inherit neither.
docker compose up -d --force-recreate </dev/null 9>&-

# /healthz answers 200 even without a release, so the application shell is checked as well.
base="http://127.0.0.1:${LOCAL_PORT}"
tries=0
until curl -fsS "${base}/healthz" >/dev/null && curl -fsS "${base}/" | grep -q '<div id="root">'; do
  tries=$((tries + 1))
  if [ "${tries}" -ge 15 ]; then
    echo "The deployed release does not serve the application at ${base}/" >&2
    exit 1
  fi
  sleep 1
done
REMOTE

echo "Deployed to ${HOST}:${REMOTE_DIR} (loopback 127.0.0.1:${LOCAL_PORT})"
