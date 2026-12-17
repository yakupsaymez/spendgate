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

function config(): { services: Record<string, Service>; volumes?: Record<string, unknown> } {
  const res = spawnSync(
    "docker",
    [
      ...["compose", "--env-file", "/dev/null", "-f", "docker-compose.yml", "--profile", "*"],
      ...["config", "--no-interpolate", "--format", "json"],
    ],
    { encoding: "utf8" },
  );
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout);
}

// The ops stage's own lines, from `FROM … AS ops` to the next FROM.
function opsStage(): string {
  const dockerfile = readFileSync("Dockerfile", "utf8");
  const start = dockerfile.search(/^FROM \S+ AS ops$/m);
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

  it("mounts the API's store read-only, ./backups as BACKUP_OUT_DIR and the ops_state volume", () => {
    const api = (services.api?.volumes ?? []).find((v) => v.target === "/app/var/storage");
    expect(ops.volumes?.map((v) => ({ ...v, source: rel(v.source) }))).toEqual([
      expect.objectContaining({
        type: "bind",
        source: rel(api?.source),
        target: "/app/var/storage",
        read_only: true,
      }),
      expect.objectContaining({ type: "bind", source: "./backups", target: "/app/backups" }),
      expect.objectContaining({ type: "volume", source: "ops_state", target: "/app/var/ops" }),
      expect.objectContaining({
        type: "bind",
        source: "./var/compose/tls",
        target: "/app/var/tls",
        read_only: true,
      }),
    ]);
    expect(ops.volumes?.[1]?.read_only).toBeFalsy();
    expect(volumes).toHaveProperty("ops_state");
    expect(ops.environment?.BACKUP_OUT_DIR).toBe("/app/backups");
    expect(ops.environment?.OPS_STATE_DIR).toBe("/app/var/ops");
    expect(ops.environment?.FILE_STORAGE_DIR).toBe("/app/var/storage");
  });

  it("gets only the names it needs (least privilege): no LLM, SMTP, admin or alert secret", () => {
    const allowed =
      /^(NODE_ENV|DATABASE_URL|FILE_STORAGE_DIR|OPS_STATE_DIR|BACKUP_\w+|CERT_CHECK_\w+)$/;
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
