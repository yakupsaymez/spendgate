import { spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { type AddressInfo, createServer, type Server } from "node:net";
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
  // Review 3 (D3): the live check's own Healthchecks address; it reaches ops as HEARTBEAT_URL.
  LIVECHECK_HEARTBEAT_URL: "https://hc.invalid/allow-fake-livecheck-heartbeat",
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
  // Production's heartbeat and object name never reach the live check (review 3, D3).
  HEARTBEAT_URL: "https://hc.invalid/deny-fake-production-heartbeat",
  BACKUP_S3_OBJECT_KEY: "deny-fake/backup.tar.age",
  // ADR-0016 §9: the test root is fixed in the live check's compose file, never read from .env.
  SIGNATURE_TEST_ROOT_FILE: "/deny-fake/test-root.pem",
};

const scratch: string[] = [];
afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const TLS_HOST = "livecheck.example";

/** The merged config the fake `docker compose config` prints: no published port by default. */
const CONFIG = { services: { api: { environment: { APP_ORIGIN: "http://localhost:1" } } } };
const published = (port: number) => ({
  services: {
    api: { ...CONFIG.services.api, ports: [{ host_ip: "127.0.0.1", published: String(port) }] },
  },
});

/**
 * Each docker call appends `args:<arguments>` (compose flags and paths only) and its environment
 * by name. `cp` writes an empty file at its destination, standing in for the exported root;
 * `config` prints `config` (the merged compose config).
 */
function run(dotenv: string, args = ["--livecheck", "up", "--ops"], config: object = CONFIG) {
  const dir = mkdtempSync(join(tmpdir(), "spendgate-livecheck-ops-"));
  scratch.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const mark = join(dir, "docker-called");
  writeFileSync(join(dir, "config.json"), JSON.stringify(config));
  const lcBeat = `HEARTBEAT_URL=${ALLOWLIST.LIVECHECK_HEARTBEAT_URL}`;
  writeFileSync(
    join(bin, "docker"),
    [
      "#!/bin/sh",
      `echo "args:$*" >> '${mark}'`,
      `env | awk -F= '{ print "name:" $1 } /allow-fake/ { print "allow:" $1 } /deny-fake/ { print "leak:" $1 } $0 == "ANTHROPIC_API_KEY=sk-ant-smoke-placeholder" { print "placeholder:" $1 } $0 == "CERT_CHECK_URL=https://${TLS_HOST}" { print "cert:" $1 } $0 == "${lcBeat}" { print "lcbeat:" $1 }' >> '${mark}'`,
      'case " $* " in *" cp "*) for last; do :; done; : > "$last" ;; esac',
      `case " $* " in *" config "*) cat '${join(dir, "config.json")}' ;; esac`,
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
    const { LIVECHECK_HEARTBEAT_URL: _h, BACKUP_AGE_RECIPIENT: _a, ...partial } = ALLOWLIST;
    const { res, output, lines } = run(dotenv({ ...partial, ...OUTSIDE }));
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("LIVECHECK_HEARTBEAT_URL");
    expect(res.stderr).toContain("BACKUP_AGE_RECIPIENT");
    expectNoValue(output);
    expect(lines).toBeNull();
  });

  it("counts an empty value as missing", () => {
    const { res, output, lines } = run(
      dotenv({ ...ALLOWLIST, ...OUTSIDE }).replace(
        /^LIVECHECK_HEARTBEAT_URL=.*$/m,
        "LIVECHECK_HEARTBEAT_URL=",
      ),
    );
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("LIVECHECK_HEARTBEAT_URL");
    expectNoValue(output);
    expect(lines).toBeNull();
  });

  it("hands compose the allowlist and nothing else from .env", () => {
    const { output, lines } = run(dotenv({ ...ALLOWLIST, ...OUTSIDE }));
    expect(lines, output).not.toBeNull();
    const seen = lines ?? [];
    // Review 3 (D3): LIVECHECK_HEARTBEAT_URL reaches compose as HEARTBEAT_URL, under no other name.
    const as = (name: string) => (name === "LIVECHECK_HEARTBEAT_URL" ? "HEARTBEAT_URL" : name);
    for (const [name, value] of Object.entries(ALLOWLIST)) {
      expect(seen).toContain(value.includes("allow-fake") ? `allow:${as(name)}` : `name:${name}`);
    }
    expect(seen).not.toContain("name:LIVECHECK_HEARTBEAT_URL");
    expect(seen).toContain("lcbeat:HEARTBEAT_URL");
    // …and no object name at all: the live check's is fixed in its compose file (review Ö1).
    expect(seen).not.toContain("name:BACKUP_S3_OBJECT_KEY");
    expect(seen).not.toContain("name:SIGNATURE_TEST_ROOT_FILE");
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

// Review 3 (D3), #106: the default stack and the live check collide only on host ports (images,
// volumes and networks carry the project name). A port the merged config would publish that is
// taken stops `up` before anything starts; a free one starts as before.
describe("livecheck up: host port guard (#106)", () => {
  const listening: Server[] = [];
  afterEach(() => {
    for (const s of listening.splice(0)) s.close();
  });
  async function takenPort() {
    const server = createServer();
    listening.push(server);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return (server.address() as AddressInfo).port;
  }

  it.each([
    ["plain", ["--livecheck", "up"]],
    ["TLS", ["--livecheck", "up", "--tls", "--host", TLS_HOST]],
  ])("a taken published port stops the %s live check before up", async (_name, args) => {
    const port = await takenPort();
    const { res, output, lines } = run(dotenv(OUTSIDE), args, published(port));
    expect(res.status, output).not.toBe(0);
    expect(res.stderr).toContain(`port ${port}`);
    expect(calls(lines).filter((c) => isUp(c.args))).toEqual([]);
  });

  // Review D-c: the proxy's 80/443 cannot be moved, so its message asks to stop what holds the
  // port instead of offering --port/--mail-port; the API's message still offers them.
  it("a taken proxy port asks to stop its holder, never to pick another port", async () => {
    const port = await takenPort();
    const proxy = { services: { proxy: { ports: [{ published: String(port) }] } } };
    const tls = ["--livecheck", "up", "--tls", "--host", TLS_HOST];
    const { res, output, lines } = run(dotenv(OUTSIDE), tls, proxy);
    expect(res.status, output).not.toBe(0);
    expect(res.stderr).toContain(`port ${port} (proxy)`);
    expect(res.stderr).toMatch(/stop what uses it/);
    expect(res.stderr).not.toMatch(/--port|--mail-port/);
    expect(calls(lines).filter((c) => isUp(c.args))).toEqual([]);
    const api = run(dotenv(OUTSIDE), ["--livecheck", "up"], published(port));
    expect(api.res.stderr).toMatch(/--port N/);
  });

  it("a free published port starts as before", async () => {
    const port = await takenPort();
    for (const s of listening.splice(0)) await new Promise((r) => s.close(r));
    const { output, lines } = run(dotenv(OUTSIDE), ["--livecheck", "up"], published(port));
    expect(
      calls(lines).filter((c) => isUp(c.args)),
      output,
    ).toHaveLength(1);
  });
});
