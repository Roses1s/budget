#!/usr/bin/env bash
set -euo pipefail

DB_PATH="${DATABASE_PATH:-/opt/tanyavanya/data/budget.db}"
BACKUP_DIR="${BACKUP_DIR:-/opt/tanyavanya/backups}"
RETENTION_COUNT="${RETENTION_COUNT:-14}"

if [[ ! -f "$DB_PATH" ]]; then
  echo "[backup] Database file not found at $DB_PATH — skipping."
  exit 0
fi

mkdir -p "$BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
TMP_SQLITE="$(mktemp "${BACKUP_DIR}/.budget-${TIMESTAMP}.XXXXXX.sqlite")"
FINAL_GZ="${BACKUP_DIR}/budget-${TIMESTAMP}.sqlite.gz"

cleanup() {
  rm -f "$TMP_SQLITE" "${TMP_SQLITE}.gz"
}
trap cleanup EXIT

# Online consistent SQLite backup (safe in WAL mode)
sqlite3 "$DB_PATH" ".timeout 5000" ".backup '${TMP_SQLITE}'"

# Verify backup integrity before compressing and rotating older healthy copies
INTEGRITY="$(sqlite3 "$TMP_SQLITE" "PRAGMA integrity_check;")"
if [[ "$INTEGRITY" != "ok" ]]; then
  echo "[backup][ERROR] SQLite integrity_check failed: ${INTEGRITY}" >&2
  exit 1
fi

gzip -9 -c "$TMP_SQLITE" > "${TMP_SQLITE}.gz"
chmod 640 "${TMP_SQLITE}.gz"
mv -f "${TMP_SQLITE}.gz" "$FINAL_GZ"

# Keep only the latest RETENTION_COUNT backups
mapfile -t BACKUPS < <(ls -1t "${BACKUP_DIR}"/budget-*.sqlite.gz 2>/dev/null || true)
if (( ${#BACKUPS[@]} > RETENTION_COUNT )); then
  for OLD in "${BACKUPS[@]:RETENTION_COUNT}"; do
    rm -f -- "$OLD"
  done
fi

echo "[backup] Created ${FINAL_GZ} (keeping latest ${RETENTION_COUNT} copies)."
