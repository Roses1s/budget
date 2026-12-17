#!/usr/bin/env bash
# Atomic deploy script for tanyavanya.ru
# Usage:
#   bash infra/deploy.sh
#   DEPLOY_HOST=deploy@193.232.90.237 bash infra/deploy.sh
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
DEPLOY_HOST="${DEPLOY_HOST:-tanyavanya}"
KEEP_RELEASES="${KEEP_RELEASES:-5}"
RELEASE_ID="$(date -u +%Y%m%d-%H%M%S)"
REMOTE_RELEASES_DIR="/opt/tanyavanya/releases"
REMOTE_RELEASE_DIR="${REMOTE_RELEASES_DIR}/${RELEASE_ID}"

log() {
  printf '\n[deploy] %s\n' "$*"
}

die() {
  printf '\n[deploy][ERROR] %s\n' "$*" >&2
  exit 1
}

cd "$REPO_ROOT"

if ! command -v pnpm >/dev/null 2>&1; then
  die "pnpm not found locally. Enable via 'corepack enable' or install pnpm 10."
fi

if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
  log "1/5 Building shared, API, and web locally..."
  pnpm build
else
  log "1/5 Skipping build (SKIP_BUILD=1)..."
fi

log "2/5 Staging release artifacts (no local node_modules)..."
STAGE_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$STAGE_DIR"
}
trap cleanup EXIT

mkdir -p \
  "${STAGE_DIR}/web" \
  "${STAGE_DIR}/workspace/apps/api" \
  "${STAGE_DIR}/workspace/apps/web" \
  "${STAGE_DIR}/workspace/packages/shared" \
  "${STAGE_DIR}/workspace/e2e"

cp -R "${REPO_ROOT}/apps/web/dist/." "${STAGE_DIR}/web/"

cp "${REPO_ROOT}/package.json" "${STAGE_DIR}/workspace/"
cp "${REPO_ROOT}/pnpm-workspace.yaml" "${STAGE_DIR}/workspace/"
cp "${REPO_ROOT}/pnpm-lock.yaml" "${STAGE_DIR}/workspace/"
cp "${REPO_ROOT}/apps/web/package.json" "${STAGE_DIR}/workspace/apps/web/"
cp "${REPO_ROOT}/e2e/package.json" "${STAGE_DIR}/workspace/e2e/"

cp "${REPO_ROOT}/packages/shared/package.json" "${STAGE_DIR}/workspace/packages/shared/"
cp -R "${REPO_ROOT}/packages/shared/dist" "${STAGE_DIR}/workspace/packages/shared/dist"

cp "${REPO_ROOT}/apps/api/package.json" "${STAGE_DIR}/workspace/apps/api/"
cp -R "${REPO_ROOT}/apps/api/dist" "${STAGE_DIR}/workspace/apps/api/dist"
if [[ -d "${REPO_ROOT}/apps/api/drizzle" ]]; then
  cp -R "${REPO_ROOT}/apps/api/drizzle" "${STAGE_DIR}/workspace/apps/api/drizzle"
fi

log "3/5 Uploading release ${RELEASE_ID} to ${DEPLOY_HOST}:${REMOTE_RELEASE_DIR}..."
ssh "$DEPLOY_HOST" "mkdir -p '${REMOTE_RELEASE_DIR}'"

if command -v rsync >/dev/null 2>&1; then
  rsync -az --delete "${STAGE_DIR}/" "${DEPLOY_HOST}:${REMOTE_RELEASE_DIR}/"
else
  log "rsync not found locally — falling back to tar over SSH..."
  tar -C "${STAGE_DIR}" -czf - . | ssh "$DEPLOY_HOST" "tar -C '${REMOTE_RELEASE_DIR}' -xzf -"
fi

log "4/5 Installing prod dependencies natively on server, running migrations, and switching release..."
ssh "$DEPLOY_HOST" bash -s -- "$REMOTE_RELEASES_DIR" "$REMOTE_RELEASE_DIR" "$KEEP_RELEASES" <<'REMOTE_EOF'
set -euo pipefail

RELEASES_DIR="$1"
RELEASE_DIR="$2"
KEEP_RELEASES="$3"
CURRENT_LINK="${RELEASES_DIR}/current"

PREV_TARGET=""
if [[ -L "$CURRENT_LINK" ]]; then
  PREV_TARGET="$(readlink -f "$CURRENT_LINK")"
fi

DEPLOY_SWITCHED=0
DEPLOY_SUCCEEDED=0

cleanup_on_exit() {
  if [[ "$DEPLOY_SUCCEEDED" -eq 1 ]]; then
    return 0
  fi
  # Remove half-built release directory when failing before switching `current`
  if [[ "$DEPLOY_SWITCHED" -eq 0 && -n "$RELEASE_DIR" && -d "$RELEASE_DIR" && "$RELEASE_DIR" != "$PREV_TARGET" ]]; then
    echo "[remote] Removing incomplete release ${RELEASE_DIR}..." >&2
    rm -rf -- "$RELEASE_DIR" || true
  fi
}
trap cleanup_on_exit EXIT

