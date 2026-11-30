# One image recipe, two targets:
#   web    → Next.js standalone server (Coolify app with a domain)
#   worker → order engine, indexer and jobs (Coolify app without a domain)

FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat && corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Public values are frozen into the client bundle at build time (Coolify build variables).
ARG NEXT_PUBLIC_APP_ENV
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_TELEGRAM_BOT
ARG NEXT_PUBLIC_REOWN_PROJECT_ID
ARG NEXT_PUBLIC_PRIVY_APP_ID
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build && pnpm build:worker

FROM base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Wraps server.js so a deploy drains the old container instead of refusing requests (see the file).
COPY --from=build --chown=node:node /app/scripts/server-entry.cjs ./server-entry.cjs
USER node
EXPOSE 3000
# Coolify's own probe replaces this one; keep its interval × retries short (2 s × 3) so a draining container
# leaves Traefik's routing within seconds. server-entry.cjs counts the same 3 failures.
HEALTHCHECK --interval=2s --timeout=3s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "server-entry.cjs"]

FROM base AS worker
ENV NODE_ENV=production TODOKU_PROCESS=todoku-worker MIGRATIONS_DIR=/app/drizzle
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/drizzle ./drizzle
USER node
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s --retries=3 \
  CMD node dist/healthcheck.mjs || exit 1
CMD ["node", "dist/worker.mjs"]
