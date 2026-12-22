import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { API_PREFIXES, isApiPath } from "../src/contracts/api-prefixes";
import { config } from "./compose-config";

// Static guarantees behind `npm run smoke` (AC14.1, AC14.2). The run itself is the CI job; the
// workflow checks (AC14.7) are in tests/ci-workflow.test.ts.
type Plan = {
  env: Record<string, string>;
  endpoints: string[];
  unlisted: Record<string, string>;
  healthzDeadlineMs: number;
  chain: {
    xmlPath: string;
    period: string;
    mailpit: string;
    mailPollMs: number;
    mailDeadlineMs: number;
    requestTimeoutMs: number;
  };
};

function plan(env: NodeJS.ProcessEnv = process.env, stack = "smoke"): Plan {
  const res = spawnSync(process.execPath, ["scripts/smoke.mjs", "--plan", stack], {
    encoding: "utf8",
    env,
  });
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout) as Plan;
}

type Merged = {
  services: Record<
    string,
    {
      image?: string;
      ports?: unknown[];
      network_mode?: string;
      networks?: Record<string, unknown>;
      volumes?: { type: string; source?: string; target: string; read_only?: boolean }[];
      environment?: string[] | Record<string, string>;
    }
  >;
  networks?: Record<string, { internal?: boolean }>;
};

/** C6: the API's mounts in both stacks; ops_state is read only. */
const API_MOUNTS = [
  expect.objectContaining({ type: "volume", source: "storage", target: "/app/var/storage" }),
  expect.objectContaining({
    type: "volume",
    source: "ops_state",
    target: "/app/var/ops",
    read_only: true,
  }),
  expect.objectContaining({ type: "volume", source: "monitor_state", target: "/app/var/monitor" }),
  // ADR-0016 §9: the only host path, the pinned test root (tests/compose-livecheck.test.ts).
  expect.objectContaining({
    type: "bind",
    target: "/app/signature-test-root.pem",
    read_only: true,
  }),
];

function merged(override: string): Merged {
  const res = spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      "/dev/null",
      "-f",
      "docker-compose.yml",
      "-f",
      override,
      "--profile",
      "*",
      "config",
      "--no-interpolate",
      "--format",
      "json",
    ],
    { encoding: "utf8" },
  );
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout) as Merged;
}

describe("smoke compose set (docker-compose.smoke.yml)", () => {
  const config = merged("docker-compose.smoke.yml");

  it("puts every service, the API included, only on internal networks (no egress to the LLM)", () => {
    expect(Object.keys(config.services)).toEqual(
      expect.arrayContaining(["api", "migrate", "postgres", "mailpit", "seed", "smoke"]),
    );
    for (const [name, svc] of Object.entries(config.services)) {
      expect(svc.network_mode, name).toBeUndefined();
      const nets = Object.keys(svc.networks ?? { default: null });
      expect(nets.length, name).toBeGreaterThan(0);
      for (const net of nets)
        expect(config.networks?.[net]?.internal, `${name} → ${net}`).toBe(true);
    }
  });

  it("publishes no host port", () => {
    for (const [name, svc] of Object.entries(config.services)) {
      expect(svc.ports ?? [], name).toEqual([]);
    }
  });

  it("never touches the local image tag or the shared ./var/compose/storage", () => {
    for (const name of ["migrate", "api", "seed", "smoke"]) {
      expect(config.services[name]?.image, name).toBe("spendgate:smoke");
    }
    expect(config.services.api?.volumes).toEqual(API_MOUNTS);
  });

  it("mounts the client scripts and the AC16.7 XML read-only into the smoke client only", () => {
    const mounts = (config.services.smoke?.volumes ?? []).map((v) => ({
      source: v.source?.replace(`${process.cwd()}/`, ""),
      target: v.target,
      read_only: (v as { read_only?: boolean }).read_only,
    }));
    expect(mounts).toEqual([
      { source: "scripts/smoke.mjs", target: "/smoke/smoke.mjs", read_only: true },
      { source: "scripts/smoke-chain.mjs", target: "/smoke/smoke-chain.mjs", read_only: true },
      {
        // ADR-0016 §9: signed on the host by scripts/smoke-einvoice.mjs before the client runs.
        source: "var/smoke/einvoice.xml",
        target: "/smoke/einvoice.xml",
        read_only: true,
      },
    ]);
  });
});

