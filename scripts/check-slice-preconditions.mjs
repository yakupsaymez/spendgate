#!/usr/bin/env node
// Slice precondition gate (AC13B.5). On a slice/<id>-* branch the first commit is
// docs/discovery/slice-<id>.md, and it answers every G…/K… id of that slice's ROADMAP section:
//   - **G13B.1** KARŞILANDI: <kanıt>            (or ENGEL: … / İSTEĞE BAĞLI YOK: …)
//   - **G13B.2** KARŞILANDI: <kanıt> | KALAN: <Filtre 2 adımı | merge sonrası>
// --require-closed (used by /slice-finish before the live check) also fails on ENGEL and on any
// KALAN that is not "merge sonrası".
// Usage: node scripts/check-slice-preconditions.mjs [--root dir] [--branch name] [--require-closed]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : (args[i + 1] ?? "");
};
const ROOT = resolve(opt("--root") ?? process.cwd());
const requireClosed = args.includes("--require-closed");

const branch =
  opt("--branch") ??
  (process.env.GITHUB_HEAD_REF ||
    execFileSync("git", ["branch", "--show-current"], { cwd: ROOT, encoding: "utf8" }).trim());

const slice = /^slice\/(\d+[a-z]?)-/i.exec(branch);
if (!slice) {
  console.log(`check-slice-preconditions: OK (not a slice branch: ${branch || "detached"})`);
  process.exit(0);
}
const id = slice[1].toLowerCase();
const ID = id.toUpperCase();
const discovery = `docs/discovery/slice-${id}.md`;

const errors = [];
const roadmap = existsSync(join(ROOT, "docs/ROADMAP.md"))
  ? readFileSync(join(ROOT, "docs/ROADMAP.md"), "utf8")
  : "";
const section = roadmap.split(/^(?=## )/m).find((s) => new RegExp(`^## Dilim ${ID}\\b`).test(s));
if (!section) errors.push(`docs/ROADMAP.md: no "## Dilim ${ID}" section for branch ${branch}`);
// AC23B.1: a parenthesized suffix ("isteğe bağlı") may sit inside the bold text (old format,
// **G17.1 (isteğe bağlı)**) or right after it (**G17.1** (isteğe bağlı)); both are the same id.
const SUFFIX = String.raw`(?:\s*\([^)\n]*\))?`;
const ID_RE = new RegExp(String.raw`\*\*([GK]\d+[A-Z]?\.\d+)${SUFFIX}\*\*`, "g");
const ids = [...new Set([...(section ?? "").matchAll(ID_RE)].map((m) => m[1]))];

if (!existsSync(join(ROOT, discovery))) {
  errors.push(`${discovery} is missing: it must be the first commit of ${branch}`);
} else {
  const lines = readFileSync(join(ROOT, discovery), "utf8").split("\n");
  for (const pid of ids) {
    const answer = new RegExp(
      `^\\s*-\\s*\\*\\*${pid.replace(".", "\\.")}${SUFFIX}\\*\\*${SUFFIX}\\s+(KARŞILANDI|ENGEL|İSTEĞE BAĞLI YOK):\\s*\\S`,
    );
    const line = lines.find((l) => answer.test(l));
    if (!line) {
      errors.push(`${discovery}: ${pid} has no "KARŞILANDI: / ENGEL: / İSTEĞE BAĞLI YOK:" answer`);
      continue;
    }
    if (!requireClosed) continue;
    if (answer.exec(line)[1] === "ENGEL") errors.push(`${discovery}: ${pid} is ENGEL`);
    const open = /\|\s*KALAN:\s*(.*)$/.exec(line);
    if (open && !/^merge sonrası(?!\p{L})/u.test(open[1].trim())) {
      errors.push(`${discovery}: ${pid} has an open KALAN: ${open[1].trim()}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`check-slice-preconditions: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`check-slice-preconditions: ${discovery} answers ${ids.length} precondition(s)`);
