# syntax=docker/dockerfile:1-labs
# Production all-in-one image — multi-stage, non-root.
#
# One container runs the whole app: nginx fronts it on :5000, routing /api/* to
# the NestJS backend (127.0.0.1:3000, /api prefix stripped), /uploads/* to the
# uploads volume, and everything else to the Next.js frontend prod server
# (127.0.0.1:4200). The three processes are spawned by docker/entrypoint.sh
# (plain bash `&` + `wait -n` + signal trap — deliberately no PM2; if any
# process dies the entrypoint exits and the orchestrator restarts the
# container). This matches the contract of the root docker-compose.yaml, which
# publishes 4007:5000 and points the browser at NEXT_PUBLIC_BACKEND_URL
# http://localhost:4007/api.
#
# Differs from docker/Dockerfile.dev (which bundled devDeps + ran nginx + PM2 as
# root): this builds in a throwaway stage, installs production dependencies separately, and the
# runtime stage runs as an unprivileged user.
#
# Build:  docker build -f Dockerfile -t postmill-app .
# Run:    docker run -p 4007:5000 --env-file .env postmill-app
# (docker/Containerfile.render remains the separate Podman video-render worker.)

# ---------- builder ----------
ARG ARTIFACTS=builder
FROM node:24.24.0-bookworm-slim AS deps

# Toolchain for native modules (canvas, sharp, bcrypt) compiled during install.
RUN apt-get update && apt-get install -y --no-install-recommends \
    g++ \
    make \
    python3-pip \
    bash \
    ca-certificates \
&& rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_DOWNLOAD=1
RUN corepack enable && corepack prepare pnpm@10.34.4 --activate

WORKDIR /app
COPY --parents package.json .npmrc pnpm-lock.yaml pnpm-workspace.yaml apps/*/package.json libraries/*/package.json libraries/providers/*/package.json apps/frontend/scripts/fetch-gtm.mjs libraries/nestjs-libraries/src/database/prisma/schema.prisma ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
# The frontend bakes NEXT_PUBLIC_BACKEND_URL at build time (client chunks AND
# the CSP connect-src in .next/routes-manifest.json; the CSP guard in
# apps/frontend/next.config.ts fails the build without it). For an
# install-agnostic image we build with a placeholder absolute URL that survives
# minification byte-identical; docker/entrypoint.sh seds the real runtime value
# across .next/ on container start.
ENV NEXT_PUBLIC_BACKEND_URL=https://backend-url-not-set.postmill.invalid/api
ARG NEXT_PUBLIC_ORGANICAT_BR=true
ENV NEXT_PUBLIC_ORGANICAT_BR=$NEXT_PUBLIC_ORGANICAT_BR
# Shared source changes invalidate both targets. Each app keeps its own cache.
COPY --exclude=apps/backend --exclude=apps/frontend --exclude=tools/deploy/organicat --exclude=Dockerfile . /app
FROM deps AS backend
COPY apps/backend apps/backend
RUN pnpm --filter ./apps/backend run build

FROM deps AS builder
COPY apps/frontend apps/frontend
RUN --mount=type=cache,id=next-cache,target=/app/apps/frontend/.next/cache \
    NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter ./apps/frontend run build \
 && bash tools/deploy/trim-standalone.sh
COPY --from=backend /app/apps/backend/dist /app/apps/backend/dist

# CI supplies precompiled artifacts via a named context.
FROM ${ARTIFACTS} AS compiled

# ---------- runtime ----------
FROM node:24.24.0-bookworm-slim AS runtime

# build-containers.yml passes --build-arg NEXT_PUBLIC_VERSION=<git tag>. Without this
# ARG/ENV pair Docker accepted the flag and discarded it, so the released image carried
# no version at all. Consumed by the Swagger document (served at /docs).
RUN apt-get update && apt-get install -y --no-install-recommends \
    nginx \
    chromium \
    ffmpeg \
    fonts-liberation \
    fonts-dejavu-core \
    libcairo2 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libjpeg62-turbo \
    libgif7 \
    librsvg2-2 \
    ca-certificates \
    curl \
&& rm -rf /var/lib/apt/lists/*

# Distro Chromium for puppeteer (no bundled download); matches docker/Containerfile.render.
ENV PUPPETEER_SKIP_DOWNLOAD=1
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV NODE_ENV=production
ENV TZ=UTC
# Backend listen port (internal — only nginx's :5000 is published).
ENV PORT=3000

# Unprivileged user — the processes must not run as root.
RUN addgroup --system app \
 && adduser --system --ingroup app --home /app --shell /usr/sbin/nologin app

# Upload/config mount points must exist in the image owned by `app`: a fresh
# named volume inherits the image directory's ownership, otherwise Docker
# creates it root-owned and the unprivileged app user cannot mkdir/write
# (observed live: saveProviderPage 500 on /uploads). Existing volumes keep
# their ownership — chown those once on the host if created before this.
RUN mkdir -p /uploads /config && chown app:app /uploads /config

WORKDIR /app
# Clean production install with the actual hoisted workspace settings.
# Keep the dependency layer independent of source files and commit metadata.
COPY --parents package.json .npmrc pnpm-lock.yaml pnpm-workspace.yaml apps/*/package.json libraries/*/package.json libraries/providers/*/package.json apps/frontend/scripts/fetch-gtm.mjs libraries/nestjs-libraries/src/database/prisma/schema.prisma ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    --mount=type=cache,target=/root/.cache/node \
    corepack enable && pnpm install --prod --frozen-lockfile \
 && test -x node_modules/.bin/prisma \
 && node -e "require('next'); require('@prisma/client')" \
 && find node_modules -type f \( -name '*.js.map' -o -name '*.mjs.map' -o -name '*.cjs.map' -o -name '*.d.ts.map' \) -delete \
 && du -sh node_modules