describe("live-check compose set (docker-compose.livecheck.yml)", () => {
  const config = merged("docker-compose.livecheck.yml");

  it("publishes only the API, on its own image tag and storage volume", () => {
    expect(config.services.postgres?.ports ?? []).toEqual([]);
    expect(config.services.mailpit?.ports ?? []).toEqual([]);
    expect(config.services.api?.ports).toHaveLength(1);
    expect(config.services.api?.image).toBe("spendgate:smoke");
    expect(config.services.api?.volumes).toEqual(API_MOUNTS);
  });
});

// C6 part 2 ("C6 — sapma"): the API reads ops' state and keeps the monitor's, through the
// project's named volumes only; no host path.
describe.each(["docker-compose.smoke.yml", "docker-compose.livecheck.yml"])(
  "api in %s (ADR-0015 §5)",
  (override) => {
    const api = merged(override).services.api;

    it("mounts ops_state read-only and monitor_state writable, both named volumes", () => {
      expect(api?.volumes).toEqual(API_MOUNTS);
      const monitor = api?.volumes?.find((v) => v.target === "/app/var/monitor");
      expect(monitor?.read_only).toBeFalsy();
    });
  },
);

// C5 part 4: without these overrides `up --build` would retag the local spendgate-ops:3.0.0 image
// and bind this machine's ./var/compose/storage and ./backups into ops.
describe.each(["docker-compose.smoke.yml", "docker-compose.livecheck.yml"])(
  "ops in %s (ADR-0015 §3)",
  (override) => {
    const ops = merged(override).services.ops;

    it("uses its own image tag and only the project's named volumes, no host path", () => {
      expect(ops?.image).toBe("spendgate-ops:smoke");
      expect(ops?.volumes).toEqual([
        expect.objectContaining({
          type: "volume",
          source: "storage",
          target: "/app/var/storage",
          read_only: true,
        }),
        expect.objectContaining({ type: "volume", source: "ops_state", target: "/app/var/ops" }),
        expect.objectContaining({ type: "volume", source: "backups", target: "/app/backups" }),
        // C8b (AC22.7): the monitor's health record, read only.
        expect.objectContaining({
          type: "volume",
          source: "monitor_state",
          target: "/app/var/monitor",
          read_only: true,
        }),
      ]);
    });
  },
);

describe("scripts/smoke.mjs plan", () => {
  it("covers every API prefix with a list endpoint or a stated reason (AC14.2)", () => {
    const { endpoints, unlisted } = plan();
    for (const e of endpoints) expect(isApiPath(e), e).toBe(true);
    for (const prefix of API_PREFIXES) {
      const covered = endpoints.some((e) => e === prefix || e.startsWith(`${prefix}/`));
      expect(covered || (unlisted[prefix] ?? "").length > 0, prefix).toBe(true);
    }
  });

  it("gives /healthz a 120 s deadline (AC14.1)", () => {
    expect(plan().healthzDeadlineMs).toBe(120_000);
  });

  it("runs the AC16.7 chain on the mounted XML, in its envelope month, within stated timeouts", () => {
    const { chain } = plan();
    expect(chain).toEqual({
      xmlPath: "/smoke/einvoice.xml",
      period: "2026-11",
      mailpit: "http://mailpit:8025",
      mailPollMs: 2_000,
      mailDeadlineMs: 150_000,
      requestTimeoutMs: 10_000,
    });
    const xml = readFileSync("tests/fixtures/einvoice/temel-satis.xml", "utf8");
    expect(xml).toContain(`<cbc:IssueDate>${chain.period}-`);
    expect(xml).toContain("<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>");
  });

  it("hands docker compose no inherited variable, only PATH, HOME, DOCKER_* and placeholders", () => {
    const { env } = plan({
      ...process.env,
      ANTHROPIC_API_KEY: "sk-ant-real-key-from-shell",
      DATABASE_URL: "postgres://real:secret@localhost/spendgate_dev",
      DOCKER_HOST: "unix:///var/run/docker.sock",
    });
    const text = JSON.stringify(env);
    expect(text).not.toContain("sk-ant-real-key-from-shell");
    expect(text).not.toContain("spendgate_dev");
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.DOCKER_HOST).toBe("unix:///var/run/docker.sock");
    expect(env.ANTHROPIC_API_KEY).toMatch(/placeholder/);
    // AC15.10: production requires it; the G15.3 test value (N2), not a secret.
    expect(env.COMPANY_TAX_ID).toBe("1234567890");
    for (const key of Object.keys(env)) {
      expect(key, key).toMatch(
        /^(PATH|HOME|DOCKER_\w+|POSTGRES_PASSWORD|ANTHROPIC_API_KEY|ANTHROPIC_MODEL|COMPANY_TAX_ID|SPENDGATE_ADMIN_EMAIL|SPENDGATE_ADMIN_PASSWORD|SPENDGATE_HTTP_PORT)$/,
      );
    }
  });

  // ADR-0015 §5, B11: smoke mails alerts to Mailpit (in its override); the live check without
  // --ops runs with the channel disabled, set by the script.
  it("gives the live check ALERT_CHANNEL=disabled and the smoke stack no ALERT_* at all", () => {
    expect(Object.keys(plan().env).filter((k) => k.startsWith("ALERT_"))).toEqual([]);
    const live = plan(process.env, "livecheck").env;
    expect(Object.keys(live).filter((k) => k.startsWith("ALERT_"))).toEqual(["ALERT_CHANNEL"]);
    expect(live.ALERT_CHANNEL).toBe("disabled");
    // B11: no off-site store either (local backups only), so /healthz says offsite "disabled".
    expect(live.BACKUP_OFFSITE).toBe("disabled");
    expect(plan().env.BACKUP_OFFSITE).toBeUndefined();
  });
});

