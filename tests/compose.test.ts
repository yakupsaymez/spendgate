import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const compose = readFileSync("docker-compose.yml", "utf8");
// Writes compose/shell placeholders as #{...} to keep them out of noTemplateCurlyInString.
const tpl = (text: string) => text.replaceAll("#{", "${");

describe("docker-compose.yml (ADR-0007)", () => {
  // The loopback-only rule for every published port lives in scripts/check-ports.mjs (AC14.5).
  it("builds APP_ORIGIN from the same port the API publishes, unless the TLS origin is given", () => {
    expect(compose).toContain(
      tpl("APP_ORIGIN: #{SPENDGATE_APP_ORIGIN:-http://localhost:#{SPENDGATE_HTTP_PORT:-3200}}"),
    );
  });
});

type Service = {
  build?: { target?: string };
  image?: string;
  user?: string;
  ports?: unknown[];
  restart?: string;
  depends_on?: Record<string, { condition?: string }>;
  environment?: Record<string, string>;
  volumes?: { type: string; source?: string; target: string; read_only?: boolean }[];
};

function config(override?: string): {
  services: Record<string, Service>;
  volumes?: Record<string, unknown>;
} {
  const files = ["-f", "docker-compose.yml", ...(override ? ["-f", override] : [])];
  const res = spawnSync(
    "docker",
    [
      ...["compose", "--env-file", "/dev/null", ...files, "--profile", "*"],
      ...["config", "--no-interpolate", "--format", "json"],
    ],
    { encoding: "utf8" },
  );
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout);
}

// The ops stage's own lines, from `FROM … AS ops` to the next FROM.
const opsStage = () => stage("ops");
function stage(name: string): string {
  const dockerfile = readFileSync("Dockerfile", "utf8");
  const start = dockerfile.search(new RegExp(`^FROM \\S+ AS ${name}$`, "m"));
  expect(start).toBeGreaterThan(-1);
  const rest = dockerfile.slice(start + 1);
  const next = rest.search(/^FROM /m);
  return next === -1 ? rest : rest.slice(0, next);
}

const OPS_S3 = [
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_REGION",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
  "BACKUP_AGE_RECIPIENT",
];

