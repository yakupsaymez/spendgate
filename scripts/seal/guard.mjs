// Slice 24 seal drill: the only way to docker. Every call is an argument array checked by rules.mjs,
// started without a shell and with an environment built from nothing. No writing command runs before
// production's state has been read; cleanup removes fixed names only.
import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { assertComposeConfig } from "./compose-config.mjs";
import {
  PRODUCTION_CONTAINERS,
  PRODUCTION_IMAGES,
  PROJECT,
  placesOf,
  RUN_LABEL,
  SEAL_CONTAINERS,
  SEAL_IMAGES,
  SEAL_NETWORKS,
  SEAL_VOLUMES,
} from "./names.mjs";
import { assertSealEnv, isInside } from "./root.mjs";
import {
  assertArchiveNames,
  checkDocker,
  composeBase,
  PRODUCTION_FORMAT,
  Refused,
  STATE_FORMAT,
} from "./rules.mjs";

const KILL_AFTER_MS = 10_000;
const SECRETS = new Set(["POSTGRES_PASSWORD", "PGPASSWORD"]);
const ABSENT = "yok";

/** Approval links carry a live token; no output of the drill may show one. */
export const mask = (text) =>
  text.replace(/(\/|%2F)approve(\/|%2F)[^\s"'<>\\&]+/gi, "/approve/***");

/** The first executable `name` in an absolute PATH folder; no fallback anywhere else. */
function findOnPath(path, name) {
  for (const folder of (path ?? "").split(":")) {
    if (!isAbsolute(folder)) continue;
    const file = join(folder, name);
    try {
      accessSync(file, constants.X_OK);
      if (statSync(file).isFile()) return file;
    } catch {
      // not in this folder
    }
  }
  throw new Error(`${name} PATH'te bulunamadı`);
}

function dockerEnv(base, secrets) {
  const env = { PATH: base.PATH, HOME: base.HOME };
  for (const [name, value] of Object.entries(secrets)) {
    if (!SECRETS.has(name)) throw new Refused(`ortam adı izinli değil: ${name}`);
    if (!value) throw new Refused(`${name} boş`);
    env[name] = value;
  }
  return env;
}

const SERVER = "postgres://spendgate@127\\.0\\.0\\.1:1543[23]";
const TOOL_VALUES = {
  PGPASSWORD: /./,
  DATABASE_URL: new RegExp(`^${SERVER}/spendgate(?!_dev$)\\w*$`),
  TEST_DATABASE_URL: new RegExp(`^${SERVER}/spendgate\\w*_test$`),
  PG_BASE_URL: new RegExp(`^${SERVER}$`),
};

/**
 * The environment of npm, git and PostgreSQL tools: PATH, HOME and what is given here. The four
 * names are always set, to the drill's own server: unset, each would fall back to spendgate_dev,
 * a local server or .env (docs/discovery/slice-24.md, facts 14 and 15). PGHOST and PGPORT cover the
 * tools that are given no URL at all.
 */
export function toolEnv(base, values) {
  for (const [name, pattern] of Object.entries(TOOL_VALUES)) {
    if (!pattern.test(values[name] ?? "")) throw new Error(`${name} tatbikatın değeri değil`);
  }
  const foreign = Object.keys(values).find((name) => /^(COMPOSE|DOCKER)_/.test(name));
  if (foreign) throw new Error(`ortam adı izinli değil: ${foreign}`);
  const server = { PGHOST: "127.0.0.1", PGPORT: "15432", PGUSER: "spendgate" };
  return { PATH: base.PATH, HOME: base.HOME, ...server, ...values };
}

const TOOLS = new Set([
  ...["git", "npm", "npx", "bash", "shasum", "tar"],
  ...["psql", "createdb", "dropdb", "pg_restore"],
]);

export function createGuard({ env, runId }) {
  const binary = findOnPath(env.PATH, "docker");
  const places = placesOf(env.HOME);
  let before = null;
  let child = null;
  let aborted = null;

  /** Own process group: Ctrl-C reaches the drill only, and abort() ends the whole group. */
  function start(file, args, options) {
    if (aborted) return Promise.reject(new Error(`durduruldu: ${aborted}`));
    return new Promise((done, fail) => {
      const started = spawn(file, args, {
        ...options,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      child = started;
      const out = { stdout: "", stderr: "" };
      for (const stream of ["stdout", "stderr"]) {
        started[stream].setEncoding("utf8").on("data", (text) => {
          out[stream] += text;
        });
      }
      started.once("error", fail);
      started.once("close", (code) => {
        child = null;
        if (aborted) fail(new Error(`durduruldu: ${aborted}`));
        else done({ code, ...out });
      });
    });
  }

  const inArchive = async (archive, name) => {
    const res = await start("/usr/bin/tar", ["-xOf", archive, name], { env: {}, cwd: "/" });
    return res.stdout;
  };

  async function checkedConfig(dockerEnvironment) {
    assertSealEnv(places.envFile, runId);
    const args = [...composeBase(places), "--profile", "*", "config", "--format", "json"];
    const res = await start(binary, args, { env: dockerEnvironment, cwd: places.install });
    if (res.code !== 0) throw new Error(`compose config düştü: ${mask(res.stderr.trim())}`);
    assertComposeConfig(JSON.parse(res.stdout), places);
  }

  /** Runs one checked command. A non-zero exit throws unless `check` is false. */
  async function docker(args, { secrets = {}, check = true } = {}) {
    const plan = checkDocker(args, places);
    const environment = dockerEnv(env, secrets);
    if (plan.write && !before) {
      throw new Refused("üretim durumu okunmadan yazan docker komutu çalışmaz");
    }
    if (plan.id === "load") {
      const archive = plan.argv.at(-1);
      assertArchiveNames(
        await inArchive(archive, "manifest.json"),
        await inArchive(archive, "index.json"),
      );
    }
    if (plan.compose) await checkedConfig(environment);
    const cwd = plan.compose ? places.install : "/";
    const res = await start(binary, plan.argv, { env: environment, cwd });
    if (check && res.code !== 0) {
      throw new Error(`docker ${plan.id} çıkış ${res.code}: ${mask(res.stderr.trim())}`);
    }
    return res;
  }

  /**
   * A listed tool, in the drill root, with toolEnv(). `bash` runs repository scripts only. What an
   * npm script starts itself (`check`, `smoke` call docker) is not seen here.
   */
  async function tool(name, args, { values, cwd, check = true }) {
    const script = name !== "bash" || /^scripts\/[\w-]+\.sh$/.test(args[0] ?? "");
    const inside = cwd === places.root || isInside(places.root, cwd);
    if (!TOOLS.has(name) || !script || !inside) {
      throw new Refused(`izin listesinde yok: ${name} ${args[0] ?? ""} (${cwd})`);
    }
    const res = await start(findOnPath(env.PATH, name), args, { env: toolEnv(env, values), cwd });
    if (check && res.code !== 0) {
      throw new Error(`${name} ${args[0]} çıkış ${res.code}: ${mask(res.stderr.trim())}`);
    }
    return res;
  }

  /** `{ name: value | "yok" }` of six containers and four images. Any other answer throws. */
  async function readProduction() {
    const state = {};
    const ask = async (kind, format, name) => {
      const args = [kind, "inspect", "--format", format, name];
      const res = await docker(args, { check: false });
      const value = res.stdout.trim();
      if (res.code === 0 && value) state[name] = value;
      else if (/No such (container|image)/i.test(res.stderr)) state[name] = ABSENT;
      else throw new Error(`üretim okunamadı (${name}): ${res.stderr.trim()}`);
    };
    for (const name of PRODUCTION_CONTAINERS) await ask("container", PRODUCTION_FORMAT, name);
    // Production lives on this machine: seeing none of it means docker answers for another one.
    if (Object.values(state).every((value) => value === ABSENT)) {
      throw new Error("üretim okunamadı: altı konteynerin hiçbiri görünmüyor");
    }
    for (const name of PRODUCTION_IMAGES) await ask("image", "{{.Id}}", name);
    return state;
  }

  /** Must come first: it is what lets writing commands through. */
  async function snapshot() {
    before = await readProduction();
    return before;
  }

  const missing = (res, name) => res.stderr.includes(name) && /no such|not found/i.test(res.stderr);
  const OWNED = [
    ["container", SEAL_CONTAINERS, ["--force", "--volumes"], STATE_FORMAT],
    ["network", SEAL_NETWORKS, [], "{{.Name}}"],
    ["volume", SEAL_VOLUMES, [], "{{.Name}}"],
    ["image", SEAL_IMAGES, [], "{{.Id}}"],
  ];

  /** Removes the fixed names. An absent one is fine; one that cannot be removed is a problem. */
  async function removeOwned() {
    const problems = [];
    for (const [kind, names, flags] of OWNED) {
      for (const name of names) {
        const res = await docker([kind, "rm", ...flags, name], { check: false });
        if (res.code !== 0 && !missing(res, name)) {
          problems.push(`silinemedi: ${kind} ${name}: ${res.stderr.trim()}`);
        }
      }
    }
    return problems;
  }

  /** What is still there: every fixed name, and anything carrying the drill's project labels. */
  async function leftovers() {
    const left = new Set();
    for (const [kind, names, , format] of OWNED) {
      for (const name of names) {
        const res = await docker([kind, "inspect", "--format", format, name], { check: false });
        if (res.code === 0 || !missing(res, name)) left.add(`${kind} ${name}`);
      }
    }
    for (const [kind, label, format, ...flags] of [
      ["container", PROJECT, "{{.Names}}", "--all"],
      ["container", RUN_LABEL, "{{.Names}}", "--all"],
      ["network", PROJECT, "{{.Name}}"],
      ["volume", PROJECT, "{{.Name}}"],
    ]) {
      const filter = ["--filter", `label=com.docker.compose.project=${label}`];
      const res = await docker([kind, "ls", ...flags, ...filter, "--format", format]);
      for (const name of res.stdout.split("\n").filter(Boolean)) left.add(`${kind} ${name}`);
    }
    return [...left];
  }

  return {
    runId,
    places,
    docker,
    tool,
    readProduction,
    snapshot,
    removeOwned,
    leftovers,
    /** Ends the running command and refuses new ones until resume(). */
    abort(reason) {
      aborted = reason;
      const target = child;
      if (!target?.pid) return;
      const kill = (signal) => {
        try {
          if (child === target) process.kill(-target.pid, signal);
        } catch {
          // already gone
        }
      };
      kill("SIGTERM");
      setTimeout(() => kill("SIGKILL"), KILL_AFTER_MS).unref();
    },
    resume() {
      aborted = null;
    },
  };
}
