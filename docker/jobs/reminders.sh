#!/bin/sh
# Daily reminder run: asks the app to send today's reminders.
set -eu
: "${CRON_SECRET:?CRON_SECRET is required}"
URL="${APP_INTERNAL_URL:-http://app:3000}/api/cron/reminders"
echo "[reminders] $(date -u +%FT%TZ) POST $URL"
curl -fsS --max-time 300 -X POST -H "Authorization: Bearer $CRON_SECRET" "$URL"
echo
