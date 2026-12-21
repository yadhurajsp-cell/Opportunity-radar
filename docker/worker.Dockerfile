# The background worker: discovery, AI enrichment, geocoding, notifications and the daily digest.
# Without this running, nothing is ever discovered or sent.
#
# Build from the repository root:
#   docker build -f docker/worker.Dockerfile -t radar-worker .

FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/adapters/package.json packages/adapters/
COPY packages/ai/package.json packages/ai/
COPY packages/catalog/package.json packages/catalog/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/mail/package.json packages/mail/
# The worker runs TypeScript through tsx, so it keeps its dependencies; the web
# app's are not installed here.
RUN pnpm install --frozen-lockfile --filter @radar/worker...

FROM base AS runtime
ENV NODE_ENV=production
RUN addgroup -S radar && adduser -S radar -G radar
COPY --from=deps --chown=radar:radar /app ./
COPY --chown=radar:radar packages ./packages
COPY --chown=radar:radar apps/worker ./apps/worker
USER radar
WORKDIR /app/apps/worker
# Started through the local tsx binary rather than pnpm: one less thing that has to exist,
# and no package manager writing to a home directory this user may not own.
CMD ["node_modules/.bin/tsx", "src/main.ts"]
