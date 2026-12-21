import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// AC22.3, K4 (ADR-0015 §4): scripts/secret-scan.mjs. Every value here is fake: the "private key"
// only has the shape of an age identity (prefix + 58 bech32 characters), it was never generated.
// The report names places and variables, never a value.

const SCAN = resolve("scripts/secret-scan.mjs");
const FAKE_KEY = `AGE-SECRET-KEY-1${"QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L".repeat(2).slice(0, 58)}`;

const DOTENV = {
  POSTGRES_PASSWORD: "fake-pg-password-in-dump",
  HEARTBEAT_URL: "https://hc.invalid/fake-ping-in-archive",
  // Review D-d: the live check's own Healthchecks address is a secret too.
  LIVECHECK_HEARTBEAT_URL: "https://hc.invalid/fake-livecheck-beat-in-archive",
  SMTP_PASS: "fake7ch", // 7 characters: below the 8-character floor, never compared
  ALERT_SMTP_PASS: "fake-alert-pass-nowhere",
  UNLISTED_NAME: "fake-unlisted-value-in-archive",
};

const scratch: string[] = [];
afterAll(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tree() {
  const root = mkdtempSync(join(tmpdir(), "spendgate-secret-scan-"));
  scratch.push(root);
  writeFileSync(
    join(root, ".env"),
    Object.entries(DOTENV)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n"),
  );
  return root;
}

/** A fake `docker` that answers the scan's calls and records their arguments. */
function fakeDocker(root: string, planted: boolean) {
  const bin = join(root, "bin");
  mkdirSync(bin, { recursive: true });
  const key = planted ? FAKE_KEY : "nothing-here";
  writeFileSync(
    join(bin, "docker"),
    [
      "#!/bin/sh",
      `echo "$*" >> '${join(root, "docker-args")}'`,
      'case "$1" in',
      "  ps) echo c1 ;;",
      `  inspect) printf '[{"Name":"/probe-c1","Config":{"Env":["HOLDER=${key}","PATH=/bin"]}}]' ;;`,
      `  export) printf 'tar-bytes ${key} more' ;;`,
      "  volume) echo probe_vol ;;",
      `  run) printf 'tar-bytes ${key} more' ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, "docker"), 0o755);
  return bin;
}

function scan(root: string, extra: string[] = [], env: Record<string, string> = {}, bin = "") {
  const res = spawnSync(
    process.execPath,
    [SCAN, "--root", root, "--env-file", join(root, ".env"), ...extra],
    {
      encoding: "utf8",
      env: { PATH: `${bin ? `${bin}:` : ""}${process.env.PATH}`, ...env },
      timeout: 60_000,
    },
  );
  const output = `${res.stdout}${res.stderr}`;
  expect(output).not.toContain(FAKE_KEY);
  for (const value of Object.values(DOTENV)) expect(output).not.toContain(value);
  return { res, output };
}

describe("secret-scan: the private key pattern (AC22.3, K4)", () => {
  it("finds a key planted in a file and in an environment variable, naming only the place", () => {
    const root = tree();
    mkdirSync(join(root, "var", "deep"), { recursive: true });
    writeFileSync(join(root, "var", "deep", "note.txt"), `before ${FAKE_KEY} after`);
    const { res, output } = scan(root, ["--no-docker"], { PLANTED_HOLDER: FAKE_KEY });
    expect(res.status).toBe(1);
    expect(output).toContain("private key in file var/deep/note.txt");
    expect(output).toContain("private key in env PLANTED_HOLDER");
  });

  it("finds a key split across two read chunks (64 KiB)", () => {
    const root = tree();
    writeFileSync(join(root, "big.bin"), `${"x".repeat(65_536 - 30)}${FAKE_KEY}${"y".repeat(100)}`);
    const { res, output } = scan(root, ["--no-docker"]);
    expect(res.status).toBe(1);
    expect(output).toContain("private key in file big.bin");
  });

  it("passes a clean tree, skipping node_modules and .git, and ignores the bare prefix", () => {
    const root = tree();
    for (const dir of ["node_modules/pkg", ".git/objects"]) {
      mkdirSync(join(root, dir), { recursive: true });
      writeFileSync(join(root, dir, "vector.txt"), FAKE_KEY);
    }
    writeFileSync(join(root, "doc.md"), "the identity starts with AGE-SECRET-KEY-1");
    const { res, output } = scan(root, ["--no-docker"]);
    expect(res.status, output).toBe(0);
    expect(output).toContain("secret-scan: OK");
  });

  it("scans every container's environment and file system and every volume, read-only", () => {
    const root = tree();
    const { res, output } = scan(root, [], {}, fakeDocker(root, true));
    expect(res.status).toBe(1);
    expect(output).toContain("private key in container probe-c1 env HOLDER");
    expect(output).toContain("private key in container probe-c1 file system");
    expect(output).toContain("private key in volume probe_vol");
    const args = execFileSync("cat", [join(root, "docker-args")], { encoding: "utf8" });
    expect(args).toMatch(/^run --rm --network none -v probe_vol:\/v:ro /m);
  });

  it("passes when no container or volume holds the key", () => {
    const root = tree();
    const { res, output } = scan(root, [], {}, fakeDocker(root, false));
    expect(res.status, output).toBe(0);
  });

  it("AC23B.7: prints exit code and stderr length, never stderr text", () => {
    const root = tree();
    const bin = join(root, "bin");
    mkdirSync(bin, { recursive: true });
    const leak = "/srv/private/leaked-path-17";
    writeFileSync(
      join(bin, "docker"),
      [
        "#!/bin/sh",
        'case "$1" in',
        "  ps) echo c1 ;;",
        `  inspect) printf '[{"Name":"/probe-c1","Config":{"Env":["PATH=/bin"]}}]' ;;`,
        `  export) echo '${leak}' >&2; exit 3 ;;`,
        "esac",
        "",
      ].join("\n"),
    );
    chmodSync(join(bin, "docker"), 0o755);
    const { res, output } = scan(root, [], {}, bin);
    expect(res.status).toBe(2);
    expect(output).toContain(
      `secret-scan: docker export exited 3, stderr ${Buffer.byteLength(`${leak}\n`)} bytes`,
    );
    expect(output).not.toContain(leak);
  });
});

describe("secret-scan: inside the plain backups (AC22.3, plan answer 8)", () => {
  const DB = "spendgate_secretscan_test";
  const url = new URL(process.env.DATABASE_URL as string);
  const PGPASSWORD = decodeURIComponent(url.password);
  let root = "";

  beforeAll(async () => {
    root = tree();
    const stamp = join(root, "backups", "20261217T030000Z");
    mkdirSync(join(stamp, "files"), { recursive: true });
    const admin = postgres(url.toString(), { max: 1, onnotice: () => {} });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.unsafe(`CREATE DATABASE ${DB}`);
    await admin.end();
    const target = new URL(url);
    target.pathname = `/${DB}`;
    const db = postgres(target.toString(), { max: 1, onnotice: () => {} });
    await db`CREATE TABLE probe (v text)`;
    await db`INSERT INTO probe VALUES (${DOTENV.POSTGRES_PASSWORD})`;
    await db.end();
    target.password = "";
    execFileSync("pg_dump", ["-Fc", "-f", join(stamp, "db.dump"), target.toString()], {
      env: { ...process.env, PGPASSWORD },
    });
    writeFileSync(
      join(stamp, "files", "blob"),
      [
        DOTENV.HEARTBEAT_URL,
        DOTENV.LIVECHECK_HEARTBEAT_URL,
        DOTENV.SMTP_PASS,
        DOTENV.UNLISTED_NAME,
        FAKE_KEY,
      ].join("\n"),
    );
    execFileSync("tar", ["-czf", join(stamp, "files.tar.gz"), "-C", join(stamp, "files"), "."]);
    rmSync(join(stamp, "files"), { recursive: true });
    // Review 2(a): ops writes its own copies to backups/ops/<stamp>.
    cpSync(stamp, join(root, "backups", "ops", "20261217T040000Z"), { recursive: true });
  });

  afterAll(async () => {
    const admin = postgres(url.toString(), { max: 1, onnotice: () => {} });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.end();
  });

  it("names the listed .env values (8+ characters) and the key found in the dump or archive", () => {
    const { res, output } = scan(root, ["--no-docker"], { PGPASSWORD });
    expect(res.status).toBe(1);
    expect(output).toContain("POSTGRES_PASSWORD in backup 20261217T030000Z");
    expect(output).toMatch(/(^|[^_])HEARTBEAT_URL in backup 20261217T030000Z/m);
    expect(output).toContain("LIVECHECK_HEARTBEAT_URL in backup 20261217T030000Z");
    expect(output).toContain("private key in backup 20261217T030000Z");
    expect(output).not.toContain("SMTP_PASS in backup");
    expect(output).not.toContain("ALERT_SMTP_PASS in backup");
    expect(output).not.toContain("UNLISTED_NAME");
  });

  it("scans ops' own copies in backups/ops/<stamp> as well (review 2(a))", () => {
    const { res, output } = scan(root, ["--no-docker"], { PGPASSWORD });
    expect(res.status).toBe(1);
    expect(output).toContain("POSTGRES_PASSWORD in backup 20261217T040000Z");
    expect(output).toContain("private key in backup 20261217T040000Z");
    expect(output).not.toContain("in backup ops");
  });
});
