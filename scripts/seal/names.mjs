// Slice 24 seal drill: every name the drill may use, and the production names it may only look at
// (docs/discovery/slice-24.md, "Betik tasarımı"). Nothing outside these tables reaches docker.
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The repository this script belongs to: only ever a `git clone` source. */
export const REPO = realpathSync(fileURLToPath(new URL("../..", import.meta.url)));

/** The tag v2.0.0, and the commit production has run since 2026-12-21. */
export const V2_COMMIT = "565100de994d482b7b6dc5a829a92581dea1aa93";
export const PRODUCTION_COMMIT = "cb167d725f2248bbd824bd0344a80e90702861b1";

/** `npm run smoke` (the gates stage) uses its own project; the drill may only list what it left. */
export const SMOKE_PROJECT = "spendgate-smoke";

export const PROJECT = "spendgate-seal";
/** Project label of `docker run` containers: not PROJECT, or compose would call them orphans. */
export const RUN_LABEL = "spendgate-seal-run";

// ---- production: read only, fixed formats, never a write -----------------------------------------
export const PRODUCTION_CONTAINERS = ["postgres", "migrate", "api", "ops", "mailpit", "proxy"].map(
  (service) => `spendgate-${service}-1`,
);
export const PRODUCTION_IMAGES = [
  "spendgate:2.0.0",
  "spendgate-ops:2.0.0",
  "spendgate:pre-24",
  "spendgate-ops:pre-24",
];

// ---- the drill's own names -----------------------------------------------------------------------
export const V2_IMAGE = "spendgate-seal:v2.0.0";
export const PROBE_IMAGE = "spendgate-ops:probe";
const APP_IMAGES = [V2_IMAGE, "spendgate-seal:cb167d7", "spendgate-seal:v3"];
const OPS_IMAGES = ["spendgate-seal-ops:cb167d7", "spendgate-seal-ops:v3"];
export const SEAL_IMAGES = [...APP_IMAGES, ...OPS_IMAGES, PROBE_IMAGE];

export const PG = "spendgate-seal-pg";
export const V2 = "spendgate-seal-v2";
export const PROBE = "spendgate-seal-probe";
/** `compose run` gets this fixed name, so cleanup never has to look for a random one. */
export const COMPOSE_RUN = "spendgate-seal-run";
const COMPOSE_UP = ["postgres", "migrate", "api", "ops", "mailpit", "proxy", "minio"];
export const SEAL_CONTAINERS = [
  ...[PG, V2, PROBE, COMPOSE_RUN],
  ...COMPOSE_UP.map((service) => `${PROJECT}-${service}-1`),
];

export const NET_INTERNAL = "spendgate-seal-int";
export const NET_HOST = "spendgate-seal-host";
export const SEAL_NETWORKS = [NET_INTERNAL, NET_HOST, `${PROJECT}_default`];

export const COMPOSE_VOLUMES = ["pgdata", "caddy_data", "ops_state", "monitor_state"];
export const SEAL_VOLUMES = COMPOSE_VOLUMES.map((key) => `${PROJECT}_${key}`);

export const POSTGRES_IMAGE = "postgres:18";
const MAILPIT_IMAGE =
  "axllent/mailpit:v1.34.1@sha256:1c0beb8db617aa61841cfcbb166529a6c246f606059038e3b0bf08d609fbfb3d";
const CADDY_IMAGE =
  "caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0";
const MINIO_IMAGE =
  "cgr.dev/chainguard/minio@sha256:3614fc2e165a6ac257b6481a0ce244522e3caeff331dae97ce80620cf1720486";
const MC_IMAGE =
  "cgr.dev/chainguard/minio-client@sha256:691a77d4c8d07b48e5a3a7c5b0fb33345ac405c5dfc925ba2daeb6b55f117fc9";

/** Compose services: the images each may run and the ports it may publish on 127.0.0.1. */
export const SERVICES = {
  postgres: { images: [POSTGRES_IMAGE], ports: { 15433: 5432 } },
  migrate: { images: APP_IMAGES, ports: {} },
  api: { images: APP_IMAGES, ports: { 13200: 3000 } },
  seed: { images: APP_IMAGES, ports: {} },
  ops: { images: OPS_IMAGES, ports: {} },
  mailpit: { images: [MAILPIT_IMAGE], ports: { 18125: 8025 } },
  proxy: { images: [CADDY_IMAGE], ports: { 10080: 80, 10443: 443 } },
  minio: { images: [MINIO_IMAGE], ports: { 19000: 9000 } },
  mc: { images: [MC_IMAGE], ports: {} },
};

/** Ports that must be free: the drill's own, then those of the gates and the v2 tests. */
export const FREE_PORTS = [
  ...[15432, 13200, 15433, 18125, 19000, 10080, 10443],
  ...[3100, 3298, 3299, 3300, 5174, 5175],
];

/**
 * Every host path compose may mount, relative to the `kurulum/` clone; `true` = must be read only.
 * There is no exception outside the drill root: the plan names none.
 */
export const BINDS = {
  "var/compose/storage": false,
  "backups/ops": false,
  "var/compose/tls": true,
  Caddyfile: true,
  "scripts/minio": true,
};

// ---- places --------------------------------------------------------------------------------------
export const MARKER = ".spendgate-seal";

/** The drill root is derived from HOME only; no caller can point it anywhere else. */
export function placesOf(home) {
  if (!home) throw new Error("HOME yok");
  const root = join(realpathSync(home), "spendgate-tatbikat");
  const install = join(root, "kurulum");
  const v2 = join(root, "v2");
  const v3 = join(root, "v3");
  return {
    root,
    marker: join(root, MARKER),
    evidence: join(root, "kanit"),
    source: join(root, "kaynak"),
    v2,
    v3,
    install,
    /** The only folders git, npm and repository scripts run in. */
    clones: [v2, v3, install],
    envFile: join(install, ".env"),
    layer: join(root, "katman", "etkin.yml"),
    /** HOME and TMPDIR of the RUNBOOK shell. */
    shellHome: join(root, "ev"),
    temp: join(root, "gecici"),
  };
}
