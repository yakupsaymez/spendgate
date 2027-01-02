#!/usr/bin/env node
// Container smoke test (AC14.1, AC14.2) and the empty-installation live check. Node built-ins only;
// the host-only smoke-einvoice.mjs (ADR-0016 §9) needs node_modules, so CI runs `npm ci` first.
//
//   node scripts/smoke.mjs                       build, start, seed, run the client, always `down -v`
//   node scripts/smoke.mjs --client              inside the compose network (docker-compose.smoke.yml)
//   node scripts/smoke.mjs --healthz             inside the network: only the /healthz poll
//   node scripts/smoke.mjs --livecheck up|down|retention|logs [--port N] [--tls [--host H]]
//   node scripts/smoke.mjs --plan                print the plan as JSON (tests/smoke.test.ts)
//
// docker compose never inherits this process's environment: it gets PATH, HOME, DOCKER_* and the
// placeholders below, and `--env-file /dev/null`, so neither a shell export nor .env reaches the
// interpolation. The placeholder ANTHROPIC_* key satisfies production config (ADR-0007 §7); the
// smoke network has no egress, so it is never sent anywhere. The livecheck stack DOES have egress
// (#61): never upload a document there.
import { spawnSync } from "node:child_process";
import { approvalChain, CHAIN, login, signatureAlertMailed } from "./smoke-chain.mjs";

const HEALTHZ_DEADLINE_MS = 120_000;

/** AC14.2: every main list endpoint, one per GET list route (src/contracts/api-prefixes.ts). */
const LIST_ENDPOINTS = [
  "/auth/me",
  "/documents",
  "/departments",
  "/envelopes",
  "/desk",
  "/budget/ledger",
  "/budget/month",
  "/budget/entries",
  "/budget/entries.csv",
  "/admin/users",
  "/admin/departments",
];
const UNLISTED = {
  "/approvals": "token-addressed, not a list; the AC16.7 approval chain approves through it",
  "/healthz": "polled separately before login (AC14.1)",
};

const STACKS = {
  smoke: {
    project: "spendgate-smoke",
    override: "docker-compose.smoke.yml",
    admin: { email: "finance@smoke.local", password: "smoke-placeholder-pass" },
  },
  livecheck: {
    project: "spendgate-livecheck",
    override: "docker-compose.livecheck.yml",
    admin: { email: "finance@livecheck.local", password: "livecheck-pass-1234" },
    // B11: without --ops no alert channel and no off-site store (local backups only).
    env: { ALERT_CHANNEL: "disabled", BACKUP_OFFSITE: "disabled" },
  },
};

/** The only environment docker compose sees (K3). */
function composeEnv(stack, inherited, httpPort) {
  const env = {};
  for (const [k, v] of Object.entries(inherited)) {
    if ((k === "PATH" || k === "HOME" || k.startsWith("DOCKER_")) && v !== undefined) env[k] = v;
  }
  Object.assign(env, {
    POSTGRES_PASSWORD: `${stack.project}-placeholder-pg`,
    ANTHROPIC_API_KEY: "sk-ant-smoke-placeholder",
    ANTHROPIC_MODEL: "smoke-placeholder-model",
    // AC15.10: production-required; the G15.3 test recipient (N2), shared by smoke and livecheck.
    COMPANY_TAX_ID: "1234567890",
    SPENDGATE_ADMIN_EMAIL: stack.admin.email,
    SPENDGATE_ADMIN_PASSWORD: stack.admin.password,
  });
  // ADR-0015 §5 (E3, B11): production needs an alert channel. Smoke's is Mailpit, set in its
  // override; the live check without --ops disables it here.
  Object.assign(env, stack.env);
  if (httpPort !== undefined) env.SPENDGATE_HTTP_PORT = String(httpPort);
  return env;
}

