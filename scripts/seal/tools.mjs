// Slice 24 seal drill: the allow list of every tool that is not docker, and the environment they
// start with. Like rules.mjs it lists what is allowed, not what is forbidden: getopt accepts
// `--por=5433`, libpq accepts `host=… port=…` as a database name, and a deny list would miss both.
import { lstatSync } from "node:fs";
import { join, resolve } from "node:path";
import { FILE_TOOLS } from "./file-tools.mjs";
import { REPO } from "./names.mjs";
import { isInside } from "./root.mjs";
import { Refused } from "./rules.mjs";

// ---- the drill's own servers: `docker run` on 15432, compose on 15433 ------------------------------
const SERVER = "postgres://spendgate@127\\.0\\.0\\.1:1543[23]";
const DB_URL = new RegExp(`^${SERVER}/(postgres|spendgate(?!_dev$)\\w*)$`);
const DB_NAME = /^spendgate_\w+$/;
const CERT_URL = /^https:\/\/[\w.-]+:10443$/;

// ---- shared matchers -------------------------------------------------------------------------------
const same = (args, ...expected) =>
  args.length === expected.length && args.every((arg, i) => arg === expected[i]);
const after = (arg, prefix) => (arg?.startsWith(prefix) ? arg.slice(prefix.length) : "");
const inRoot = (path, { cwd, places }) =>
  Boolean(path) && !path.startsWith("-") && isInside(places.root, resolve(cwd, path));

/** An argument of a repository script: the drill's database, a path in the root, a word or a flag. */
function scriptArg(arg, ctx) {
  const value = arg.replace(/^--[\w-]+=/, "");
  if (value.includes("://")) return DB_URL.test(value);
  if (/[=\s]/.test(value)) return false; // libpq's `host=… port=…`
  if (value.startsWith("-")) return true;
  return /\/|\.\./.test(value) ? inRoot(value, ctx) : true;
}
const scriptArgs = (args, ctx) => args.every((arg) => scriptArg(arg, ctx));

// ---- git -------------------------------------------------------------------------------------------
const TAG = /^v\d+\.\d+\.\d+$/;
const isRef = (ref) => /^[0-9a-f]{40}$/.test(ref) || TAG.test(ref) || ref === "main";
const SQL_PATH = /^drizzle\/[\w*]+\.sql$/;
const isDirectory = (path) => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;

/** No option before the subcommand is ever accepted: -C, --git-dir, --work-tree, -c. */
function git([sub, ...rest], ctx) {
  const { cwd, places } = ctx;
  if (sub === "clone") {
    if (cwd !== places.root) return false;
    // RUNBOOK K2: a relative folder name; file:// copies objects, as a clone from a server does.
    if (same(rest, `file://${REPO}`, "kurulum")) return isInside(places.root, places.install);
    const target = places.clones.find((clone) => clone === rest.at(-1));
    const ok = target && isInside(places.root, target);
    return ok && same(rest, "--quiet", "--no-hardlinks", REPO, target);
  }
  // Everything else needs a real .git folder: without one git would look in the parent folders, and
  // a .git file or symlink would lead to another repository.
  if (!places.clones.includes(cwd) || !isDirectory(join(cwd, ".git"))) return false;
  const args = rest[0] === "--quiet" ? rest.slice(1) : rest;
  switch (sub) {
    case "checkout":
      return args.length === 1 && isRef(args[0]);
    case "switch":
      return same(rest, "main");
    case "fetch":
      return same(rest, "--tags", "origin");
    case "tag": // the commit is always named: HEAD is the old version during an upgrade
      return (
        cwd === places.install &&
        rest.length === 2 &&
        TAG.test(rest[0]) &&
        /^[0-9a-f]{40}$/.test(rest[1])
      );
    case "rev-parse":
      return same(rest, "HEAD") || same(rest, "v3.0.0^{commit}");
    case "status":
      return same(rest, "--porcelain") || same(rest, "--short");
    case "diff":
      return (
        isRef(rest[2] ?? "") &&
        isRef(rest[3] ?? "") &&
        SQL_PATH.test(rest[5] ?? "") &&
        same(rest, "--name-only", "--diff-filter=A", rest[2], rest[3], "--", rest[5])
      );
    case "log":
      return (
        SQL_PATH.test(rest[3] ?? "") && same(rest, "--diff-filter=A", "--format=%H", "--", rest[3])
      );
    default:
      return false;
  }
}

