// Slice 24 seal drill: the RUNBOOK shell's tools that write files, reach the network or handle keys.
// Same rule as tools.mjs: what is listed runs, everything else is refused. A matcher returns false,
// true, or the argument list to run instead.
//
// Files may be written only in the kurulum/ clone and the shell's own temporary folder, never
// through a symlink. Limit: the shell itself opens `> file`; tests/runbook-coverage.test.ts refuses
// a block that redirects to an absolute path or a parent folder.
import { statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { isInside } from "./root.mjs";

const PORTS = "(13200|18125|19000)";
const DRILL_URL = new RegExp(`^http://(localhost|127\\.0\\.0\\.1):${PORTS}(/[\\w./-]*)?$`);

const same = (args, ...expected) =>
  args.length === expected.length && args.every((arg, i) => arg === expected[i]);

/** Strictly inside kurulum/ or gecici/, with no symlink on the way. */
function writable(path, { cwd, places }) {
  if (!path || path.startsWith("-")) return false;
  const full = resolve(cwd, path);
  return isInside(places.install, full) || isInside(places.temp, full);
}

const isFolder = (path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true;

/** `cp a b` and `mv a b`: when b is a folder, the file written is b/a, which may be a symlink. */
function twoPaths(args, ctx) {
  const [from, to] = args;
  if (args.length !== 2 || !writable(from, ctx) || !writable(to, ctx)) return false;
  const full = resolve(ctx.cwd, to);
  return !isFolder(full) || writable(join(full, basename(from)), ctx);
}

/** Leading flags from a list, then one or more writable paths. */
const paths = (flags) => (args, ctx) => {
  const first = args.findIndex((arg) => !flags.includes(arg));
  return first !== -1 && args.slice(first).every((path) => writable(path, ctx));
};

function chmod(args, ctx) {
  const [mode, ...rest] = args[0] === "-R" ? args.slice(1) : args;
  return /^([0-7]{3}|u\+w)$/.test(mode ?? "") && paths([])(rest, ctx);
}

/** `-q`: no ~/.curlrc. The URL is last and is one of the drill's own ports; nothing follows it. */
function curl(args) {
  const url = args.at(-1) ?? "";
  for (let i = 0; i < args.length - 1; i += 1) {
    if (["-fsS", "--retry-all-errors"].includes(args[i])) continue;
    if (!["--retry", "--retry-delay"].includes(args[i])) return false;
    i += 1;
    if (!/^\d{1,2}$/.test(args[i])) return false;
  }
  return DRILL_URL.test(url) && ["-q", ...args];
}

const nc = (args) => ["80", "443"].some((port) => same(args, "-z", "127.0.0.1", port));

const OPENSSL_PLAIN = [
  ...["-x509", "-new", "-req", "-nodes", "-utf8", "-noout"],
  ...["-subject", "-issuer", "-dates", "-fingerprint", "-sha256"],
];
const OPENSSL_VALUES = ["-newkey", "-subj", "-addext", "-ext", "-not_before", "-not_after"];
const OPENSSL_READS = ["-in", "-key", "-CA", "-CAkey", "-extfile"];
const OPENSSL_WRITES = ["-out", "-keyout"];

function openssl([sub, ...args], ctx) {
  if (sub !== "req" && sub !== "x509") return false;
  for (let i = 0; i < args.length; i += 1) {
    if (OPENSSL_PLAIN.includes(args[i])) continue;
    const [name, value] = [args[i], args[i + 1] ?? ""];
    i += 1;
    if (OPENSSL_VALUES.includes(name)) continue;
    if (![...OPENSSL_READS, ...OPENSSL_WRITES].includes(name) || !writable(value, ctx))
      return false;
  }
  return true;
}

export const FILE_TOOLS = {
  ...{ curl, nc, openssl, chmod, cp: twoPaths, mv: twoPaths },
  rm: paths(["-r", "-P"]),
  rmdir: paths([]),
  mkdir: paths(["-p"]),
  touch: paths([]),
  /** macOS ignores TMPDIR here, so the folder is named. */
  mktemp: (args, { places }) => same(args, "-d") && ["-d", join(places.temp, "tmp.XXXXXXXX")],
  age: (args) => same(args, "--version"),
  "age-keygen": (args, ctx) =>
    args.length === 3 && same(args.slice(0, 2), "-pq=false", "-o") && writable(args[2], ctx),
};
