# syntax=docker/dockerfile:1
# KeepCover "jobs" container: daily database + uploads backup to S3-compatible
# storage (30-day rotation) and the daily reminder run. Same Postgres major
# version as the db service, so pg_dump/pg_restore always match.
FROM postgres:16-alpine
RUN apk add --no-cache rclone openssl curl tzdata
WORKDIR /jobs
COPY backup.sh restore.sh reminders.sh entrypoint.sh ./
RUN chmod 755 /jobs/*.sh && mkdir -p /backups
HEALTHCHECK --interval=1h --timeout=10s --start-period=10m --retries=1 CMD /jobs/entrypoint.sh health
ENTRYPOINT ["/jobs/entrypoint.sh"]
CMD ["cron"]