// ---- PostgreSQL ------------------------------------------------------------------------------------
/** The URL is required and comes first; -X keeps ~/.psqlrc out; `\` would allow \connect and \!. */
function psql([url, ...rest]) {
  if (!DB_URL.test(url ?? "") || !rest.includes("-X") || !rest.includes("-c")) return false;
  for (let i = 0; i < rest.length; i += 1) {
    if (["-X", "-At", "--single-transaction"].includes(rest[i])) continue;
    const value = rest[i + 1] ?? "";
    if (rest[i] === "-v" ? value !== "ON_ERROR_STOP=1" : rest[i] !== "-c") return false;
    if (!value || value.includes("\\")) return false;
    i += 1;
  }
  return true;
}

const maintenance = (args) => DB_URL.test(after(args[0], "--maintenance-db="));

function createdb(args) {
  const template = args.length === 3 ? after(args[1], "--template=") : "spendgate_";
  const known = args.length === 2 || DB_NAME.test(template);
  return maintenance(args) && known && DB_NAME.test(args.at(-1));
}

function dropdb(args) {
  const rest = args[0] === "--if-exists" ? args.slice(1) : args;
  return rest.length === 2 && maintenance(rest) && DB_NAME.test(rest[1]);
}

function pgRestore(args, ctx) {
  const flags = args.slice(0, -1);
  const plain = ["--no-owner", "--no-acl", "--exit-on-error"];
  const urls = flags.filter((flag) => !plain.includes(flag));
  return urls.length === 1 && DB_URL.test(after(urls[0], "--dbname=")) && inRoot(args.at(-1), ctx);
}

// ---- npm and repository scripts --------------------------------------------------------------------
const noArgs = (args) => args.length === 0;
/** `docker: true`: the script calls docker itself, outside the allow list; stages only (shell.mjs). */
const NPM_SCRIPTS = {
  check: { args: noArgs, docker: true },
  "test:e2e": { args: noArgs, docker: true },
  smoke: { args: noArgs, docker: true },
  "db:migrate": { args: noArgs },
  "db:check": { args: noArgs },
  backup: { args: scriptArgs },
  "drill:restore": { args: scriptArgs },
  "offsite:fetch": { args: scriptArgs },
  "retention:mark": { args: scriptArgs },
  "retention:clean": { args: scriptArgs },
  "secret-scan": { args: (args, ctx) => args.includes("--no-docker") && scriptArgs(args, ctx) },
  "cert:check": { args: (args, ctx) => args.every((a) => CERT_URL.test(a) || scriptArg(a, ctx)) },
};
const TSX_FILES = ["src/db/backup-manifest.ts", "scripts/seal/v3-data.ts"];
const BASH_FILES = ["backup", "restore-drill", "restore-offsite"].map((n) => `scripts/${n}.sh`);
const inClone = ({ cwd, places }) => places.clones.includes(cwd);

function npm(args, ctx) {
  if (!inClone(ctx)) return false;
  if (same(args, "ci")) return true;
  const [run, ...tail] = args;
  const [script, separator, ...rest] = tail[0] === "--silent" ? tail.slice(1) : tail;
  if (run !== "run" || !Object.hasOwn(NPM_SCRIPTS, script ?? "")) return false;
  const spec = NPM_SCRIPTS[script];
  if (ctx.bridged && spec.docker) return false;
  return (separator === undefined || separator === "--") && spec.args(rest, ctx);
}

/** `npm run check`, `test:e2e` and `smoke`, which the RUNBOOK shell cannot start. */
export const isGate = (name, [run, script]) =>
  name === "npm" && run === "run" && NPM_SCRIPTS[script]?.docker === true;

const npx = ([tsx, file, ...rest], ctx) =>
  inClone(ctx) && tsx === "tsx" && TSX_FILES.includes(file) && scriptArgs(rest, ctx);
const bash = ([file, ...rest], ctx) =>
  inClone(ctx) && BASH_FILES.includes(file) && scriptArgs(rest, ctx);

// ---- tar -------------------------------------------------------------------------------------------
function tar(args, ctx) {
  if (args[0] === "-xzf") {
    return args.length === 4 && args[2] === "-C" && inRoot(args[1], ctx) && within(args[3], ctx);
  }
  const [flag, create, file, dash, folder, ...members] = args;
  const form = flag === "--no-mac-metadata" && create === "-cf" && dash === "-C";
  const plain = members.length > 0 && members.every((name) => /^\w[\w.-]*$/.test(name));
  return form && plain && inRoot(file, ctx) && within(folder, ctx);
}
const within = (path, ctx) => path === ctx.places.root || inRoot(path, ctx);