describe("ops service in docker-compose.yml (ADR-0015 §3)", () => {
  const { services, volumes } = config();
  const ops = services.ops ?? {};
  const rel = (path?: string) => path?.replace(`${process.cwd()}/`, "./");

  it("is built from the Dockerfile's ops stage and starts after migrate succeeds", () => {
    expect(ops.build?.target).toBe("ops");
    expect(ops.image).toBe("spendgate-ops:2.0.0");
    expect(ops.depends_on?.migrate?.condition).toBe("service_completed_successfully");
    // The default target stays the API runtime: the ops stage is not the last one.
    expect(
      readFileSync("Dockerfile", "utf8")
        .trimEnd()
        .split(/^FROM /m)
        .at(-1),
    ).toMatch(/AS runtime/);
  });

  it("publishes no port and restarts by itself (E3: a config error waits, never exits)", () => {
    expect(ops.ports ?? []).toEqual([]);
    expect(ops.restart).toBe("unless-stopped");
  });

  it("runs as uid 999, never root, with the postgres entrypoint reset", () => {
    expect(ops.user ?? "999").toMatch(/^999(:999)?$/);
    const stage = opsStage();
    expect(stage).toMatch(/^USER 999(:999)?$/m);
    expect(stage).toMatch(/^ENTRYPOINT \[\]$/m);
  });

  // Smoke and live-check share one named `storage` volume; Docker fills a new one from whichever
  // container mounts it first. Owned by 999 the API (node, uid 1000) could not write: /healthz 503.
  it("gives the store mount point the API's owner (node, uid 1000), never 999", () => {
    const stage = opsStage();
    expect(stage).toMatch(/chown 1000:1000 \/app\/var\/storage\b/);
    for (const line of stage.match(/chown[^\n\\]*/g) ?? [])
      if (line.includes("999")) expect(line).not.toMatch(/\/app\/var(\/storage)?(\s|$)/);
  });

  // Review 2(a): ops writes only to ./backups/ops and never sees the hand-taken backups beside it.
  it("mounts the API's store read-only, ./backups/ops as BACKUP_OUT_DIR and ops_state", () => {
    const api = (services.api?.volumes ?? []).find((v) => v.target === "/app/var/storage");
    expect(ops.volumes?.map((v) => ({ ...v, source: rel(v.source) }))).toEqual([
      expect.objectContaining({
        type: "bind",
        source: rel(api?.source),
        target: "/app/var/storage",
        read_only: true,
      }),
      expect.objectContaining({ type: "bind", source: "./backups/ops", target: "/app/backups" }),
      expect.objectContaining({ type: "volume", source: "ops_state", target: "/app/var/ops" }),
      expect.objectContaining({
        type: "bind",
        source: "./var/compose/tls",
        target: "/app/var/tls",
        read_only: true,
      }),
      // C8b (AC22.7): the monitor's health record, read only.
      expect.objectContaining({
        type: "volume",
        source: "monitor_state",
        target: "/app/var/monitor",
        read_only: true,
      }),
    ]);
    expect(ops.volumes?.[1]?.read_only).toBeFalsy();
    expect(volumes).toHaveProperty("ops_state");
    expect(ops.environment?.BACKUP_OUT_DIR).toBe("/app/backups");
    expect(ops.environment?.OPS_STATE_DIR).toBe("/app/var/ops");
    expect(ops.environment?.MONITOR_STATE_DIR).toBe("/app/var/monitor");
    expect(ops.environment?.FILE_STORAGE_DIR).toBe("/app/var/storage");
  });

  it("reads HEARTBEAT_URL from .env with an empty default, the API's one (C8b)", () => {
    expect(ops.environment?.HEARTBEAT_URL).toBe(tpl("#{HEARTBEAT_URL:-}"));
  });

  it("passes BACKUP_S3_OBJECT_KEY with an empty default: production's name (review 3)", () => {
    expect(ops.environment?.BACKUP_S3_OBJECT_KEY).toBe(tpl("#{BACKUP_S3_OBJECT_KEY:-}"));
  });

  it("gets only the names it needs (least privilege): no LLM, SMTP, admin or alert secret", () => {
    const allowed =
      /^(NODE_ENV|DATABASE_URL|FILE_STORAGE_DIR|OPS_STATE_DIR|MONITOR_STATE_DIR|HEARTBEAT_URL|BACKUP_\w+|CERT_CHECK_\w+)$/;
    const names = Object.keys(ops.environment ?? {});
    expect(names.filter((n) => !allowed.test(n))).toEqual([]);
    for (const banned of [/^ANTHROPIC_/, /^GEMINI_/, /^SMTP_/, /^ALERT_/, /^SPENDGATE_ADMIN_/])
      expect(names.filter((n) => banned.test(n))).toEqual([]);
  });

  it("reads every offsite value from .env with an empty default, never a literal", () => {
    for (const name of [...OPS_S3, "BACKUP_OFFSITE"])
      expect(ops.environment?.[name], name).toBe(tpl(`#{${name}:-}`));
  });
});

describe("api in docker-compose.yml: the monitor's state (ADR-0015 §5, C6)", () => {
  const { services, volumes } = config();
  const api = services.api ?? {};

  it("reads ops_state read-only and keeps its own writable monitor_state volume", () => {
    expect(api.volumes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "volume",
          source: "ops_state",
          target: "/app/var/ops",
          read_only: true,
        }),
        expect.objectContaining({
          type: "volume",
          source: "monitor_state",
          target: "/app/var/monitor",
        }),
      ]),
    );
    expect(api.volumes?.find((v) => v.target === "/app/var/monitor")?.read_only).toBeFalsy();
    expect(volumes).toHaveProperty("monitor_state");
    expect(api.environment?.OPS_STATE_DIR).toBe("/app/var/ops");
    expect(api.environment?.MONITOR_STATE_DIR).toBe("/app/var/monitor");
  });

  it("reads the heartbeat and the B10 thresholds from .env with an empty default", () => {
    for (const name of [
      "HEARTBEAT_URL",
      "BACKUP_MAX_AGE_HOURS",
      "MONITOR_WORKER_FAILED_TOURS",
      "MONITOR_INTERVAL_MS",
      "ALERT_SMTP_PROBE_MS",
    ])
      expect(api.environment?.[name], name).toBe(tpl(`#{${name}:-}`));
  });
});

const UIDS: Record<string, string> = { node: "1000", root: "0" };
const uid = (user: string) => {
  const name = user.split(":")[0] ?? "";
  return UIDS[name] ?? name;
};
const stageUser = (name: string) => uid(stage(name).match(/^USER (\S+)$/m)?.[1] ?? "root");

