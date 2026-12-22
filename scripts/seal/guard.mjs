// Slice 24 seal drill: the only way to docker. Every call is an argument array checked by rules.mjs,
// started without a shell and with an environment built from nothing. No writing command runs before
// production's state has been read; cleanup removes fixed names only.
import { spawn } from "node:child_process";
import { accessSync, constants, lstatSync, statSync } from "node:fs";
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
  SMOKE_PROJECT,
} from "./names.mjs";
import { assertNoDotenv, assertSealEnv } from "./root.mjs";
import {
  assertArchiveNames,
  checkDocker,
  composeBase,
  PRODUCTION_FORMAT,
  Refused,
  STATE_FORMAT,
} from "./rules.mjs";
import { BRIDGE, checkTool, isGate, toolEnv } from "./tools.mjs";

const KILL_AFTER_MS = 10_000;
const SECRETS = new Set(["POSTGRES_PASSWORD", "PGPASSWORD"]);
const ABSENT = "yok";
/** The drill runs the RUNBOOK in zsh, as on this machine; CI has only bash. No startup files. */
const SHELLS = {
  zsh: { file: "/bin/zsh", flags: ["-f", "-c"] },
  bash: { file: "/bin/bash", flags: ["--noprofile", "--norc", "-c"] },
};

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

export function createGuard({ env, runId }) {
  const binary = findOnPath(env.PATH, "docker");
  const places = placesOf(env.HOME);
  let before = null;
  const children = new Set();
  let aborted = null;
  let smokeWatched = false;

  /** Own process group: Ctrl-C reaches the drill only, and abort() ends the whole group. */
  function start(file, args, options) {
    if (aborted) return Promise.reject(new Error(`durduruldu: ${aborted}`));
    return new Promise((done, fail) => {
      const started = spawn(file, args, {
        ...options,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      children.add(started);
      const out = { stdout: "", stderr: "" };
      for (const stream of ["stdout", "stderr"]) {
        started[stream].setEncoding("utf8").on("data", (text) => {
          out[stream] += text;
        });
      }
      started.once("error", (err) => {
        children.delete(started);
        fail(err);
      });
      started.once("close", (code) => {
        children.delete(started);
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

  /** Scripts read `.env` of the folder they run in: none in v2/ and v3/, this run's in kurulum/. */
  function assertDotenv(cwd) {
    if (cwd === places.v2 || cwd === places.v3) assertNoDotenv(cwd);
    else if (cwd === places.install && lstatSync(places.envFile, { throwIfNoEntry: false })) {
      assertSealEnv(places.envFile, runId);
    }
  }

  /**
   * A command tools.mjs lists, in the drill root, with toolEnv(). What an npm script starts itself
   * (`check`, `smoke` call docker) is not seen here.
   */
  async function tool(name, args, { values, cwd, check = true, bridged = null }) {
    checkTool(name, args, cwd, places, { bridged: bridged !== null });
    const environment = toolEnv(env, values, { gate: isGate(name, args) });
    if (bridged) {
      if (!before) throw new Refused("üretim durumu okunmadan kabuk komutu çalışmaz");
      // A docker call the script makes itself finds the shim first.
      environment.PATH = `${bridged.docker}:${environment.PATH}`;
      environment[BRIDGE] = bridged.bridge;
    }
    assertDotenv(cwd);
    const res = await start(findOnPath(env.PATH, name), args, { env: environment, cwd });
    if (check && res.code !== 0) {
      throw new Error(`${name} ${args[0]} çıkış ${res.code}: ${mask(res.stderr.trim())}`);
    }
    return res;
  }

  /** RUNBOOK blocks as text, in kurulum/, without startup files; `given` holds shell.mjs's PATH. */
  function shell(kind, block, given) {
    const { file, flags } = SHELLS[kind];
    const own = { HOME: env.HOME, LANG: env.LANG ?? "", TMPDIR: env.TMPDIR ?? "/tmp" };
    return start(file, [...flags, block], { env: { ...own, ...given }, cwd: places.install });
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
    for (const name of await listed(PROJECT)) left.add(name);
    for (const name of await listed(RUN_LABEL, ["container"])) left.add(name);
    return [...left];
  }

  /** `<kind> <name>` of everything that carries a compose project label. */
  async function listed(project, kinds = ["container", "network", "volume"]) {
    const filter = ["--filter", `label=com.docker.compose.project=${project}`];
    const found = [];
    for (const kind of kinds) {
      const how = kind === "container" ? ["--all", "{{.Names}}"] : ["{{.Name}}"];
      const format = how.pop();
      const res = await docker([kind, "ls", ...how, ...filter, "--format", format]);
      found.push(
        ...res.stdout
          .split("\n")
          .filter(Boolean)
          .map((name) => `${kind} ${name}`),
      );
    }
    return found;
  }

  /** Before `npm run smoke`: none of its stack may exist. The life cycle looks again at the end. */
  async function watchSmoke() {
    const found = await listed(SMOKE_PROJECT);
    if (found.length > 0) throw new Error(`smoke yığını zaten var: ${found.join(", ")}`);
    smokeWatched = true;
  }

  /** What smoke left, or null when no stage ran it. */
  const smokeLeft = async () => (smokeWatched ? listed(SMOKE_PROJECT) : null);

  return {
    runId,
    places,
    docker,
    tool,
    shell,
    readProduction,
    snapshot,
    removeOwned,
    leftovers,
    watchSmoke,
    smokeLeft,
    /** Raw approval tokens of the archived backup: the life cycle looks for them in the evidence. */
    tokens: [],
    /** Ends every running command and refuses new ones until resume(). */
    abort(reason) {
      aborted = reason;
      const targets = [...children];
      const kill = (signal) => {
        for (const target of targets.filter((t) => t.pid && children.has(t))) {
          try {
            process.kill(-target.pid, signal);
          } catch {
            // already gone
          }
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