function compose(stack, env, args, { capture = false } = {}) {
  const base = ["compose", "-p", stack.project, "--env-file", "/dev/null"];
  base.push("-f", "docker-compose.yml");
  // A stack may stack several override files and enable profiles (the TLS live check, ADR-0014).
  for (const file of [stack.override].flat()) base.push("-f", file);
  for (const profile of stack.profiles ?? []) base.push("--profile", profile);
  const res = spawnSync("docker", [...base, ...args], {
    env,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(
      `docker compose ${args[0]} exited ${res.status}${capture ? `: ${res.stderr}` : ""}`,
    );
  }
  return res.stdout ?? "";
}

/** APP_ORIGIN as the merged, interpolated config has it (placeholders only; never printed). */
function appOrigin(stack, env) {
  const config = JSON.parse(compose(stack, env, ["config", "--format", "json"], { capture: true }));
  const origin = config.services?.api?.environment?.APP_ORIGIN;
  if (!origin) throw new Error("APP_ORIGIN missing from the merged compose config");
  return origin;
}

function assertMigrated(stack, env) {
  const out = compose(stack, env, ["ps", "-a", "--format", "json", "migrate"], { capture: true });
  const rows = out
    .trim()
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => JSON.parse(line));
  const migrate = rows.find((r) => r.Service === "migrate");
  if (migrate?.State !== "exited" || migrate.ExitCode !== 0) {
    throw new Error(`migrate did not finish cleanly: ${JSON.stringify(migrate ?? null)}`);
  }
  console.log("smoke: migrate exited 0");
}

/**
 * AC14.1 on the host clock, from `up -d` returning. The network has no host port, so a one-off
 * client polls from inside; its container start is included, so the number is an upper bound.
 */
function hostHealthz(stack, env) {
  const upReturned = Date.now();
  compose(stack, env, ["run", "--rm", "smoke", "node", "/smoke/smoke.mjs", "--healthz"]);
  const ms = Date.now() - upReturned;
  if (ms > HEALTHZ_DEADLINE_MS) throw new Error(`/healthz took ${ms} ms after \`up -d\` returned`);
  console.log(
    `smoke: /healthz 200 within ${ms} ms of \`up -d\` returning (host clock, upper bound)`,
  );
}

async function hostSmoke() {
  const stack = STACKS.smoke;
  const env = composeEnv(stack, process.env);
  let failed = false;
  try {
    // ADR-0015 §4 (C7 part 3): host only, so the in-network client never loads it.
    const offsite = await import("./smoke-offsite.mjs");
    const keys = await offsite.prepareOffsite(stack, env, compose);
    // ADR-0016 §9: host only too; the client uploads the signed copy compose mounts (AC16.7).
    (await import("./smoke-einvoice.mjs")).writeSignedEinvoice();
    compose(stack, env, ["up", "--build", "-d"]);
    hostHealthz(stack, env);
    assertMigrated(stack, env);
    compose(stack, env, ["run", "--rm", "seed"]);
    const origin = appOrigin(stack, env);
    compose(stack, env, ["run", "--rm", "-e", `SMOKE_ORIGIN=${origin}`, "smoke"]);
    assertNoLlmCall(stack, env);
    await offsite.checkOffsite(stack, env, compose, keys);
    console.log("smoke: OK");
  } catch (err) {
    failed = true;
    console.error(`smoke: FAILED: ${err.message}`);
    try {
      compose(stack, env, ["logs", "--no-color"]);
    } catch (logErr) {
      console.error(`smoke: could not print logs: ${logErr.message}`);
    }
  } finally {
    compose(stack, env, ["down", "-v", "--remove-orphans"]);
  }
  process.exit(failed ? 1 : 0);
}

// ---- inside the compose network ----------------------------------------------------------------

const API = "http://api:3000";

