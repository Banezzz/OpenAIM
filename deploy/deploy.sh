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

# Built outside the repository, so that concurrent runs and local builds never share an output directory.
LOCAL_DIST="$(mktemp -d "${TMPDIR:-/tmp}/openaim-dist.XXXXXX")"
trap 'rm -rf "${LOCAL_DIST}"' EXIT
# `mktemp -d` creates a 0700 directory. The archive carries that mode to the server, where the nginx
# workers do not run as root and would answer 403 to every request.
chmod 755 "${LOCAL_DIST}"

cd "${ROOT_DIR}"
./node_modules/.bin/tsc -b
./node_modules/.bin/vite build --outDir "${LOCAL_DIST}" --emptyOutDir
chmod -R a+rX "${LOCAL_DIST}"
chmod 755 "${LOCAL_DIST}"

[ -s "${LOCAL_DIST}/index.html" ] || { echo "Build produced no index.html" >&2; exit 1; }
case "$(ls -ld "${LOCAL_DIST}")" in
  d??????r-x*) ;;
  *) echo "Build output root is not world-readable/traversable" >&2; exit 1 ;;
esac
case "$(ls -l "${LOCAL_DIST}/index.html")" in
  -??????r*) ;;
  *) echo "Built index.html is not world-readable" >&2; exit 1 ;;
esac
# Map packs are loaded on demand, so index.html does not reference them.
for pack_num in 1 2 3 4 5; do
  pack_found=0
  for file in "${LOCAL_DIST}/assets/preaim-pack-${pack_num}-"*.js; do
    if [ -s "${file}" ]; then pack_found=1; fi
  done
  [ "${pack_found}" -eq 1 ] || { echo "Build produced no map pack ${pack_num}" >&2; exit 1; }
done

ssh "${HOST}" "mkdir -p '${REMOTE_DIR}' && mkdir '${STAGE_DIR}'"
COPYFILE_DISABLE=1 tar -C "${LOCAL_DIST}" -cf - . \
  | ssh "${HOST}" "tar --warning=no-unknown-keyword -C '${STAGE_DIR}' -xf -"

ssh "${HOST}" "mkdir '${STAGE_DIR}/.config'"
scp -q "${SCRIPT_DIR}/nginx.conf" "${SCRIPT_DIR}/docker-compose.yml" "${HOST}:${STAGE_DIR}/.config/"

# Swap the release in, restart, and verify it, all under one lock. Superseded hashed chunks are kept
# for 14 days so tabs opened on an earlier release can still lazy-load them. The 14 days start when a
# chunk leaves the live release, not when it was built: release-assets.txt lists the live release's
# own chunks, and only those are re-stamped.
# The previous release stays on disk until the new one has passed its checks, and any earlier failure
# puts it back.
ssh "${HOST}" "sh -s -- '${REMOTE_DIR}' '${RUN_ID}' '${LOCAL_PORT}'" <<'REMOTE'
set -eu
REMOTE_DIR="$1"
RUN_ID="$2"
LOCAL_PORT="$3"
cd "${REMOTE_DIR}"
# Relative from here on, so that DEPLOY_DIR may be relative to the SSH home directory
STAGE_DIR=".dist.stage.${RUN_ID}"
OLD_DIR="dist.old.${RUN_ID}"
FAILED_DIR="dist.failed.${RUN_ID}"
BACKUP_CFG=".config.old.${RUN_ID}"
LOCK_DIR=""
CONFIG_SAVED=0
SWAPPED=0
# 1 from the moment a container may be running on top of this run's release
CANDIDATE_MOUNTED=0
DEPLOY_OK=0

# Puts back exactly the configuration files that existed before this run. The backup itself stays
# complete, because an operator needs it if the rollback cannot be finished.
restore_config() {
  for name in nginx.conf docker-compose.yml release-assets.txt; do
    if [ -f "${BACKUP_CFG}/${name}" ]; then
      cp -p "${BACKUP_CFG}/${name}" "${BACKUP_CFG}/.${name}"
      mv -f "${BACKUP_CFG}/.${name}" "${name}"
    else
      rm -f "${name}"
    fi
  done
}

# A container that was not recreated still has the previous directory mounted, whatever its name is.
# That directory must therefore be renamed back, never copied or emptied. The same holds for the
# failed release: its files may only be deleted once no container can be serving them.
# Returns non-zero when something was left on disk for the operator.
roll_back() {
  if [ -d "${OLD_DIR}" ]; then
    echo "Deploy failed, restoring the previous release" >&2
    if [ -d dist ]; then mv dist "${FAILED_DIR}"; fi
    if [ -e dist ] || ! mv "${OLD_DIR}" dist; then
      echo "Could not restore dist. See ${OLD_DIR} and ${BACKUP_CFG} in ${REMOTE_DIR}" >&2
      return 1
    fi
  elif [ "${SWAPPED}" -eq 1 ]; then
    # First deploy: there is no previous release to return to.
    return 0
  fi
  if [ "${CONFIG_SAVED}" -eq 1 ]; then restore_config; fi
  if [ "${SWAPPED}" -eq 1 ]; then
    # The container may already have been recreated on top of the failed release.
    if ! docker compose up -d --force-recreate </dev/null 9>&- >/dev/null 2>&1; then
      echo "Could not recreate the container for the previous release" >&2
      if [ "${CANDIDATE_MOUNTED}" -eq 1 ]; then
        echo "It still serves ${FAILED_DIR}. Run 'docker compose up -d --force-recreate' in ${REMOTE_DIR}, then delete ${FAILED_DIR} and ${BACKUP_CFG}" >&2
        return 1
      fi
    fi
  fi
  rm -rf "${FAILED_DIR}"
}

