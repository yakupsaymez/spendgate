// Slice 24 seal drill: the only way to docker. Every call is an argument array checked by rules.mjs,
// started without a shell and with an environment built from nothing. No writing command runs before
// production's state has been read; cleanup removes fixed names only (inventory.mjs).
import { spawn } from "node:child_process";
import { accessSync, constants, lstatSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { assertComposeConfig } from "./compose-config.mjs";
import { createInventory } from "./inventory.mjs";
import { placesOf } from "./names.mjs";
import { assertNoDotenv, assertSealEnv } from "./root.mjs";
import { assertArchiveNames, checkDocker, composeBase, Refused } from "./rules.mjs";
import { BRIDGE, checkTool, isGate, toolEnv } from "./tools.mjs";

const KILL_AFTER_MS = 10_000;
const SECRETS = new Set(["POSTGRES_PASSWORD", "PGPASSWORD"]);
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

  /** Own process group: Ctrl-C reaches the drill only, and abort() ends the whole group. */
  function launch(file, args, options) {
    if (aborted) throw new Error(`durduruldu: ${aborted}`);
    const started = spawn(file, args, { ...options, detached: true });
    children.add(started);
    started.once("error", () => children.delete(started));
    started.once("close", () => children.delete(started));
    return started;
  }

  async function start(file, args, options) {
    const started = launch(file, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    const out = { stdout: "", stderr: "" };
    for (const stream of ["stdout", "stderr"]) {
      started[stream].setEncoding("utf8").on("data", (text) => {
        out[stream] += text;
      });
    }
    return new Promise((done, fail) => {
      started.once("error", fail);
      started.once("close", (code) => {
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
    const argv = checkTool(name, args, cwd, places, { bridged: bridged !== null });
    const environment = toolEnv(env, values, { gate: isGate(name, args) });
    if (bridged) {
      if (!before) throw new Refused("üretim durumu okunmadan kabuk komutu çalışmaz");
      // A docker call the script makes itself finds the shim first.
      environment.PATH = `${bridged.docker}:${environment.PATH}`;
      environment[BRIDGE] = bridged.bridge;
    }
    assertDotenv(cwd);
    const res = await start(findOnPath(env.PATH, name), argv, { env: environment, cwd });
    if (check && res.code !== 0) {
      throw new Error(`${name} ${args[0]} çıkış ${res.code}: ${mask(res.stderr.trim())}`);
    }
    return res;
  }

  /**
   * One shell process for a whole RUNBOOK section, without startup files: in kurulum/, or in the
   * root while there is no clone yet. shell.mjs sends blocks on fd 3 and reads exit codes on fd 4;
   * its own stdin is closed.
   */
  function shell(kind, args, given, { fromRoot = false } = {}) {
    const { file, flags } = SHELLS[kind];
    const own = { HOME: places.shellHome, TMPDIR: places.temp, LANG: env.LANG ?? "" };
    return launch(file, [...flags, ...args], {
      env: { ...given, ...own },
      cwd: fromRoot ? places.root : places.install,
      stdio: ["ignore", "pipe", "pipe", "pipe", "pipe"],
    });
  }

  const inventory = createInventory(docker);

  return {
    ...{ runId, places, docker, tool, shell, ...inventory },
    /** Must come first: it is what lets writing commands through. */
    async snapshot() {
      before = await inventory.readProduction();
      return before;
    },
    /** Raw approval tokens of the archived backup: the life cycle looks for them in the evidence. */
    tokens: [],
    /** Passwords and the age identity made in this run; looked for in the same way. */
    secrets: [],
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