const TOOLS = {
  ...{ git, npm, npx, bash, tar, psql, createdb, dropdb },
  pg_restore: pgRestore,
  ...FILE_TOOLS,
};

/**
 * The arguments to run (file-tools.mjs changes two of them), or throws Refused unless the tool,
 * every argument and the folder are on the list.
 */
export function checkTool(name, args, cwd, places, { bridged = false } = {}) {
  const strings = Array.isArray(args) && args.every((arg) => typeof arg === "string");
  const inside = cwd === places.root || isInside(places.root, cwd);
  const known = Object.hasOwn(TOOLS, name);
  const argv = strings && inside && known && TOOLS[name](args, { cwd, places, bridged });
  if (!argv) throw new Refused(`izin listesinde yok: ${name} ${[args].flat()[0] ?? ""} (${cwd})`);
  return argv === true ? args : argv;
}

// ---- environment -----------------------------------------------------------------------------------
const REQUIRED = {
  PGPASSWORD: /./,
  DATABASE_URL: new RegExp(`^${SERVER}/spendgate(?!_dev$)\\w*$`),
  TEST_DATABASE_URL: new RegExp(`^${SERVER}/spendgate\\w*_test$`),
  PG_BASE_URL: new RegExp(`^${SERVER}$`),
};
const OPTIONAL = {
  RESTORE_S3_ENDPOINT: /^http:\/\/127\.0\.0\.1:19000$/,
  RESTORE_S3_REGION: /./,
  RESTORE_S3_BUCKET: /./,
  RESTORE_S3_ACCESS_KEY_ID: /./,
  RESTORE_S3_SECRET_ACCESS_KEY: /./,
  /** ops' own folder, or an empty `mktemp -d` one of the RUNBOOK shell (names.mjs, temp). */
  RESTORE_OFFSITE_BACKUPS: /^(backups\/ops|\/[^.]+\/spendgate-tatbikat\/gecici\/tmp\.\w+)$/,
  FILE_STORAGE_DIR: /^var\/compose\/storage$/,
  GH_REPO: /^[\w.-]+\/[\w.-]+$/,
};
/** `<port>:<key>` of the running drill, for shim.mjs. */
export const BRIDGE = "SPENDGATE_SEAL_BRIDGE";
export const VALUE_NAMES = [...Object.keys(REQUIRED), ...Object.keys(OPTIONAL)];

/**
 * The environment of npm, git and PostgreSQL tools: PATH, HOME, LANG and TMPDIR of the shell (as in
 * experiment 2) and what is given here. The four required names always point at the drill's own
 * server: unset, each would fall back to spendgate_dev, a local server or .env
 * (docs/discovery/slice-24.md, facts 14 and 15). PGHOST, PGPORT and PGUSER cover a script that
 * gives no URL. No other name can be given, so none of these can be overridden.
 *
 * A URL carries no password, except for a `gate`: the project's tests take it from the URL, as in
 * CI. Then it may be this run's own PGPASSWORD, in DATABASE_URL and TEST_DATABASE_URL only.
 */
export function toolEnv(base, values, { gate = false } = {}) {
  const foreign = Object.keys(values).find((name) => !VALUE_NAMES.includes(name));
  if (foreign) throw new Refused(`ortam adı izinli değil: ${foreign}`);
  for (const [name, pattern] of Object.entries({ ...REQUIRED, ...OPTIONAL })) {
    if (values[name] === undefined && Object.hasOwn(OPTIONAL, name)) continue;
    let value = values[name] ?? "";
    if (gate && name.endsWith("DATABASE_URL")) {
      value = value.replace(`:${values.PGPASSWORD}@`, "@");
    }
    if (!pattern.test(value)) throw new Refused(`${name} tatbikatın değeri değil`);
  }
  const env = { PATH: base.PATH, HOME: base.HOME };
  for (const name of ["LANG", "TMPDIR"]) if (base[name]) env[name] = base[name];
  return { ...env, PGHOST: "127.0.0.1", PGPORT: "15432", PGUSER: "spendgate", ...values };
}
