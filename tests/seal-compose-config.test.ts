import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import * as composeConfig from "../scripts/seal/compose-config.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as names from "../scripts/seal/names.mjs";

// Slice 24 C2: what `docker compose config --format json` may say before the drill starts anything.
// The config here is a fixture in Compose's output shape; docker is never called.

const home = mkdtempSync(join(tmpdir(), "spendgate-seal-config-"));
const places = names.placesOf(home);
mkdirSync(join(places.install, "backups"), { recursive: true });
afterAll(() => rmSync(home, { recursive: true, force: true }));

// biome-ignore lint/suspicious/noExplicitAny: the cases below break the shape on purpose
type Loose = any;

const at = (rel: string) => join(places.install, rel);
const bind = (rel: string, target: string, readOnly = false) => ({
  type: "bind",
  source: at(rel),
  target,
  ...(readOnly ? { read_only: true } : {}),
  bind: { create_host_path: true },
});
const volume = (source: string, target: string) => ({ type: "volume", source, target, volume: {} });
const port = (published: string, target: number) => ({
  ...{ mode: "ingress", host_ip: "127.0.0.1", target, published, protocol: "tcp" },
});

function valid(): Loose {
  const common = { networks: { default: null }, command: null, entrypoint: null };
  return {
    name: "spendgate-seal",
    "x-app-env": { NODE_ENV: "production" },
    services: {
      postgres: {
        ...common,
        image: "postgres:18",
        environment: { POSTGRES_USER: "spendgate" },
        healthcheck: { test: ["CMD-SHELL", "pg_isready"] },
        ports: [port("15433", 5432)],
        restart: "unless-stopped",
        volumes: [volume("pgdata", "/var/lib/postgresql")],
      },
      migrate: {
        ...common,
        build: { context: places.install, dockerfile: "Dockerfile" },
        image: "spendgate-seal:v3",
        depends_on: { postgres: { condition: "service_healthy", required: true } },
      },
      api: {
        ...common,
        image: "spendgate-seal:v3",
        init: true,
        ports: [port("13200", 3000)],
        volumes: [
          bind("var/compose/storage", "/app/var/storage"),
          volume("ops_state", "/app/var/ops"),
        ],
      },
      ops: {
        ...common,
        build: { context: places.install, dockerfile: "Dockerfile", target: "ops" },
        image: "spendgate-seal-ops:v3",
        volumes: [
          bind("backups/ops", "/app/backups"),
          bind("var/compose/tls", "/app/var/tls", true),
        ],
      },
      proxy: {
        ...common,
        image: names.SERVICES.proxy.images[0],
        profiles: ["tls"],
        ports: [port("10080", 80), port("10443", 443)],
        volumes: [bind("Caddyfile", "/etc/caddy/Caddyfile", true), volume("caddy_data", "/data")],
      },
    },
    networks: { default: { name: "spendgate-seal_default", ipam: {} } },
    volumes: Object.fromEntries(
      names.COMPOSE_VOLUMES.map((key: string) => [key, { name: `spendgate-seal_${key}` }]),
    ),
  };
}

const check = (change: (config: Loose) => void) => {
  const config = valid();
  change(config);
  return () => composeConfig.assertComposeConfig(config, places);
};

