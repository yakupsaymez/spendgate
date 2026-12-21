#!/usr/bin/env node
// AC23.8, ADR-0016 §9, §10: the pinned KamuSM list changes only by PR. Fails `check` on a file in
// the roots folder that ROOTS.sha256 does not list, a listed file that is missing or differs, a
// file that is not a certificate, a subfolder, and any repository test certificate in this folder,
// in any encoding or re-issued with the same key (certificate and SubjectPublicKeyInfo digests from
// test-certs.sha256). That list must match every `.pem` under the test PKI fixtures exactly.
// The application applies the same rules at start (src/server/einvoice/signature/roots.ts).
// Usage: node scripts/check-trust-roots.mjs [--root <dir>]
import { createHash, X509Certificate } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const rootArg = process.argv.indexOf("--root");
const ROOT = resolve(rootArg === -1 ? process.cwd() : (process.argv[rootArg + 1] ?? ""));
const DIR = "src/server/einvoice/signature/roots";
const LIST = "ROOTS.sha256";
const TEST_CERTS = "src/server/einvoice/signature/test-certs.sha256";
const SIGNING = "tests/fixtures/einvoice/signing";
const LINE = /^([0-9a-f]{64}) {2}([^/\\]+)$/;
const TEST_LINE = /^([0-9a-f]{64}) ([0-9a-f]{64}) {2}([^/\\]+)$/;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const digestsOf = (cert) => [
  sha256(cert.raw),
  sha256(cert.publicKey.export({ type: "spki", format: "der" })),
];

/** test-certs.sha256 as name → [certificate digest, SPKI digest], checked against the fixtures. */
function testCerts(problems) {
  const path = join(ROOT, TEST_CERTS);
  if (!existsSync(path)) {
    problems.push(`${TEST_CERTS}: missing`);
    return new Map();
  }
  const listed = new Map();
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line === "") return;
      const m = TEST_LINE.exec(line);
      if (!m) problems.push(`${TEST_CERTS}:${i + 1}: malformed line`);
      else listed.set(m[3], [m[1], m[2]]);
    });
  const fixtures = readdirSync(join(ROOT, SIGNING)).filter((n) => n.endsWith(".pem"));
  for (const name of fixtures.sort()) {
    const actual = digestsOf(new X509Certificate(readFileSync(join(ROOT, SIGNING, name))));
    const want = listed.get(name);
    if (!want) problems.push(`${TEST_CERTS}: ${name} not listed`);
    else if (want[0] !== actual[0] || want[1] !== actual[1]) {
      problems.push(`${TEST_CERTS}: ${name} digests differ from the fixture`);
    }
  }
  for (const name of listed.keys()) {
    if (!fixtures.includes(name)) problems.push(`${TEST_CERTS}: ${name} listed but not a fixture`);
  }
  return listed;
}

function check() {
  const problems = [];
  const dir = join(ROOT, DIR);
  if (!existsSync(join(dir, LIST))) return { problems: [`${DIR}/${LIST}: missing`], count: 0 };
  const tests = testCerts(problems);
  const testDigests = new Set([...tests.values()].flat());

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
    if (!listed.has(name)) problems.push(`${DIR}/${name}: not listed in ${LIST}`);
    else if (listed.get(name) !== sha256(bytes)) problems.push(`${DIR}/${name}: digest differs`);
    let cert;
    try {
      cert = new X509Certificate(bytes);
    } catch {
      problems.push(`${DIR}/${name}: not an X.509 certificate`);
      continue;
    }
    if (digestsOf(cert).some((d) => testDigests.has(d))) {
      problems.push(`${DIR}/${name}: a repository test certificate is never pinned`);
    }
  }
  for (const name of listed.keys()) {
    if (!existsSync(join(dir, name))) problems.push(`${DIR}/${name}: listed but missing`);
  }
  return { problems, count: listed.size, tests: tests.size };
}

const { problems, count, tests } = check();
if (problems.length > 0) {
  for (const p of problems) console.error(`check-trust-roots: ${p}`);
  process.exit(1);
}
console.log(`check-trust-roots: OK (${count} pinned certificates, ${tests} test certificates)`);
