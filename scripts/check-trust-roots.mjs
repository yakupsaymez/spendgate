#!/usr/bin/env node
// AC23.8, ADR-0016 §10: the pinned KamuSM list changes only by PR. Fails `check` on a file in the
// roots folder that ROOTS.sha256 does not list, a listed file that is missing or differs, a file
// that is not a certificate, a subfolder, and the repository test root (§9) in this folder.
// The application applies the same list at start (src/server/einvoice/signature/roots.ts).
// Usage: node scripts/check-trust-roots.mjs [--root <dir>]
import { createHash, X509Certificate } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const rootArg = process.argv.indexOf("--root");
const ROOT = resolve(rootArg === -1 ? process.cwd() : (process.argv[rootArg + 1] ?? ""));
const DIR = "src/server/einvoice/signature/roots";
const LIST = "ROOTS.sha256";
const TEST_PIN = "src/server/einvoice/signature/test-root.sha256";
const LINE = /^([0-9a-f]{64}) {2}([^/\\]+)$/;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function check() {
  const problems = [];
  const dir = join(ROOT, DIR);
  if (!existsSync(join(dir, LIST))) return { problems: [`${DIR}/${LIST}: missing`], count: 0 };
  const testPin = existsSync(join(ROOT, TEST_PIN))
    ? readFileSync(join(ROOT, TEST_PIN), "utf8").trim()
    : null;

  const listed = new Map();
  readFileSync(join(dir, LIST), "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line === "") return;
      const m = LINE.exec(line);
      if (!m) problems.push(`${DIR}/${LIST}:${i + 1}: malformed line`);
      else if (listed.has(m[2])) problems.push(`${DIR}/${LIST}:${i + 1}: ${m[2]} listed twice`);
      else listed.set(m[2], m[1]);
    });

  for (const name of readdirSync(dir).sort()) {
    if (name === LIST) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      problems.push(`${DIR}/${name}: folders are not allowed`);
      continue;
    }
    const bytes = readFileSync(path);
    const digest = sha256(bytes);
    if (digest === testPin) problems.push(`${DIR}/${name}: the test root is never pinned`);
    if (!listed.has(name)) problems.push(`${DIR}/${name}: not listed in ${LIST}`);
    else if (listed.get(name) !== digest) problems.push(`${DIR}/${name}: digest differs`);
    try {
      new X509Certificate(bytes);
    } catch {
      problems.push(`${DIR}/${name}: not an X.509 certificate`);
    }
  }
  for (const name of listed.keys()) {
    if (!existsSync(join(dir, name))) problems.push(`${DIR}/${name}: listed but missing`);
  }
  return { problems, count: listed.size };
}

const { problems, count } = check();
if (problems.length > 0) {
  for (const p of problems) console.error(`check-trust-roots: ${p}`);
  process.exit(1);
}
console.log(`check-trust-roots: OK (${count} pinned certificates)`);
