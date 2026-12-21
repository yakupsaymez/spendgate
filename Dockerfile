# syntax=docker/dockerfile:1
# ADR-0007: multi-stage build of the single SpendGate API process (the SLA/outbox worker runs in
# it, ADR-0005). The runtime stage holds only the built UI, the server bundle, drizzle/ and
# production dependencies, and runs as the unprivileged `node` user.
ARG NODE_IMAGE=node:26-slim

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM deps AS build
COPY . .
RUN npx vite build && npx vite build --config vite.server.config.ts

FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

# ADR-0015 §3: the scheduled backup (`ops` service). pg_dump/pg_restore come from the same
# PostgreSQL 18 image as the database; Node is copied from the same Debian 13 node image. Runs as
# the image's postgres uid 999, not root; the store is mounted read-only. Not the default target.
FROM node:26-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS ops-node

FROM postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328 AS ops
COPY --from=ops-node /usr/local/bin/node /usr/local/bin/node
# The only library node needs that the postgres image lacks (`ldd`, 2026-12-17); any arch.
COPY --from=ops-node /usr/lib/*-linux-gnu/libatomic.so.1* /usr/lib/
ENV NODE_ENV=production \
    FILE_STORAGE_DIR=/app/var/storage \
    BACKUP_OUT_DIR=/app/backups \
    OPS_STATE_DIR=/app/var/ops
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist-server ./dist-server
COPY drizzle ./drizzle
# ADR-0016 §10: the restore drill starts dist-server/server.mjs here (AC22.5), which checks them.
COPY src/server/einvoice/signature/roots ./src/server/einvoice/signature/roots
COPY src/server/einvoice/signature/test-root.sha256 ./src/server/einvoice/signature/
COPY src/server/einvoice/signature/test-certs.sha256 ./src/server/einvoice/signature/
COPY package.json ./
# ops_state and backups are written; named volumes take this ownership when first created. The
# store keeps the API's owner (node, uid 1000): a shared named volume may be filled from either
# image first, and the API must still write to it (ops mounts it read-only). The same holds for
# monitor_state (C8b): the API writes it, ops only reads the health record.
RUN mkdir -p /app/var/storage /app/var/ops /app/var/tls /app/backups /app/var/monitor \
 && chown 999:999 /app/var/ops /app/backups \
 && chown 1000:1000 /app/var/storage /app/var/monitor
USER 999:999
ENTRYPOINT []
CMD ["node", "dist-server/ops-run.mjs"]

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    FILE_STORAGE_DIR=/app/var/storage
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY drizzle ./drizzle
# ADR-0016 §9, §10: the pinned roots, the test-root digest and the test certificate digests (a
# repository test certificate in the pinned folder refuses the start), read and checked at start.
COPY src/server/einvoice/signature/roots ./src/server/einvoice/signature/roots
COPY src/server/einvoice/signature/test-root.sha256 ./src/server/einvoice/signature/
COPY src/server/einvoice/signature/test-certs.sha256 ./src/server/einvoice/signature/
COPY package.json ./
# The process writes the file store and the monitor state (ADR-0015 §5); compose mounts volumes
# over them. /app/var/ops is ops' volume, read only here: same owner as the ops stage gives it,
# since a new named volume takes its owner from whichever image mounts it first.
RUN mkdir -p /app/var/storage /app/var/monitor /app/var/ops \
 && chown -R node:node /app/var \
 && chown 999:999 /app/var/ops
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist-server/server.mjs"]
