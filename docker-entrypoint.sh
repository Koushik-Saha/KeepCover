#!/bin/sh
set -e

if [ "${SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "Applying database migrations…"
  # Retry: on a fresh server the database can take a few seconds to accept connections.
  n=0
  until prisma migrate deploy --schema=./prisma/schema.prisma; do
    n=$((n + 1))
    [ "$n" -ge 10 ] && { echo "Migrations failed after $n tries."; exit 1; }
    echo "Database not ready, retrying in 3s…"; sleep 3
  done
fi

case "${EMAIL_TRANSPORT:-resend}" in
  console|file) echo "WARNING: EMAIL_TRANSPORT=${EMAIL_TRANSPORT} — sign-in emails will NOT be delivered." ;;
  *) [ -n "${RESEND_API_KEY:-}" ] || echo "WARNING: RESEND_API_KEY is empty — sign-in emails will fail." ;;
esac

exec node server.js
