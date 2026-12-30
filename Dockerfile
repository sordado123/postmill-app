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
# root): this builds in a throwaway stage, prunes dev dependencies, and the
# runtime stage runs as an unprivileged user.
#
# Build:  docker build -f Dockerfile -t postmill-app .
# Run:    docker run -p 4007:5000 --env-file .env postmill-app
# (docker/Containerfile.render remains the separate Podman video-render worker.)

# ---------- builder ----------
FROM node:24.24.0-bookworm-slim AS builder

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
# Cache-friendly: fetch all packages from the lockfile first (layer keyed only
# by lockfile+workspace config), then copy source and install offline.
# Code-only commits reuse the fetch layer instead of reinstalling everything.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm fetch --frozen-lockfile
COPY . /app

RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --prefer-offline --frozen-lockfile

# The frontend bakes NEXT_PUBLIC_BACKEND_URL at build time (client chunks AND
# the CSP connect-src in .next/routes-manifest.json; the CSP guard in
# apps/frontend/next.config.ts fails the build without it). For an
# install-agnostic image we build with a placeholder absolute URL that survives
# minification byte-identical; docker/entrypoint.sh seds the real runtime value
# across .next/ on container start.
ENV NEXT_PUBLIC_BACKEND_URL=https://backend-url-not-set.postmill.invalid/api
ARG NEXT_PUBLIC_ORGANICAT_BR=true
ENV NEXT_PUBLIC_ORGANICAT_BR=$NEXT_PUBLIC_ORGANICAT_BR
RUN --mount=type=cache,id=next-cache,target=/app/apps/frontend/.next/cache \
    NODE_OPTIONS="--max-old-space-size=6144" pnpm run build

# Drop devDependencies so only production deps ship in the runtime stage. Native modules
# stay compiled; pruning only removes extraneous (dev) packages. CI=true: without a TTY
# pnpm aborts the modules-dir purge (ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY).
# The frontend's prod server is `next start`; `next` is a production dependency of
# apps/frontend, so it survives this prune (at the root /app/node_modules — the prune
# empties per-workspace node_modules, so the entrypoint calls /app/node_modules/.bin/next).
# The prune MUST mount the same pnpm store cache as fetch/install: without it
# pnpm silently keeps every devDependency (observed 2026-12-30: 6.45GB -> 13.2GB).
# The guard fails the build if a known root devDependency survives the prune.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    CI=true pnpm prune --prod \
 && test -z "$(find node_modules/.pnpm -maxdepth 1 -name '@swc+core@*' -print -quit)" \
 && test -z "$(find node_modules/.pnpm -maxdepth 1 -name 'eslint@*' -print -quit)" \
 && du -sh node_modules apps/frontend/.next/standalone
RUN find apps/frontend/.next/standalone -name node_modules \( -type d -o -type l \) -prune \
      -exec rm -rf {} + \
 && test -f apps/frontend/.next/standalone/apps/frontend/server.js \
 && du -sh apps/frontend/.next/standalone

# ---------- runtime ----------
FROM node:24.24.0-bookworm-slim AS runtime

# build-containers.yml passes --build-arg NEXT_PUBLIC_VERSION=<git tag>. Without this
# ARG/ENV pair Docker accepted the flag and discarded it, so the released image carried
# no version at all. Consumed by the Swagger document (served at /docs).
ARG NEXT_PUBLIC_VERSION
ENV NEXT_PUBLIC_VERSION=$NEXT_PUBLIC_VERSION
ARG NEXT_PUBLIC_ORGANICAT_BR=true
ENV NEXT_PUBLIC_ORGANICAT_BR=$NEXT_PUBLIC_ORGANICAT_BR

# Runtime shared libraries: nginx (front proxy), chromium + ffmpeg (in-process video
# renderer when Podman is off), fonts, and the native libs canvas links against.
# No build toolchain here.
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
# Slim runtime: pruned prod node_modules + compiled backend dist (workspace
# packages are compiled into dist/libraries; provider bare imports resolve
# there via register-provider-paths) + Next standalone + prisma schema/
# migrations + migrate tool + docker scripts. No source tree.
COPY --from=builder --chown=app:app /app/node_modules /app/node_modules
COPY --from=builder --chown=app:app /app/apps/backend/dist /app/apps/backend/dist
COPY --from=builder --chown=app:app /app/apps/frontend/.next/standalone /app/apps/frontend/.next/standalone
COPY --from=builder --chown=app:app /app/apps/frontend/.next/static /app/apps/frontend/.next/standalone/apps/frontend/.next/static
COPY --from=builder --chown=app:app /app/apps/frontend/public /app/apps/frontend/.next/standalone/apps/frontend/public
COPY --from=builder --chown=app:app /app/libraries/nestjs-libraries/src/database/prisma /app/libraries/nestjs-libraries/src/database/prisma
COPY --from=builder --chown=app:app /app/tools/db /app/tools/db
COPY --from=builder --chown=app:app /app/docker /app/docker
COPY --from=builder --chown=app:app /app/package.json /app/version.txt /app/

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
