// `node scripts/smoke.mjs --livecheck …`: the empty installation for live checks (project
// `spendgate-livecheck`). Split out of smoke.mjs (Slice 21, 350-line cap). smoke.mjs imports this
// module dynamically, only on the host and only for `--livecheck`, so the in-network smoke client
// (docker-compose.smoke.yml mounts smoke.mjs and smoke-chain.mjs only) never loads it.
// The compose helpers come in as an argument: this module never runs smoke.mjs's main.
//
// `--tls [--host <name>] [--mail-port N]` (ADR-0014): adds docker-compose.livecheck-tls.yml and
// the `tls` profile (Caddy on 80/443 with a local CA), APP_ORIGIN https://<host> and
// TRUST_PROXY=true. The FINANCE password is random per run and printed only when the seed
// created the account; it is never written to a file. root.crt is copied to var/livecheck/ for
// the second device.
//
// `--samples` (AC26.7, ADR-0026 §5), with or without `--tls`: after the seed, writes sample PDFs
// with read fields, the quarantine reasons and an OPERATOR (src/db/livecheck-samples.ts).
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { connect as netConnect } from "node:net";
import { dirname } from "node:path";
import { livecheckOpsEnv } from "./livecheck-env.mjs";

/**
 * ADR-0013 §3 (Slice 20): `--livecheck retention <mark|clean> [--apply] [--days N]
 * [--grace-hours N]` runs the job in a one-off `api` container: same image, same interpolated
 * environment (composeEnv) and the same `storage` volume as the running API.
 */
function retentionArgs(argv) {
  const [job, ...rest] = argv;
  if (job !== "mark" && job !== "clean") throw new Error("--livecheck retention <mark|clean>");
  const run = ["run", "--rm", "--no-deps"];
  const tail = [job];
  for (let i = 0; i < rest.length; i += 1) {
    const flag = rest[i];
    if (flag === "--apply") tail.push("--apply");
    else if (flag === "--days" || flag === "--grace-hours") {
      i += 1;
      const value = rest[i];
      if (!/^\d+$/.test(value ?? "")) throw new Error(`${flag} needs a whole number`);
      const name = flag === "--days" ? "DISCARDED_RETENTION_DAYS" : "FILE_CLEANUP_GRACE_HOURS";
      run.push("-e", `${name}=${value}`);
    } else if (flag === "--port") i += 1;
    else throw new Error(`unknown retention argument: ${flag}`);
  }
  return [...run, "api", "node", "dist-server/file-retention.mjs", ...tail];
}

// ---- TLS (ADR-0014, Slice 21) -------------------------------------------------------------------

const TLS_OVERRIDE = "docker-compose.livecheck-tls.yml";
const ROOT_IN_PROXY = "/data/caddy/pki/authorities/local/root.crt";
const ROOT_ON_HOST = "var/livecheck/root.crt";
const HOST_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

