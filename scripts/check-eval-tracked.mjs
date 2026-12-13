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

const dockerignore = join(ROOT, ".dockerignore");
const entries = existsSync(dockerignore)
  ? readFileSync(dockerignore, "utf8")
      .split("\n")
      .map((l) => l.trim().replace(/^\//, "").replace(/\/$/, ""))
  : [];
if (!entries.some((e) => e === "eval" || e === "eval/private")) {
  errors.push(".dockerignore: eval/private/ is not excluded from the build context");
}

if (errors.length > 0) {
  console.error(`check-eval-tracked: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(
  `check-eval-tracked: ${tracked.length} tracked file(s) under eval/, all in eval/synthetic/`,
);