rollback() {
  echo "[remote][ERROR] Deployment failed — rolling back..." >&2
  if [[ -n "$PREV_TARGET" && -d "$PREV_TARGET" ]]; then
    ln -sfn "$PREV_TARGET" "$CURRENT_LINK"
    sudo systemctl restart tanyavanya || true
    for j in $(seq 1 15); do
      if curl -fsS --max-time 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
        echo "[remote] Rollback health check passed." >&2
        break
      fi
      sleep 1
    done
    if [[ "$RELEASE_DIR" != "$PREV_TARGET" && -d "$RELEASE_DIR" ]]; then
      echo "[remote] Removing failed release ${RELEASE_DIR}..." >&2
      rm -rf -- "$RELEASE_DIR" || true
    fi
    echo "[remote] Rolled back to ${PREV_TARGET}." >&2
  else
    echo "[remote][WARN] No previous release found to roll back to." >&2
  fi
  exit 1
}

echo "[remote] Installing production dependencies (native build for server OS)..."
cd "${RELEASE_DIR}/workspace"
if [[ -d /usr/local/lib/nodejs/current/include/node ]]; then
  npm_config_nodedir=/usr/local/lib/nodejs/current /usr/local/bin/pnpm --filter @budget/api... install --prod --frozen-lockfile
else
  /usr/local/bin/pnpm --filter @budget/api... install --prod --frozen-lockfile
fi

ln -sfn "${RELEASE_DIR}/workspace/apps/api" "${RELEASE_DIR}/api"
chmod -R a+rX "${RELEASE_DIR}"

# Optional pre-deploy DB backup before running migrations (if permitted by sudoers).
# Note: /opt/tanyavanya/backup.sh is installed by setup.sh (not overwritten by deploy.sh),
# and older sudoers configs may not grant NOPASSWD for it — warn without failing the deploy
# when sudo denies permission, but surface output and abort if backup.sh itself fails.
if [[ -x /opt/tanyavanya/backup.sh ]]; then
  BACKUP_RC=0
  BACKUP_OUT="$(LC_ALL=C sudo -n -u budget /opt/tanyavanya/backup.sh 2>&1)" || BACKUP_RC=$?
  if [[ "$BACKUP_RC" -eq 0 ]]; then
    echo "[remote] ${BACKUP_OUT:-Created pre-deploy SQLite backup.}"
  elif grep -qiE '(sudo:.*(password is required|interactive authentication is required|not allowed|may not run|permission denied|authentication failed)|sorry, user .* is not allowed|may not run|not in the sudoers)' <<< "$BACKUP_OUT"; then
    echo "[remote][WARN] Pre-deploy backup skipped: 'deploy' lacks NOPASSWD sudo for /opt/tanyavanya/backup.sh. Update /etc/sudoers.d/deploy-tanyavanya." >&2
  else
    echo "[remote][ERROR] Pre-deploy backup failed (exit ${BACKUP_RC}):" >&2
    printf '%s\n' "$BACKUP_OUT" >&2
    rm -rf -- "$RELEASE_DIR"
    exit 1
  fi
else
  echo "[remote][WARN] /opt/tanyavanya/backup.sh is missing or not executable — skipping pre-deploy backup." >&2
fi

echo "[remote] Switching current symlink -> ${RELEASE_DIR}..."
ln -sfn "${RELEASE_DIR}" "${CURRENT_LINK}"
DEPLOY_SWITCHED=1

if [[ -x /opt/tanyavanya/run-migrate.sh ]]; then
  echo "[remote] Running database migrations..."
  if ! sudo -u budget /opt/tanyavanya/run-migrate.sh; then
    rollback
  fi
fi

echo "[remote] Restarting tanyavanya.service..."
if ! sudo systemctl restart tanyavanya; then
  rollback
fi

echo "[remote] Checking http://127.0.0.1:3000/api/health..."
HEALTH_OK=0
for i in $(seq 1 20); do
  if curl -fsS --max-time 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [[ "$HEALTH_OK" -ne 1 ]]; then
  echo "[remote][ERROR] /api/health did not become healthy in time!" >&2
  sudo systemctl status tanyavanya --no-pager || true
  rollback
fi

DEPLOY_SUCCEEDED=1
echo "[remote] Health OK: $(curl -fsS --max-time 5 http://127.0.0.1:3000/api/health)"

# Prune old timestamped releases (keep latest KEEP_RELEASES; never touch 'current' or 'initial')
mapfile -t OLD_RELEASES < <(
  find "$RELEASES_DIR" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended -regex '.*/[0-9]{8}-[0-9]{6}$' \
    | sort -r \
    | tail -n +"$((KEEP_RELEASES + 1))"
)
for OLD in "${OLD_RELEASES[@]}"; do
  if [[ "$OLD" != "$RELEASE_DIR" && "$OLD" != "$PREV_TARGET" ]]; then
    rm -rf -- "$OLD"
  fi
done
REMOTE_EOF

log "5/5 Verifying public HTTPS endpoint..."
PUBLIC_HEALTH=""
for attempt in $(seq 1 6); do
  if PUBLIC_HEALTH="$(curl -fsS --max-time 10 https://tanyavanya.ru/api/health 2>/dev/null)" && [[ -n "$PUBLIC_HEALTH" ]]; then
    break
  fi
  echo "Public health check attempt ${attempt}/6 failed, retrying in 2s..." >&2
  sleep 2
done
if [[ -z "$PUBLIC_HEALTH" ]]; then
  echo "[ERROR] Public https://tanyavanya.ru/api/health did not respond after 6 attempts." >&2
  exit 1
fi
printf '%s\n' "$PUBLIC_HEALTH"
log "Deploy ${RELEASE_ID} succeeded!"
