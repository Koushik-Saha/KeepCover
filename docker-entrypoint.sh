#!/bin/sh
set -e

if [ "${SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "Applying database migrations…"
  prisma migrate deploy --schema=./prisma/schema.prisma
fi

if [ "${EMAIL_TRANSPORT:-resend}" = "console" ]; then
  echo "WARNING: EMAIL_TRANSPORT=console — sign-in emails will NOT be delivered."
fi

exec node server.js