describe("alert channel (ADR-0015 §5, B11)", () => {
  /** `config --format json` gives a map, or KEY=VALUE lines once an override merges a map in. */
  const apiEnv = (override: string): Record<string, string> => {
    const env = merged(override).services.api?.environment ?? {};
    if (!Array.isArray(env)) return env;
    return Object.fromEntries(
      env.map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1)];
      }),
    );
  };

  it("smoke: the API mails alerts to Mailpit, in plain text, with no credentials", () => {
    const env = apiEnv("docker-compose.smoke.yml");
    expect(env).toMatchObject({
      ALERT_SMTP_HOST: "mailpit",
      ALERT_SMTP_PORT: "1025",
      ALERT_EMAIL_TO: "ops@smoke.local",
      ALERT_SMTP_ALLOW_PLAINTEXT: "true",
      ALERT_SMTP_USER: "",
      ALERT_SMTP_PASS: "",
    });
    expect(env.ALERT_SMTP_FROM).toMatch(/@smoke\.local>?$/);
    expect(env.ALERT_CHANNEL).toBe(`\${ALERT_CHANNEL:-}`);
  });

  it("livecheck: the override sets no alert channel; the script disables it", () => {
    const env = apiEnv("docker-compose.livecheck.yml");
    expect(env.ALERT_SMTP_HOST).toBe(`\${ALERT_SMTP_HOST:-}`);
    expect(env.ALERT_SMTP_ALLOW_PLAINTEXT).toBeUndefined();
  });
});

describe("local :smoke images are built, never pulled (AC23B.11, #63)", () => {
  // A service with a build section must not also say `build`: `compose run` would rebuild it and
  // print the build to stdout (the smoke's age key read, slice 23B C6).
  it("every :smoke service has either a build section or pull_policy: build, never both", () => {
    for (const override of ["docker-compose.smoke.yml", "docker-compose.livecheck.yml"]) {
      const services = Object.entries(config(override).services);
      const local = services.filter(([, s]) => s.image?.endsWith(":smoke"));
      expect(local.length, override).toBeGreaterThanOrEqual(4);
      for (const [name, s] of local) {
        const how = [s.build ? "build section" : null, s.pull_policy === "build" ? "policy" : null];
        expect(how.filter(Boolean), `${override} ${name}`).toHaveLength(1);
      }
      const built = local.filter(([, s]) => s.build).map(([n]) => n);
      expect(built.sort(), override).toEqual(["migrate", "ops"]);
    }
  });
});