describe("seal drill: compose config", () => {
  it("accepts the drill's own stack", () => {
    expect(check(() => {})).not.toThrow();
  });

  const REFUSED: [why: string, message: RegExp, change: (c: Loose) => void][] = [
    // item 4 of the approval: each of these alone stops the run
    [
      "a bind outside the root",
      /api: .*bağlama/,
      (c) => c.services.api.volumes.push({ ...bind("x", "/x"), source: "/etc" }),
    ],
    [
      "docker.sock",
      /api: .*bağlama.*docker\.sock/,
      (c) => c.services.api.volumes.push({ ...bind("x", "/x"), source: "/var/run/docker.sock" }),
    ],
    [
      "production's storage",
      /api: .*bağlama/,
      (c) => {
        c.services.api.volumes[0].source = join(process.cwd(), "var/compose/storage");
      },
    ],
    [
      "a bind inside the root that is not in the table",
      /api: .*bağlama/,
      (c) => c.services.api.volumes.push(bind("src", "/src")),
    ],
    [
      "a writable bind that must be read only",
      /ops: .*salt okunur/,
      (c) => {
        delete c.services.ops.volumes[1].read_only;
      },
    ],
    [
      "an external volume",
      /hacim pgdata/,
      (c) => {
        c.volumes.pgdata.external = true;
      },
    ],
    [
      "a volume with production's name",
      /hacim pgdata/,
      (c) => {
        c.volumes.pgdata.name = "spendgate_pgdata";
      },
    ],
    [
      "a volume that is a bind through driver_opts",
      /hacim pgdata/,
      (c) => {
        c.volumes.pgdata.driver_opts = { type: "none", o: "bind", device: "/" };
      },
    ],
    [
      "an unknown volume",
      /hacim data/,
      (c) => {
        c.volumes.data = { name: "spendgate-seal_data" };
      },
    ],
    [
      "an external network",
      /ağ default/,
      (c) => {
        c.networks.default.external = true;
      },
    ],
    [
      "production's network",
      /ağ default/,
      (c) => {
        c.networks.default.name = "spendgate_default";
      },
    ],
    [
      "a second network",
      /ağ other/,
      (c) => {
        c.networks.other = { name: "spendgate_default" };
      },
    ],
    [
      "a port on all interfaces",
      /api: .*127\.0\.0\.1/,
      (c) => {
        delete c.services.api.ports[0].host_ip;
      },
    ],
    [
      "a port on 0.0.0.0",
      /api: .*127\.0\.0\.1/,
      (c) => {
        c.services.api.ports[0].host_ip = "0.0.0.0";
      },
    ],
    [
      "production's port",
      /api: .*3200/,
      (c) => {
        c.services.api.ports[0].published = "3200";
      },
    ],
    [
      "a port range",
      /api: .*13200-13210/,
      (c) => {
        c.services.api.ports[0].published = "13200-13210";
      },
    ],
    [
      "a random host port",
      /api: .*port/,
      (c) => {
        delete c.services.api.ports[0].published;
      },
    ],
    ...(
      [
        ["container_name", "spendgate-api-1"],
        ["privileged", true],
        ["network_mode", "host"],
        ["network_mode", "container:spendgate-api-1"],
        ["pid", "host"],
        ["ipc", "host"],
        ["cap_add", ["SYS_ADMIN"]],
        ["devices", ["/dev/kvm"]],
        ["volumes_from", ["container:spendgate-api-1"]],
        ["extra_hosts", ["db:host-gateway"]],
        ["labels", { "com.docker.compose.project": "spendgate" }],
        ["env_file", [".env"]],
        ["some_new_compose_key", 1],
      ] as const
    ).map(([key, value]): [string, RegExp, (c: Loose) => void] => [
      `${key}: ${JSON.stringify(value)}`,
      new RegExp(`api: .*${key}`),
      (c) => {
        c.services.api[key] = value;
      },
    ]),
    // names
    [
      "production's project",
      /proje/,
      (c) => {
        c.name = "spendgate";
      },
    ],
    [
      "production's image",
      /api: .*spendgate:2\.0\.0/,
      (c) => {
        c.services.api.image = "spendgate:2.0.0";
      },
    ],
    [
      "a floating image",
      /proxy: .*imaj/,
      (c) => {
        c.services.proxy.image = "caddy:latest";
      },
    ],
    [
      "no image name",
      /migrate: .*imaj/,
      (c) => {
        delete c.services.migrate.image;
      },
    ],
    [
      "an unknown service",
      /db: /,
      (c) => {
        c.services.db = { image: "postgres:18" };
      },
    ],
    [
      "secrets",
      /secrets/,
      (c) => {
        c.secrets = { x: { file: "/etc/passwd" } };
      },
    ],
    // builds
    [
      "a build from the real repository",
      /migrate: .*derleme/,
      (c) => {
        c.services.migrate.build.context = process.cwd();
      },
    ],
    [
      "a build with extra contexts",
      /migrate: .*derleme.*additional_contexts/,
      (c) => {
        c.services.migrate.build.additional_contexts = { x: "/" };
      },
    ],
    [
      "a build over the archived v2 image",
      /migrate: .*derleme/,
      (c) => {
        c.services.migrate.image = "spendgate-seal:v2.0.0";
      },
    ],
  ];

  it.each(REFUSED)("refuses %s", (_why, message, change) => {
    expect(check(change)).toThrow(message);
  });

  it("refuses an allowed path that is a symlink to somewhere else", () => {
    symlinkSync("/etc", at("backups/ops"));
    expect(check(() => {})).toThrow(/ops: .*bağlama/);
    rmSync(at("backups/ops"));
  });

  it.each([
    ["BACKUP_S3_ENDPOINT", ["", null, "http://minio:9000"], "https://s3.gizli.example"],
    ["HEARTBEAT_URL", ["", null], "https://hc.gizli.example/ping"],
    ["ALERT_SMTP_HOST", ["", null, "mailpit"], "smtp.gizli.example"],
  ])("%s may only stay inside the drill, and the message hides the value", (name, ok, bad) => {
    const set = (environment: unknown) =>
      check((c) => {
        c.services.ops.environment = environment;
      });
    for (const value of ok) expect(set({ [name]: value })).not.toThrow();
    for (const value of [bad, `${ok.at(-1)} `, 1]) {
      expect(set({ [name]: value })).toThrow(`ops: ortam ${name} tatbikatın dışına çıkıyor`);
    }
    expect(set({ [name]: bad })).not.toThrow(/gizli/);
    expect(set([`${name}=${bad}`])).toThrow(/ops: ortam okunamadı/);
  });

  it("refuses output that is not a compose project", () => {
    for (const bad of [null, [], {}, { name: "spendgate-seal" }]) {
      expect(() => composeConfig.assertComposeConfig(bad, places)).toThrow();
    }
  });
});