/** Owner of `path` after a stage's RUN mkdir/chown lines; null when the stage never creates it. */
function ownerIn(stageName: string, path: string): string | null {
  let created = false;
  let owner = "0";
  for (const run of stage(stageName)
    .replace(/\\\n/g, " ")
    .match(/^RUN .*$/gm) ?? []) {
    for (const command of run.slice(4).split("&&")) {
      const [bin, ...args] = command.trim().split(/\s+/);
      const operands = args.filter((a) => !a.startsWith("-"));
      if (bin === "mkdir" && operands.includes(path)) created = true;
      if (bin !== "chown") continue;
      const [who = "", ...targets] = operands;
      const recursive = args.includes("-R");
      if (targets.some((t) => t === path || (recursive && path.startsWith(`${t}/`))))
        owner = uid(who);
    }
  }
  return created ? owner : null;
}

// A new named volume takes its mount point's owner from whichever image mounts it first, and
// compose starts api and ops in parallel (f15ee4b). Every project image must agree.
describe.each(["docker-compose.yml", "docker-compose.smoke.yml", "docker-compose.livecheck.yml"])(
  "named volumes of the project images in %s (C6)",
  (file) => {
    const { services } = config(file === "docker-compose.yml" ? undefined : file);

    it("each mount point exists in every image that mounts it, with one owner a writer runs as", () => {
      type Mount = { service: string; owner: string | null; writes: boolean; user: string };
      const mounts = new Map<string, Mount[]>();
      for (const [service, s] of Object.entries(services)) {
        if (!s.image?.startsWith("spendgate")) continue;
        const stageName = s.build?.target ?? "runtime";
        for (const v of s.volumes ?? []) {
          if (v.type !== "volume" || !v.source) continue;
          const owner = ownerIn(stageName, v.target);
          const mount = { service, owner, writes: !v.read_only, user: stageUser(stageName) };
          mounts.set(v.source, [...(mounts.get(v.source) ?? []), mount]);
        }
      }
      expect([...mounts.keys()]).toEqual(expect.arrayContaining(["ops_state", "monitor_state"]));
      for (const [volume, list] of mounts) {
        for (const m of list) expect(m.owner, `${volume} in ${m.service}`).not.toBeNull();
        expect(new Set(list.map((m) => m.owner)).size, volume).toBe(1);
        for (const m of list.filter((x) => x.writes))
          expect(m.owner, `${volume} written by ${m.service}`).toBe(m.user);
      }
    });
  },
);

describe("the live check's alert subject tag (#124)", () => {
  it("is fixed in the live check's api only; production and the smoke never pass the name", () => {
    // A merged `environment` can come back as `KEY=value` lines; both forms are read as a map.
    const api = (file?: string): Record<string, string> => {
      const env: unknown = config(file).services.api?.environment ?? {};
      if (!Array.isArray(env)) return env as Record<string, string>;
      return Object.fromEntries(
        env.map((l: string) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
      );
    };
    expect(api("docker-compose.livecheck.yml").ALERT_SUBJECT_TAG).toBe("livecheck");
    expect(api()).not.toHaveProperty("ALERT_SUBJECT_TAG");
    expect(api("docker-compose.smoke.yml")).not.toHaveProperty("ALERT_SUBJECT_TAG");
  });
});

describe("scripts/pg-env.sh reads .env passwords the way docker compose does", () => {
  const passwordFrom = (envFile: string, pgpassword = "") => {
    const dir = mkdtempSync(join(tmpdir(), "spendgate-pgenv-"));
    try {
      writeFileSync(join(dir, ".env"), envFile);
      const run = spawnSync(
        "bash",
        [
          "-c",
          tpl('. scripts/pg-env.sh; load_pgpassword "$1"; printf %s "#{PGPASSWORD:-}"'),
          "_",
          dir,
        ],
        { encoding: "utf8", env: { PATH: process.env.PATH, PGPASSWORD: pgpassword } },
      );
      return run.stdout;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("turns `$$` into one literal `$` and strips surrounding quotes", () => {
    expect(passwordFrom("POSTGRES_PASSWORD=a$$b$$\n")).toBe("a$b$");
    expect(passwordFrom('POSTGRES_PASSWORD="quoted pw"\n')).toBe("quoted pw");
  });

  it("leaves an already exported PGPASSWORD alone", () => {
    expect(passwordFrom("POSTGRES_PASSWORD=from-env-file\n", "exported")).toBe("exported");
  });
});
