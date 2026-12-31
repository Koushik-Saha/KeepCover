#!/bin/sh
# Starts cron with the backup and reminder schedules.
#   cron     (default) run on schedule
#   backup   run one backup now and exit
#   restore  see restore.sh
#   health   exit 1 if the last successful backup is older than 26 hours
set -eu

case "${1:-cron}" in
  backup) exec /jobs/backup.sh ;;
  restore) shift; exec /jobs/restore.sh "$@" ;;
  reminders) exec /jobs/reminders.sh ;;
  health)
    # Healthy if a backup succeeded in the last 26 hours (or the container
    # started less than 26 hours ago and the first one hasn't run yet).
    last=$(cat /backups/last-success 2>/dev/null || cat /backups/started 2>/dev/null || echo 0)
    [ $(( $(date +%s) - last )) -lt 93600 ]
    exit $?
    ;;
  cron) ;;
  *) exec "$@" ;;
esac

# Cron jobs don't inherit the container's environment: save it for them (owner-only).
umask 077
export -p > /jobs/env.sh
date +%s > /backups/started

BACKUP_SCHEDULE="${BACKUP_SCHEDULE:-0 3 * * *}"
REMINDER_SCHEDULE="${REMINDER_SCHEDULE:-0 10 * * *}"
mkdir -p /etc/crontabs
{
  echo "$BACKUP_SCHEDULE . /jobs/env.sh && /jobs/backup.sh >> /proc/1/fd/1 2>&1"
  if [ "${REMINDERS_ENABLED:-true}" = "true" ]; then
    echo "$REMINDER_SCHEDULE . /jobs/env.sh && /jobs/reminders.sh >> /proc/1/fd/1 2>&1"
  fi
} > /etc/crontabs/root

echo "[jobs] timezone ${TZ:-UTC}; backup '$BACKUP_SCHEDULE'; reminders '${REMINDERS_ENABLED:-true}' '$REMINDER_SCHEDULE'"
if [ "${BACKUP_ON_START:-false}" = "true" ]; then /jobs/backup.sh || true; fi
exec crond -f -l 6 -c /etc/crontabs
