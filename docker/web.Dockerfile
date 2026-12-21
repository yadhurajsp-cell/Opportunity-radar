# The Next.js app. Multi-stage so the final image holds the built server and nothing else:
# no source, no build tools, no dev dependencies.
#
# Build from the repository root:
#   docker build -f docker/web.Dockerfile -t radar-web .

FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

# ---- dependencies -----------------------------------------------------------
# Only the manifests, so this layer is cached until a dependency actually changes.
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
RUN pnpm install --frozen-lockfile

# ---- build ------------------------------------------------------------------
FROM base AS build
COPY --from=deps /app ./
COPY . .
# Next needs these at build time only to satisfy env validation; the real values
# are supplied when the container runs. NEXT_PHASE keeps the deployment checks
# from firing against these placeholders.
ENV NEXT_TELEMETRY_DISABLED=1 \
    BUILD_STANDALONE=1 \
    NEXT_PHASE=phase-production-build \
    DATABASE_URL=postgres://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-build-time-placeholder \
    BETTER_AUTH_URL=http://localhost:3000
RUN pnpm --filter @radar/web build
# A single self-contained migration runner. The runtime image below has no pnpm and no
# TypeScript, so the migrator is bundled with its dependencies inlined. Same Drizzle
# migrator and same SQL files as `pnpm db:migrate`, so the two cannot drift.
RUN pnpm --filter @radar/db exec esbuild src/migrate-bundle.ts \
      --bundle --platform=node --format=esm --target=node22 --outfile=/migrate.mjs

# ---- runtime ----------------------------------------------------------------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Runs as a normal user, so a flaw in the app is not a flaw with root behind it.
RUN addgroup -S radar && adduser -S radar -G radar
COPY --from=build --chown=radar:radar /app/apps/web/.next/standalone ./
COPY --from=build --chown=radar:radar /app/apps/web/.next/static ./apps/web/.next/static
# No apps/web/public folder: the icon is generated from app/icon.svg into the build.
# If you add a public/ folder later, copy it here too.
# The migration runner and its SQL files, for the pre-deploy step: `node migrate.mjs`.
# Keeping them in this image ties a schema change to the code that needs it.
COPY --from=build --chown=radar:radar /migrate.mjs ./migrate.mjs
COPY --from=build --chown=radar:radar /app/packages/db/migrations ./migrations

USER radar
EXPOSE 3000
# Reports unhealthy when the database stops answering, not just when the process dies.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
