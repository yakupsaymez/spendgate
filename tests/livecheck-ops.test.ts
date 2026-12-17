import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// B11, plan answer 9: `npm run smoke -- --livecheck up --ops` takes only an allowlist from .env.
// The run happens in a scratch directory with a fake .env and a fake `docker` first on PATH, so
// the real .env is never read and nothing starts. Every value here is fake; allowlisted values
// carry "allow-fake", everything else "deny-fake". The fake docker records variable NAMES only,
// plus a marker when a value carries one of the two tags.

const SMOKE = resolve("scripts/smoke.mjs");

const ALLOWLIST: Record<string, string> = {
  ALERT_SMTP_HOST: "smtp.allow-fake.invalid",
  ALERT_SMTP_PORT: "587",
  ALERT_SMTP_USER: "user@allow-fake.invalid",
  ALERT_SMTP_PASS: "allow-fake-smtp-pass",
  ALERT_SMTP_FROM: "from@allow-fake.invalid",
  ALERT_EMAIL_TO: "to@allow-fake.invalid",
  HEARTBEAT_URL: "https://hc.invalid/allow-fake-heartbeat",
  BACKUP_S3_ENDPOINT: "https://s3.allow-fake.invalid",
  BACKUP_S3_REGION: "allow-fake-region",
  BACKUP_S3_BUCKET: "allow-fake-bucket",
  BACKUP_S3_ACCESS_KEY_ID: "allow-fake-key-id",
  BACKUP_S3_SECRET_ACCESS_KEY: "allow-fake-secret-access-key",
  BACKUP_AGE_RECIPIENT: "age1allowfakerecipient-allow-fake",
};

const OUTSIDE: Record<string, string> = {
  ANTHROPIC_API_KEY: "sk-ant-deny-fake-not-allowlisted",
  POSTGRES_PASSWORD: "deny-fake-postgres",
  SPENDGATE_ADMIN_PASSWORD: "deny-fake-admin",
  SMTP_PASS: "deny-fake-smtp",
  ALERT_CHANNEL: "disabled",
};

const scratch: string[] = [];
afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const TLS_HOST = "livecheck.example";

/**
 * Each docker call appends `args:<arguments>` (compose flags and paths only) and its environment
 * by name. `cp` writes an empty file at its destination, standing in for the exported root.
 */
function run(dotenv: string, args = ["--livecheck", "up", "--ops"]) {
  const dir = mkdtempSync(join(tmpdir(), "spendgate-livecheck-ops-"));
  scratch.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const mark = join(dir, "docker-called");
  writeFileSync(
    join(bin, "docker"),
    [
      "#!/bin/sh",
      `echo "args:$*" >> '${mark}'`,
      `env | awk -F= '{ print "name:" $1 } /allow-fake/ { print "allow:" $1 } /deny-fake/ { print "leak:" $1 } $0 == "ANTHROPIC_API_KEY=sk-ant-smoke-placeholder" { print "placeholder:" $1 } $0 == "CERT_CHECK_URL=https://${TLS_HOST}" { print "cert:" $1 }' >> '${mark}'`,
      'case " $* " in *" cp "*) for last; do :; done; : > "$last" ;; esac',
      "exit 0",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, "docker"), 0o755);
  writeFileSync(join(dir, ".env"), dotenv);
  const res = spawnSync(process.execPath, [SMOKE, ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: dir },
    timeout: 30_000,
  });
  const output = `${res.stdout}${res.stderr}`;
  const lines = existsSync(mark) ? readFileSync(mark, "utf8").split("\n") : null;
  return { res, output, lines };
}

const dotenv = (values: Record<string, string>) =>
  `${Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n")}\n`;

function expectNoValue(output: string) {
  expect(output).not.toContain("allow-fake");
  expect(output).not.toContain("deny-fake");
}

