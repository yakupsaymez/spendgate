#!/usr/bin/env node
// Skip gate (AC13B.1, AC13B.2). Every skip/todo/fixme/skipIf/runIf in test code must be registered in
// tests/skip-allowlist.json; `.only` never is. Run reports may not skip more than registered.
// Usage: node scripts/check-skips.mjs [--root dir]               static scan (in npm run check)
//        node scripts/check-skips.mjs --reset vitest|playwright   delete a stale report before a run
//        node scripts/check-skips.mjs --vitest | --playwright     compare a fresh run report
//        node scripts/check-skips.mjs --changed <base>            changed test files ran and passed
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { REPORT_FILES, readReport, summaryLine } from "./skips/reports.mjs";
import { scanSkips } from "./skips/scan.mjs";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : (args[i + 1] ?? "");
};
const ROOT = resolve(opt("--root") ?? process.cwd());
const ALLOWLIST = "tests/skip-allowlist.json";
const RUNNER_DIR = { vitest: "tests", playwright: "e2e" };
const TEST_FILE = /^(tests|e2e)\/.*\.(test|spec)\.ts$/;

const errors = [];
const fail = (msg) => errors.push(msg);
const finish = (okMessage) => {
  if (errors.length > 0) {
    console.error(`check-skips: ${errors.length} problem(s)`);
    for (const e of errors) console.error(`  ${e}`);
    process.exit(1);
  }
  if (okMessage) console.log(okMessage);
};

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else if (/\.[mc]?tsx?$/.test(name)) out.push(abs);
  }
  return out;
}

function loadAllowlist() {
  const path = join(ROOT, ALLOWLIST);
  const entries = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : [];
  if (!Array.isArray(entries)) throw new Error(`${ALLOWLIST} must be a JSON array`);
  entries.forEach((e, i) => {
    const at = `${ALLOWLIST}[${i}]`;
    if (typeof e.file !== "string" || typeof e.test !== "string")
      fail(`${at}: file and test are required`);
    if (!Number.isInteger(e.count) || e.count < 1) fail(`${at}: count must be a positive integer`);
    if (typeof e.reason !== "string" || e.reason.trim() === "") fail(`${at}: reason is required`);
    if (!Number.isInteger(e.issue) || e.issue < 1)
      fail(`${at}: issue must be a GitHub issue number`);
    if (e.ci !== "run" && e.ci !== "skip") fail(`${at}: ci must be "run" or "skip"`);
  });
  return entries;
}

function staticScan() {
  const entries = loadAllowlist();
  const used = new Set();
  let sites = 0;
  for (const dir of ["tests", "e2e"]) {
    for (const abs of walk(join(ROOT, dir))) {
      const file = relative(ROOT, abs).split(sep).join("/");
      for (const { line, kind, title } of scanSkips(readFileSync(abs, "utf8"))) {
        sites += 1;
        if (kind === "only") {
          fail(`${file}:${line}: .only is never allowed`);
          continue;
        }
        const i = entries.findIndex((e) => e.file === file && e.test === title);
        if (i === -1) fail(`${file}:${line}: .${kind} on "${title}" is not in ${ALLOWLIST}`);
        else used.add(i);
      }
    }
  }
  entries.forEach((e, i) => {
    if (!used.has(i)) fail(`${ALLOWLIST}: stale entry ${e.file} "${e.test}" matches no skip call`);
  });
  finish(`check-skips: ${sites} skip call(s), ${entries.length} allowlist entr(ies) OK`);
}

const matches = (t, e) => t.title === e.test || t.ancestors.includes(e.test) || e.test === "*";

function compareReport(runner) {
  const tests = readReport(ROOT, runner);
  if (tests === null) {
    fail(`${REPORT_FILES[runner]} is missing: the ${runner} run did not write its report`);
    return finish();
  }
  const entries = loadAllowlist().filter((e) => e.file.startsWith(`${RUNNER_DIR[runner]}/`));
  const files = [...new Set(tests.map((t) => t.file))].sort();
  for (const file of files) {
    const skipped = tests.filter((t) => t.file === file && t.status === "skipped");
    const own = entries.filter((e) => e.file === file);
    const allowed = own.reduce((n, e) => n + e.count, 0);
    if (skipped.length > allowed) {
      fail(`${file}: ${skipped.length} skipped test(s), allowlist permits ${allowed}`);
    }
    if (process.env.CI === "true") {
      for (const e of own.filter((x) => x.ci === "run")) {
        if (skipped.some((t) => matches(t, e)))
          fail(`${file}: "${e.test}" is marked ci:"run" but skipped in CI`);
      }
    }
  }
  console.log(summaryLine(runner, tests));
  finish();
}

function changedTestFiles(base) {
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" });
  const mergeBase = git("merge-base", base, "HEAD").trim();
  const names = [
    ...git("diff", "--name-only", "--diff-filter=AMR", mergeBase).split("\n"),
    ...git("ls-files", "--others", "--exclude-standard").split("\n"),
  ];
  return [...new Set(names.filter((n) => TEST_FILE.test(n)))].sort();
}

function checkChanged(base) {
  const files = changedTestFiles(base);
  const reports = {
    vitest: readReport(ROOT, "vitest"),
    playwright: readReport(ROOT, "playwright"),
  };
  for (const file of files) {
    const runner = file.startsWith("tests/") ? "vitest" : "playwright";
    if (reports[runner] === null) {
      fail(`${file}: ${REPORT_FILES[runner]} is missing; run the ${runner} gate first`);
      continue;
    }
    const tests = reports[runner].filter((t) => t.file === file);
    const by = (s) => tests.filter((t) => t.status === s).length;
    if (tests.length === 0) fail(`${file}: not in the ${runner} report (did not run)`);
    else if (by("failed") > 0 || by("skipped") > 0 || by("passed") === 0) {
      fail(`${file}: geçen=${by("passed")} atlanan=${by("skipped")} başarısız=${by("failed")}`);
    }
  }
  finish(`check-skips: ${files.length} changed test file(s) ran and passed`);
}

if (opt("--reset") !== null) {
  const runner = opt("--reset");
  if (!REPORT_FILES[runner])
    throw new Error(`--reset expects vitest or playwright, got "${runner}"`);
  rmSync(join(ROOT, REPORT_FILES[runner]), { force: true });
} else if (args.includes("--vitest")) compareReport("vitest");
else if (args.includes("--playwright")) compareReport("playwright");
else if (opt("--changed") !== null) checkChanged(opt("--changed") || "main");
else staticScan();
