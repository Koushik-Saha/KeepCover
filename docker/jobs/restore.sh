#!/bin/sh
# Restore a backup made by backup.sh. DESTRUCTIVE: replaces the database
# contents and the uploads folder. Stop the app first.
#
#   restore.sh --list                         show local and S3 backups
#   restore.sh <file-or-name> --yes           restore (local /backups file, or a name on S3)
set -eu
export RCLONE_CONFIG=/dev/null # remote is configured by env vars only
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"
UPLOADS="${UPLOAD_DIR:-/uploads}"
PREFIX="${S3_PREFIX:-keepcover}"

if [ -n "${S3_BUCKET:-}" ]; then
  export RCLONE_CONFIG_S3_TYPE=s3 RCLONE_CONFIG_S3_PROVIDER="${S3_PROVIDER:-Other}" RCLONE_CONFIG_S3_ENDPOINT="${S3_ENDPOINT:-}" \
    RCLONE_CONFIG_S3_REGION="${S3_REGION:-auto}" RCLONE_CONFIG_S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:-}" \
    RCLONE_CONFIG_S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:-}" RCLONE_CONFIG_S3_FORCE_PATH_STYLE="${S3_FORCE_PATH_STYLE:-true}"
fi

if [ "${1:-}" = "--list" ] || [ -z "${1:-}" ]; then
  echo "Local (/backups):"; ls -1t /backups/keepcover-*.tar.enc 2>/dev/null | xargs -n1 basename 2>/dev/null || echo "  (none)"
  if [ -n "${S3_BUCKET:-}" ]; then echo "S3 (s3://$S3_BUCKET/$PREFIX):"; rclone lsf "s3:$S3_BUCKET/$PREFIX/" --include "keepcover-*.tar.enc" | sort -r; fi
  exit 0
fi
[ "${2:-}" = "--yes" ] || { echo "This REPLACES all data. Re-run with --yes to confirm."; exit 2; }
: "${DATABASE_URL:?DATABASE_URL is required}"

WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
SRC="$1"
if [ -f "$SRC" ]; then cp "$SRC" "$WORK/b.enc"
elif [ -f "/backups/$SRC" ]; then cp "/backups/$SRC" "$WORK/b.enc"
else rclone copyto "s3:$S3_BUCKET/$PREFIX/$SRC" "$WORK/b.enc"; fi

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$WORK/b.enc" | tar -C "$WORK" -xf -
echo "[restore] database"
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --dbname="$DATABASE_URL" "$WORK/db.dump"
if [ -f "$WORK/uploads.tgz" ]; then
  echo "[restore] uploads"
  find "$UPLOADS" -mindepth 1 -delete 2>/dev/null || true
  tar -C "$UPLOADS" -xzf "$WORK/uploads.tgz"
fi
echo "[restore] done. Start the app again."