describe("livecheck --ops (B11, plan answer 9)", () => {
  it("stops before docker when an allowlisted value is missing, printing names only", () => {
    const { HEARTBEAT_URL: _h, BACKUP_AGE_RECIPIENT: _a, ...partial } = ALLOWLIST;
    const { res, output, lines } = run(dotenv({ ...partial, ...OUTSIDE }));
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("HEARTBEAT_URL");
    expect(res.stderr).toContain("BACKUP_AGE_RECIPIENT");
    expectNoValue(output);
    expect(lines).toBeNull();
  });

  it("counts an empty value as missing", () => {
    const { res, output, lines } = run(
      dotenv({ ...ALLOWLIST, ...OUTSIDE }).replace(/^HEARTBEAT_URL=.*$/m, "HEARTBEAT_URL="),
    );
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("HEARTBEAT_URL");
    expectNoValue(output);
    expect(lines).toBeNull();
  });

  it("hands compose the allowlist and nothing else from .env", () => {
    const { output, lines } = run(dotenv({ ...ALLOWLIST, ...OUTSIDE }));
    expect(lines, output).not.toBeNull();
    const seen = lines ?? [];
    for (const [name, value] of Object.entries(ALLOWLIST)) {
      expect(seen).toContain(value.includes("allow-fake") ? `allow:${name}` : `name:${name}`);
    }
    expect(seen.filter((l) => l.startsWith("leak:"))).toEqual([]);
    expect(seen).toContain("placeholder:ANTHROPIC_API_KEY");
    // --ops turns the alert channel on: neither .env's nor the script's ALERT_CHANNEL reaches it.
    expect(seen).not.toContain("name:ALERT_CHANNEL");
    // …and the off-site store: the script's BACKUP_OFFSITE=disabled is dropped too.
    expect(seen).not.toContain("name:BACKUP_OFFSITE");
    expectNoValue(output);
  });
});

/** One entry per docker call: its arguments and the marker lines of its environment. */
function calls(lines: string[] | null) {
  const out: { args: string; env: string[] }[] = [];
  for (const line of lines ?? []) {
    if (line.startsWith("args:")) out.push({ args: line.slice(5), env: [] });
    else if (line) out.at(-1)?.env.push(line);
  }
  return out;
}

const isUp = (args: string) => / up /.test(` ${args} `);

describe("livecheck --tls --ops (B17)", () => {
  it("mounts the exported root read-only into ops at the cert-check CA path", () => {
    const res = spawnSync(
      "docker",
      [
        ...["compose", "--env-file", "/dev/null", "-f", "docker-compose.yml"],
        ...["-f", "docker-compose.livecheck.yml", "-f", "docker-compose.livecheck-tls.yml"],
        ...["--profile", "tls", "config", "--no-interpolate", "--format", "json"],
      ],
      { encoding: "utf8" },
    );
    expect(res.status, res.stderr).toBe(0);
    const ops = JSON.parse(res.stdout).services.ops;
    expect(ops.volumes).toContainEqual(
      expect.objectContaining({
        type: "bind",
        source: expect.stringMatching(/\/var\/livecheck$/),
        target: "/app/var/tls",
        read_only: true,
      }),
    );
  });

  it("starts ops only after the root is exported, with CERT_CHECK_URL on the TLS origin", () => {
    const { lines, output } = run(dotenv({ ...ALLOWLIST, ...OUTSIDE }), [
      ...["--livecheck", "up", "--tls", "--host", TLS_HOST, "--ops"],
    ]);
    const all = calls(lines);
    const ups = all.filter((c) => isUp(c.args));
    expect(ups[0]?.args, output).toMatch(/--scale ops=0/);
    expect(ups[0]?.env).toContain("cert:CERT_CHECK_URL");
    const cp = all.findIndex((c) => / cp /.test(` ${c.args} `));
    const opsUp = all.findIndex((c) => isUp(c.args) && / --no-deps ops$/.test(c.args));
    expect(cp, output).toBeGreaterThan(-1);
    expect(opsUp, output).toBeGreaterThan(cp);
    expect(all[opsUp]?.env).toContain("cert:CERT_CHECK_URL");
    expectNoValue(output);
  });

  it("leaves the TLS live check without --ops as it was", () => {
    const { lines, output } = run(dotenv(OUTSIDE), [
      ...["--livecheck", "up", "--tls", "--host", TLS_HOST],
    ]);
    const all = calls(lines);
    const ups = all.filter((c) => isUp(c.args));
    expect(ups, output).toHaveLength(1);
    expect(ups[0]?.args).not.toMatch(/--scale/);
    expect(all.flatMap((c) => c.env)).not.toContain("cert:CERT_CHECK_URL");
  });
});