async function waitForHealthz() {
  const started = Date.now();
  for (;;) {
    try {
      const res = await fetch(`${API}/healthz`, { signal: AbortSignal.timeout(3_000) });
      if (res.status === 200) return Date.now() - started;
    } catch {
      // not up yet
    }
    if (Date.now() - started > HEALTHZ_DEADLINE_MS) {
      throw new Error(`/healthz not 200 within ${HEALTHZ_DEADLINE_MS / 1000} s`);
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
}

/** Runtime check behind the structural one: the network really has no route out. */
async function assertNoEgress() {
  const reached = await fetch("https://api.anthropic.com", { signal: AbortSignal.timeout(5_000) })
    .then(() => true)
    .catch(() => false);
  if (reached) throw new Error("the smoke network reached api.anthropic.com: egress is open");
}

async function client() {
  const { SMOKE_ORIGIN: origin, SMOKE_EMAIL: email, SMOKE_PASSWORD: password } = process.env;
  if (!origin || !email || !password) throw new Error("SMOKE_ORIGIN, SMOKE_EMAIL, SMOKE_PASSWORD");
  const ms = await waitForHealthz();
  console.log(`smoke: /healthz 200 after ${ms} ms (limit ${HEALTHZ_DEADLINE_MS} ms)`);
  // ADR-0015 §6, B11: alerts go to Mailpit; smoke has no heartbeat.
  const health = await (await fetch(`${API}/healthz`)).json();
  if (health.alerts !== "configured" || health.heartbeat !== "none") {
    throw new Error(`/healthz alerts=${health.alerts} heartbeat=${health.heartbeat}`);
  }
  console.log("smoke: /healthz alerts configured, heartbeat none");
  // ADR-0016 §9: docker-compose.smoke.yml pins the test root; production says "production".
  if (health.signature !== "test-root") throw new Error(`/healthz signature=${health.signature}`);
  console.log("smoke: /healthz signature test-root");
  const alertMs = await signatureAlertMailed();
  console.log(`smoke: signature_test_root alert in Mailpit after ${alertMs} ms`);
  await assertNoEgress();
  console.log("smoke: no egress from the compose network");

  const anonymous = await fetch(`${API}/desk`);
  if (anonymous.status !== 401) throw new Error(`GET /desk without a cookie: ${anonymous.status}`);
  console.log("smoke: GET /desk without a cookie 401"); // #64

  // A browser would keep the Secure cookie only over HTTPS or localhost; this client is not a
  // browser, so it carries the cookie itself. Origin equals APP_ORIGIN, as a browser's would.
  const cookie = await login(API, origin, email, password);
  console.log("smoke: POST /auth/login 200 with a session cookie");

  for (const path of LIST_ENDPOINTS) {
    const res = await fetch(`${API}${path}`, { headers: { cookie } });
    const type = res.headers.get("content-type") ?? "";
    await res.arrayBuffer();
    if (res.status !== 200) throw new Error(`GET ${path}: ${res.status}`);
    if (path.endsWith(".csv") && !type.startsWith("text/csv")) {
      throw new Error(`GET ${path}: content-type ${type}`);
    }
    console.log(`smoke: GET ${path} 200`);
  }
  await approvalChain(API, origin, cookie);
}

/**
 * AC16.7: the LLM provider was never called. The network has no egress (assertNoEgress), and the
 * API never logged an extraction attempt: the Anthropic adapter logs every failed call, and with
 * no route out any call would fail.
 */
function assertNoLlmCall(stack, env) {
  const logs = compose(stack, env, ["logs", "--no-color", "--no-log-prefix", "api"], {
    capture: true,
  });
  // ADR-0014: every API line is JSON; a line that is not would hide from the `msg` check.
  const lines = logs
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error(`the API wrote a non-JSON log line: ${line.slice(0, 120)}`);
      }
    });
  if (!lines.some((l) => l.msg === "request")) throw new Error("the API logged no request line");
  if (lines.some((l) => String(l.msg).startsWith("llm.extract"))) {
    throw new Error("the API logged an LLM extraction attempt");
  }
  console.log(`smoke: ${lines.length} JSON log lines, no LLM extraction attempt`);
}

async function main(argv) {
  if (argv[0] === "--plan") {
    const stack = STACKS[argv[1] ?? "smoke"];
    if (!stack) throw new Error(`unknown stack: ${argv[1]}`);
    const env = composeEnv(stack, process.env);
    const plan = {
      env,
      endpoints: LIST_ENDPOINTS,
      unlisted: UNLISTED,
      healthzDeadlineMs: HEALTHZ_DEADLINE_MS,
      chain: CHAIN,
    };
    console.log(JSON.stringify(plan));
  } else if (argv[0] === "--client") await client();
  else if (argv[0] === "--healthz") {
    console.log(`smoke: /healthz 200 after ${await waitForHealthz()} ms (client clock)`);
  } else if (argv[0] === "--livecheck") {
    // Host only: the in-network client never loads smoke-livecheck.mjs (it is not mounted there).
    const { livecheck } = await import("./smoke-livecheck.mjs");
    const portAt = argv.indexOf("--port");
    const port = portAt === -1 ? undefined : Number(argv[portAt + 1]);
    await livecheck(argv.slice(1), port, { STACKS, composeEnv, compose, appOrigin });
  } else if (argv.length === 0) await hostSmoke();
  else throw new Error(`unknown arguments: ${argv.join(" ")}`);
}

main(process.argv.slice(2)).catch((err) => {
  console.error(`smoke: ${err.message}`);
  process.exit(1);
});