cleanup() {
  # A rollback must run to its end, even if a step fails or the connection drops.
  set +e
  trap '' HUP INT TERM PIPE
  rm -rf "${STAGE_DIR}"
  if [ "${DEPLOY_OK}" -eq 1 ]; then
    rm -rf "${OLD_DIR}" "${BACKUP_CFG}"
  elif roll_back; then
    rm -rf "${BACKUP_CFG}"
  fi
  if [ -n "${LOCK_DIR}" ]; then rmdir "${LOCK_DIR}" 2>/dev/null; fi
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
  # The nginx workers are neither the owner nor in the group of these files.
  case "$(ls -ld "${STAGE_DIR}")" in
    d??????r-x*) ;;
    *) echo "Staged release root is not world-readable/traversable" >&2; exit 1 ;;
  esac
  case "$(ls -l "${STAGE_DIR}/index.html")" in
    -??????r*) ;;
    *) echo "Staged index.html is not world-readable" >&2; exit 1 ;;
  esac
  for asset in $(grep -o '/assets/[^"'\''[:space:]>]*' "${STAGE_DIR}/index.html"); do
    if [ ! -s "${STAGE_DIR}${asset}" ]; then
      echo "Staged release is missing ${asset}" >&2
      exit 1
    fi
  done
  # Map packs are loaded on demand, so index.html does not reference them.
  for pack_num in 1 2 3 4 5; do
    pack_found=0
    for file in "${STAGE_DIR}/assets/preaim-pack-${pack_num}-"*.js; do
      if [ -s "${file}" ]; then pack_found=1; fi
    done
    if [ "${pack_found}" -eq 0 ]; then
      echo "Staged release is missing map pack ${pack_num}" >&2
      exit 1
    fi
  done
}

# Neither the archive nor the umask of the SSH user decides who may read the release.
chmod -R a+rX "${STAGE_DIR}"
chmod 755 "${STAGE_DIR}"
verify_stage
mkdir -p "${STAGE_DIR}/assets"
ls "${STAGE_DIR}/assets" > "${STAGE_DIR}/.release-assets.txt"
if [ -d dist/assets ]; then
  for file in dist/assets/*; do
    [ -f "$file" ] || continue
    name="${file##*/}"
    if [ -e "${STAGE_DIR}/assets/$name" ]; then continue; fi
    cp -p "$file" "${STAGE_DIR}/assets/$name"
    chmod a+r "${STAGE_DIR}/assets/$name"
    if [ ! -f release-assets.txt ] || grep -Fxq -- "$name" release-assets.txt; then
      touch "${STAGE_DIR}/assets/$name"
    fi
  done
  find "${STAGE_DIR}/assets" -type f -mtime +14 -delete
fi
verify_stage

mkdir "${BACKUP_CFG}"
for name in nginx.conf docker-compose.yml release-assets.txt; do
  if [ -f "${name}" ]; then cp -p "${name}" "${BACKUP_CFG}/${name}"; fi
done
CONFIG_SAVED=1

mv "${STAGE_DIR}/.config/nginx.conf" nginx.conf
mv "${STAGE_DIR}/.config/docker-compose.yml" docker-compose.yml
rmdir "${STAGE_DIR}/.config"
if [ -d dist ]; then mv dist "${OLD_DIR}"; fi
mv "${STAGE_DIR}" dist
SWAPPED=1
mv dist/.release-assets.txt release-assets.txt
# Uploads abandoned by runs that died before they reached this script
find . -maxdepth 1 -type d -name '.dist.stage.*' -mtime +1 -exec rm -rf {} +

# The running container keeps serving the old directory until it is recreated, so `cleanup` removes
# that directory only once the new release has passed the checks below.
# stdin carries this script and fd 9 the lock, so the child must inherit neither.
# The flag is set first: a run that is interrupted here cannot tell whether the container was replaced.
CANDIDATE_MOUNTED=1
if ! docker compose up -d --force-recreate </dev/null 9>&-; then
  CANDIDATE_MOUNTED=0
  exit 1
fi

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
DEPLOY_OK=1
REMOTE

echo "Deployed to ${HOST}:${REMOTE_DIR} (loopback 127.0.0.1:${LOCAL_PORT})"