function flag(argv, name) {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

/**
 * `--host <name>`, else this Mac's Bonjour name (`scutil --get LocalHostName` + `.local`). Lower
 * case: env.ts wants a bare origin and URL lowercases the host (G21.1).
 */
function tlsHost(argv) {
  let name = flag(argv, "--host");
  if (!name) {
    const res = spawnSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8" });
    if (res.status !== 0) throw new Error("--tls needs --host <name> (scutil is macOS only)");
    name = `${res.stdout.trim()}.local`;
  }
  const host = name.toLowerCase();
  if (!HOST_NAME.test(host)) throw new Error(`not a host name: ${host}`);
  return host;
}

/** The TLS stack: both overrides, the `tls` profile and a password made for this run only. */
function tlsStack(base) {
  const password = randomBytes(18).toString("base64url");
  return {
    ...base,
    override: [base.override, TLS_OVERRIDE],
    profiles: ["tls"],
    admin: { ...base.admin, password },
  };
}

function tlsEnv(env, host) {
  return {
    ...env,
    SPENDGATE_TLS_HOST: host,
    SPENDGATE_APP_ORIGIN: `https://${host}`,
    SPENDGATE_TRUST_PROXY: "true",
  };
}

function portTaken(port) {
  return new Promise((resolve) => {
    const socket = netConnect({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

/**
 * #106, review 3 (D3): the default `spendgate` stack and the live check share no image, volume,
 * network or container name (all carry the project name); they collide only on host ports (API
 * 3200, and with --tls Mailpit 8125 and the proxy's 80/443). Every port the merged config would
 * publish must be free, else the run stops before anything starts. A running production stack
 * does not block a live check on other ports (`--port N`, `--mail-port N`). Limits (review D-c,
 * RUNBOOK): the probe is 127.0.0.1 only; `up` on a running live check is refused; 80/443 are fixed.
 */
async function assertPortsFree(compose, stack, env) {
  const config = JSON.parse(compose(stack, env, ["config", "--format", "json"], { capture: true }));
  for (const [service, def] of Object.entries(config.services ?? {})) {
    for (const { published } of def.ports ?? []) {
      if (published && (await portTaken(Number(published)))) {
        const fix =
          service === "proxy"
            ? "This port is fixed: stop what uses it, then run again"
            : "Pick another with --port N (api) or --mail-port N (mailpit)";
        throw new Error(
          `port ${published} (${service}) is in use on this machine; nothing was started. ${fix}`,
        );
      }
    }
  }
}

/** One request to the proxy on 127.0.0.1, addressed (Host, SNI) to `host`; https verifies `ca`. */
function proxyRequest({ host, scheme, path, method = "GET", headers = {}, body, ca }) {
  const lib = scheme === "https" ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        host: "127.0.0.1",
        port: scheme === "https" ? 443 : 80,
        path,
        method,
        servername: host,
        ca,
        headers: { host, ...headers },
        timeout: 10_000,
      },
      (res) => {
        let text = "";
        res.on("data", (c) => {
          text += c;
        });
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
      },
    );
    req.once("timeout", () => req.destroy(new Error(`${scheme} ${path} timed out`)));
    req.once("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function exportRoot(compose, stack, env) {
  for (let i = 0; i < 60; i += 1) {
    try {
      compose(stack, env, ["exec", "-T", "proxy", "test", "-f", ROOT_IN_PROXY], { capture: true });
      mkdirSync(dirname(ROOT_ON_HOST), { recursive: true });
      // Only the public root leaves the volume; root.key never does (ADR-0014 §2).
      compose(stack, env, ["cp", `proxy:${ROOT_IN_PROXY}`, ROOT_ON_HOST], { capture: true });
      return readFileSync(ROOT_ON_HOST);
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("the proxy made no local CA root within 30 s");
}

/** AC21.1–21.3 from this machine: 308 to https, /healthz through TLS, a Secure session cookie. */
async function selfCheck(host, ca, admin, seeded) {
  const plain = await proxyRequest({ host, scheme: "http", path: "/approve/livecheck" });
  const location = String(plain.headers.location ?? "");
  if (plain.status !== 308 || !location.startsWith(`https://${host}/`)) {
    throw new Error(`http:// gave ${plain.status} ${location}, not a 308 to https`);
  }
  console.log(`livecheck: http:// → ${plain.status} ${location}`);
  let health;
  for (let i = 0; i < 120 && health?.status !== 200; i += 1) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1000));
    health = await proxyRequest({ host, scheme: "https", path: "/healthz", ca }).catch(() => null);
  }
  if (health?.status !== 200) throw new Error("https /healthz did not answer 200 within 120 s");
  console.log(`livecheck: https /healthz 200, X-Request-Id ${health.headers["x-request-id"]}`);
  if (!seeded) {
    console.log("livecheck: login check skipped (the account existed before this run)");
    return;
  }
  const login = await proxyRequest({
    host,
    scheme: "https",
    path: "/auth/login",
    method: "POST",
    ca,
    headers: { "content-type": "application/json", origin: `https://${host}` },
    body: JSON.stringify({ email: admin.email, password: admin.password }),
  });
  const cookie = String(login.headers["set-cookie"] ?? "");
  const flags = ["Secure", "HttpOnly", "SameSite=Strict"];
  if (login.status !== 200 || !flags.every((f) => cookie.includes(f))) {
    throw new Error(`https login gave ${login.status}; cookie flags ${flags.join(", ")} expected`);
  }
  console.log(`livecheck: https login 200, session cookie ${flags.join("; ")}`);
}

/** Built before anything starts, so a build error leaves no half-made stack behind. */
function buildSamples() {
  const res = spawnSync("npm", ["run", "build:samples"], { stdio: "inherit" });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error("npm run build:samples failed; nothing was started");
}

async function upTls(argv, stack, env, tools) {
  const host = tlsHost(argv);
  const tls = tlsStack(stack);
  const mailPort = flag(argv, "--mail-port") ?? "8125";
  if (!/^\d+$/.test(mailPort)) throw new Error("--mail-port needs a port number");
  const tenv = tlsEnv(
    { ...env, SPENDGATE_ADMIN_PASSWORD: tls.admin.password, SPENDGATE_MAILPIT_PORT: mailPort },
    host,
  );
  // B17: with --ops, cert-check runs against the proxy with the exported root. ops waits until
  // the root exists, so its first run does not mail a "CA missing" failure.
  const ops = argv.includes("--ops");
  if (ops) tenv.CERT_CHECK_URL = `https://${host}`;
  await assertPortsFree(tools.compose, tls, tenv);
  const samples = argv.includes("--samples");
  if (samples) buildSamples();
  mkdirSync(dirname(ROOT_ON_HOST), { recursive: true });
  tools.compose(tls, tenv, ["up", "--build", "-d", ...(ops ? ["--scale", "ops=0"] : [])]);
  let seeded = true;
  try {
    tools.compose(tls, tenv, ["run", "--rm", "seed"]);
  } catch {
    seeded = false;
  }
  if (samples && seeded) tools.compose(tls, tenv, ["run", "--rm", "samples"]);
  else if (samples) console.log("livecheck: no samples; the installation is not a new one");
  const ca = await exportRoot(tools.compose, tls, tenv);
  if (ops) tools.compose(tls, tenv, ["up", "-d", "--no-deps", "ops"]);
  await selfCheck(host, ca, tls.admin, seeded);
  console.log(`livecheck: ${tools.appOrigin(tls, tenv)} (TLS, local CA)`);
  if (seeded) {
    console.log(`livecheck: FINANCE ${tls.admin.email} / ${tls.admin.password} (this run only)`);
  } else {
    console.log("livecheck: the seed did not create FINANCE (see its output above); no password");
    console.log("livecheck: if an account already existed, its password is the earlier run's");
  }
  console.log(`livecheck: root certificate for the second device: ${ROOT_ON_HOST}`);
  console.log(`livecheck: Mailpit http://127.0.0.1:${mailPort} (this machine only)`);
  console.log(
    `livecheck: npm run cert:check -- --url https://${host} --ca ${ROOT_ON_HOST} --address 127.0.0.1`,
  );
  console.log("livecheck: stop with `npm run smoke -- --livecheck down`");
}

/** `tools`: `{ STACKS, composeEnv, compose, appOrigin }` from smoke.mjs. */
export async function livecheck(argv, port, tools) {
  const { STACKS, composeEnv, compose, appOrigin } = tools;
  const [action] = argv;
  const tls = argv.includes("--tls");
  const stack = STACKS.livecheck;
  const env = composeEnv(stack, process.env, port);
  // down and logs see the TLS set too, so a TLS stack (proxy, caddy_data) is stopped and read
  // whole; `down -v` drops caddy_data: the next `up --tls` makes a new root (ADR-0014 §2).
  const superset = { ...stack, override: [stack.override, TLS_OVERRIDE], profiles: ["tls"] };
  if (action === "down") {
    compose(superset, env, ["down", "-v", "--remove-orphans"]);
    return;
  }
  if (action === "retention") {
    const host = tls ? tlsHost(argv) : null;
    const args = retentionArgs(argv.slice(1).filter((a, i, all) => !isTlsArg(a, all[i - 1])));
    compose(host ? superset : stack, host ? tlsEnv(env, host) : env, args);
    return;
  }
  // AC20.2/AC21.5 live check: the API's whole log (and the proxy's with --tls), for a grep.
  if (action === "logs") {
    const services = tls ? ["api", "proxy"] : ["api"];
    const logs = compose(superset, env, ["logs", "--no-color", ...services], { capture: true });
    process.stdout.write(logs);
    return;
  }
  if (action !== "up")
    throw new Error("--livecheck up|down|retention|logs [--tls [--host H]] [--samples]");
  if (argv.includes("--ops")) {
    // B11: the real alert channel, off-site store and heartbeat, from the .env allowlist only.
    delete env.ALERT_CHANNEL;
    delete env.BACKUP_OFFSITE;
    Object.assign(env, livecheckOpsEnv(".env"));
  }
  if (tls) {
    await upTls(argv, stack, env, tools);
    return;
  }
  await assertPortsFree(compose, stack, env);
  const samples = argv.includes("--samples");
  if (samples) buildSamples();
  compose(stack, env, ["up", "--build", "-d"]);
  compose(stack, env, ["run", "--rm", "seed"]);
  if (samples) compose(stack, env, ["run", "--rm", "samples"]);
  console.log(`livecheck: ${appOrigin(stack, env)}`);
  console.log(`livecheck: FINANCE ${stack.admin.email} / ${stack.admin.password} (placeholder)`);
  console.log("livecheck: stop with `npm run smoke -- --livecheck down`");
}

const isTlsArg = (arg, previous) =>
  ["--tls", "--host", "--mail-port"].includes(arg) || ["--host", "--mail-port"].includes(previous);