COPY --from=compiled --chown=app:app /app/apps/backend/dist /app/apps/backend/dist
COPY --from=compiled --chown=app:app /app/apps/frontend/.next/standalone /app/apps/frontend/.next/standalone
COPY --from=compiled --chown=app:app /app/apps/frontend/.next/static /app/apps/frontend/.next/standalone/apps/frontend/.next/static
COPY --from=compiled --chown=app:app /app/apps/frontend/public /app/apps/frontend/.next/standalone/apps/frontend/public
COPY --from=compiled --chown=app:app /app/libraries/nestjs-libraries/src/database/prisma /app/libraries/nestjs-libraries/src/database/prisma
COPY --from=compiled --chown=app:app /app/tools/db /app/tools/db
COPY --from=compiled --chown=app:app /app/docker /app/docker
COPY --from=compiled --chown=app:app /app/package.json /app/version.txt /app/

ARG NEXT_PUBLIC_VERSION
ENV NEXT_PUBLIC_VERSION=$NEXT_PUBLIC_VERSION
ARG NEXT_PUBLIC_ORGANICAT_BR=true
ENV NEXT_PUBLIC_ORGANICAT_BR=$NEXT_PUBLIC_ORGANICAT_BR
USER app

EXPOSE 5000

# Liveness probe goes through nginx to the backend's /health/live (G2) — it fails
# if either nginx or the backend is down. The frontend is covered indirectly:
# its death kills the entrypoint (wait -n) and restarts the container.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD curl -fsS http://127.0.0.1:5000/api/health/live || exit 1

# Path note: `pnpm run build:backend` runs `nest build` inside apps/backend, whose
# tsconfig.build.json sets outDir "./dist" — so the compiled entrypoint lands at
# apps/backend/dist/apps/backend/src/main.js, NOT at a repo-root dist/. (The root
# dist/ is excluded from the build context by .dockerignore and holds only out-tsc.)
# This is the same path .github/workflows/boot-guard.yml executes.
ENTRYPOINT ["bash", "/app/docker/entrypoint.sh"]
