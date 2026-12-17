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

function run(dotenv: string) {
  const dir = mkdtempSync(join(tmpdir(), "spendgate-livecheck-ops-"));
  scratch.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const mark = join(dir, "docker-called");
  writeFileSync(
    join(bin, "docker"),
    [
      "#!/bin/sh",
      `env | awk -F= '{ print "name:" $1 } /allow-fake/ { print "allow:" $1 } /deny-fake/ { print "leak:" $1 } $0 == "ANTHROPIC_API_KEY=sk-ant-smoke-placeholder" { print "placeholder:" $1 }' >> '${mark}'`,
      "exit 0",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, "docker"), 0o755);
  writeFileSync(join(dir, ".env"), dotenv);
  const res = spawnSync(process.execPath, [SMOKE, "--livecheck", "up", "--ops"], {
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
