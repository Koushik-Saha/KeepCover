#!/bin/sh
# Daily backup: pg_dump (custom format) + the uploads folder, packed into one
# file and ENCRYPTED (AES-256, passphrase from BACKUP_PASSPHRASE), then:
#   - kept in /backups for BACKUP_LOCAL_DAYS days (default 7)
#   - uploaded to S3-compatible storage (if S3_BUCKET is set) and old copies
#     deleted after BACKUP_RETENTION_DAYS days (default 30)
# Works with Oracle Cloud Object Storage, Cloudflare R2, Backblaze B2, MinIO...
set -eu
export RCLONE_CONFIG=/dev/null # remote is configured by env vars only

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required (backups hold personal data and are always encrypted)}"
RETENTION="${BACKUP_RETENTION_DAYS:-30}"
LOCAL_DAYS="${BACKUP_LOCAL_DAYS:-7}"
UPLOADS="${UPLOAD_DIR:-/uploads}"
PREFIX="${S3_PREFIX:-keepcover}"
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
NAME="keepcover-${STAMP}.tar.enc"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

log() { echo "[backup] $(date -u +%H:%M:%S) $*"; }

log "dumping database"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$WORK/db.dump"
pg_restore --list "$WORK/db.dump" > /dev/null # fails if the dump is unreadable

if [ "${BACKUP_UPLOADS:-true}" = "true" ] && [ -d "$UPLOADS" ]; then
  log "packing uploads"
  tar -C "$UPLOADS" -czf "$WORK/uploads.tgz" .
fi

log "encrypting"
( cd "$WORK" && tar -cf - db.dump $( [ -f uploads.tgz ] && echo uploads.tgz ) ) |
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "/backups/$NAME"
SIZE="$(wc -c < "/backups/$NAME" | tr -d ' ')"
log "created $NAME ($SIZE bytes)"

if [ -n "${S3_BUCKET:-}" ]; then
  export RCLONE_CONFIG_S3_TYPE=s3
  export RCLONE_CONFIG_S3_PROVIDER="${S3_PROVIDER:-Other}"
  export RCLONE_CONFIG_S3_ENDPOINT="${S3_ENDPOINT:?S3_ENDPOINT is required with S3_BUCKET}"
  export RCLONE_CONFIG_S3_REGION="${S3_REGION:-auto}"
  export RCLONE_CONFIG_S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID:?S3_ACCESS_KEY_ID is required}"
  export RCLONE_CONFIG_S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY:?S3_SECRET_ACCESS_KEY is required}"
  export RCLONE_CONFIG_S3_FORCE_PATH_STYLE="${S3_FORCE_PATH_STYLE:-true}"
  export RCLONE_CONFIG_S3_NO_CHECK_BUCKET=true
  log "uploading to s3://$S3_BUCKET/$PREFIX/"
  rclone copyto "/backups/$NAME" "s3:$S3_BUCKET/$PREFIX/$NAME" --s3-no-check-bucket
  REMOTE_SIZE="$(rclone size --json "s3:$S3_BUCKET/$PREFIX/$NAME" | sed -E 's/.*"bytes":([0-9]+).*/\1/')"
  [ "$REMOTE_SIZE" = "$SIZE" ] || { log "ERROR: uploaded size $REMOTE_SIZE != $SIZE"; exit 1; }
  # Cut-off is 2 hours short of RETENTION days, so the nightly run removes a
  # backup on day RETENTION rather than the night after. This keeps the privacy
  # promise "deleted data leaves backups within 30 days" (RETENTION=30).
  log "deleting remote backups older than ${RETENTION} days"
  rclone delete "s3:$S3_BUCKET/$PREFIX/" --min-age "$(( RETENTION * 24 - 2 ))h" --include "keepcover-*.tar.enc"
else
  log "WARNING: S3_BUCKET not set — backup kept on this server only (/backups)."
fi

find /backups -name 'keepcover-*.tar.enc' -mtime +"$LOCAL_DAYS" -delete
date +%s > /backups/last-success
log "done"
