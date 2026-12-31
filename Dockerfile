# syntax=docker/dockerfile:1
# KeepCover production image: Next.js standalone server + Prisma migrations.
# Multi-stage: deps → build → small runtime image (non-root, no dev tools).
# Builds on amd64 and arm64 (Oracle Cloud Ampere A1).

ARG NODE_VERSION=20-bookworm-slim

FROM node:${NODE_VERSION} AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- 1. dependencies (cached until package files change) ----
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# ---- 2. build ----
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Icons are generated (repo stays text-only), then Prisma client + Next build.
RUN node scripts/generate-icons.mjs && npx prisma generate && npx next build

# ---- 3. runtime ----
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/app/uploads

# Prisma CLI, same version as the app (read from package.json), to run migrations at start.
COPY package.json /tmp/package.json
RUN npm install -g "prisma@$(node -p "require('/tmp/package.json').devDependencies.prisma")" --no-audit --no-fund \
 && npm cache clean --force && rm /tmp/package.json

RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --chown=nextjs:nodejs docker-entrypoint.sh ./docker-entrypoint.sh

RUN mkdir -p /app/uploads && chown nextjs:nodejs /app/uploads && chmod 700 /app/uploads && chmod +x /app/docker-entrypoint.sh
VOLUME ["/app/uploads"]

USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["./docker-entrypoint.sh"]
