#!/usr/bin/env node
// Evaluation set gate (AC17.7). Under eval/ only eval/synthetic/ may be in git; real invoices in
// eval/private/ stay out of git (.gitignore) and out of the Docker build context (.dockerignore).
// Usage: node scripts/check-eval-tracked.mjs [--root dir]
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const at = args.indexOf("--root");
const ROOT = resolve(at === -1 ? process.cwd() : (args[at + 1] ?? "."));

const errors = [];
const tracked = execFileSync("git", ["ls-files", "-z", "--", "eval"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);
for (const path of tracked) {
  if (!path.startsWith("eval/synthetic/"))
    errors.push(`${path}: only eval/synthetic/ may be tracked under eval/`);
}

// --no-index: ask the ignore rules themselves, whether or not such a file exists or is tracked.
const ignored = spawnSync("git", ["check-ignore", "-q", "--no-index", "eval/private/probe.pdf"], {
  cwd: ROOT,
});
if (ignored.status !== 0) errors.push(".gitignore: eval/private/ is not ignored");

const linesOf = (name) => {
  const file = join(ROOT, name);
  return existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
};
const norm = (p) => p.trim().replace(/^\//, "").replace(/\/$/, "");

const dockerEntries = linesOf(".dockerignore").map(norm);
if (!dockerEntries.some((e) => e === "eval" || e === "eval/private")) {
  errors.push(".dockerignore: eval/private/ is not excluded from the build context");
}

// A "!" line re-includes what an earlier line excluded; one that can match eval/, eval/private/
// or a file in it would undo the exclusion, so it fails whatever git or Docker make of it.
const PROBES = ["eval", "eval/private", "eval/private/probe.pdf"];
const globRe = (glob) =>
  new RegExp(
    `^${glob
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*\/?/g, "\u0000")
      .replace(/\*/g, "[^/]*")
      .replace(/\?/g, "[^/]")
      .replaceAll("\u0000", ".*")}$`,
  );
const reopens = (pattern) => {
  if (pattern.startsWith("eval/") && !pattern.startsWith("eval/synthetic/")) {
    if (pattern !== "eval/synthetic") return true;
  }
  const re = globRe(pattern.replace(/\/\*\*$/, ""));
  // A pattern without a slash matches a name at any depth (gitignore and Docker both).
  return PROBES.some((p) =>
    pattern.includes("/")
      ? re.test(p) || p.startsWith(`${pattern}/`)
      : p.split("/").some((s) => re.test(s)),
  );
};
for (const name of [".gitignore", ".dockerignore"]) {
  linesOf(name).forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith("!") && reopens(norm(t.slice(1)))) {
      errors.push(`${name}:${i + 1}: "${t}" re-includes eval/private/`);
    }
  });
}

if (errors.length > 0) {
  console.error(`check-eval-tracked: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(
  `check-eval-tracked: ${tracked.length} tracked file(s) under eval/, all in eval/synthetic/`,
);
