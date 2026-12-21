#!/usr/bin/env node
// Architecture boundary + file size + design lock (AC7.3) gate. Deterministic output.
// Usage: node scripts/check-boundaries.mjs [rootDir]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { checkDesignLock } from "./boundaries/design-lock.mjs";
import { lineAt, strip } from "./boundaries/strip.mjs";

const ROOT = resolve(process.argv[2] ?? process.cwd());
const MAX_LINES = 350;
const SCANNED_DIRS = ["src", "tests", "e2e"];
const PURE_DIRS = ["src/domain/", "src/contracts/"];
const CLIENT_DIR = "src/client/";
const EVAL_DIR = "src/eval/";
// ADR-0007: built inside Docker, whose context has no tests/ or e2e/ (.dockerignore).
const BUILD_CONFIGS = ["vite.config.ts", "vite.server.config.ts"];
const TEST_CODE = /^(tests|e2e)(\/|$)/;

const PURE_FORBIDDEN_SPECIFIERS = [
  /^drizzle-orm(\/|$)/,
  /^postgres(\/|$)/,
  /^hono(\/|$)/,
  /^@hono\//,
  /^react(-dom)?(\/|$)/,
  /^@tanstack\//,
  /^(node:)?fs(\/|$)/,
  /^(node:)?http(\/|$)/,
  /^(node:)?https(\/|$)/,
  // AC23B.2: randomness arrives as a parameter, never from the crypto module.
  /^(node:)?crypto(\/|$)/,
];
const PURE_FORBIDDEN_TEXT = [
  [/\bprocess\.env\b/, "process.env is forbidden in the functional core"],
  [/\bnew\s+Date\s*\(/, "new Date( is forbidden in the functional core; pass time as input"],
  [/\bDate\s*\.\s*now\s*\(/, "Date.now( is forbidden in the functional core; pass time as input"],
  [
    /\bMath\s*\.\s*random\s*\(/,
    "Math.random( is forbidden in the functional core; pass randomness as input",
  ],
  [
    /\bcrypto\s*\.\s*randomUUID\s*\(/,
    "crypto.randomUUID( is forbidden in the functional core; pass randomness as input",
  ],
  [
    /\bgetRandomValues\s*\(/,
    "getRandomValues( is forbidden in the functional core; pass randomness as input",
  ],
];
// Call-form rules run on comment-stripped code (string contents kept: fail-safe toward false positives).
const CLIENT_FORBIDDEN_TEXT = [
  [/(^|[^.\w$])fetch\s*\(/, "raw fetch( is forbidden in the client; use hc RPC + TanStack Query"],
  [
    /\b(window|globalThis|self)\s*(\.\s*fetch\b|\[\s*['"`]fetch['"`]\s*\])/,
    "raw fetch is forbidden in the client; use hc RPC",
  ],
];
// N5 (ADR-0010 §1): the schematron oracle's XSLT engine is test-only. Any string literal naming it
// in src/ (import, dynamic import, require, require.resolve) fails, in every layer.
const TEST_ONLY_PACKAGES = ["saxon-js", "xslt3"];
const TEST_ONLY_LITERAL = new RegExp(
  `(['"\`])(${TEST_ONLY_PACKAGES.join("|")})(\\/[^'"\`]*)?\\1`,
  "g",
);
const RUNTIME_DEPENDENCY_FIELDS = ["dependencies", "optionalDependencies", "peerDependencies"];
// Identifier rule runs on code with string contents blanked, so "failed to fetch" text is allowed.
const CLIENT_FORBIDDEN_IDENTIFIERS = [
  [/(^|[^.\w$])fetch\b/, "raw fetch reference is forbidden in the client; use hc RPC"],
];

function walk(dir, out, match = /\.[mc]?tsx?$/) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    if (name === "node_modules") continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out, match);
    else if (match.test(name) && !name.endsWith(".d.ts")) out.push(abs);
  }
  return out;
}

function extractImports(code) {
  const found = [];
  const patterns = [
    [/\b(?:import|export)\s+(type\s+)?[^'"`;]*?\bfrom\s*(['"])([^'"]+)\2/g, 1, 3],
    [/\bimport\s*(['"])([^'"]+)\1/g, null, 2],
    [/\bimport\s*\(\s*(['"`])([^'"`]+)\1/g, null, 2],
  ];
  for (const [re, typeGroup, specGroup] of patterns) {
    for (const m of code.matchAll(re)) {
      found.push({
        spec: m[specGroup],
        typeOnly: typeGroup !== null && Boolean(m[typeGroup]),
        line: lineAt(code, m.index),
      });
    }
  }
  return found;
}

/** Maps a specifier to a repo-relative path when it points inside the repo, else null. */
function resolveLocal(spec, fileAbs) {
  if (spec.startsWith("."))
    return relative(ROOT, resolve(dirname(fileAbs), spec))
      .split(sep)
      .join("/");
  if (/^\/?src\//.test(spec)) return spec.replace(/^\//, "");
  return null;
}

const inLayer = (path, layers) =>
  path !== null && layers.some((l) => path === `src/${l}` || path.startsWith(`src/${l}/`));

const violations = [];
const report = (rel, line, msg) => violations.push(`${rel}:${line}: ${msg}`);

const files = SCANNED_DIRS.flatMap((d) => walk(join(ROOT, d), []));
const stylesheets = walk(join(ROOT, CLIENT_DIR), [], /\.css$/);
for (const abs of stylesheets) {
  const rel = relative(ROOT, abs).split(sep).join("/");
  checkDesignLock(rel, readFileSync(abs, "utf8"), (line, msg) => report(rel, line, msg));
}
for (const abs of files) {
  const rel = relative(ROOT, abs).split(sep).join("/");
  const src = readFileSync(abs, "utf8");
  try {
    checkDesignLock(rel, src, (line, msg) => report(rel, line, msg));
  } catch (err) {
    report(rel, 1, `design lock could not parse the file: ${err.message.split("\n")[0]}`);
  }
  const lineCount = src.endsWith("\n") ? src.split("\n").length - 1 : src.split("\n").length;
  if (lineCount > MAX_LINES) report(rel, 1, `${lineCount} lines (max ${MAX_LINES})`);

  const [code, bare] = strip(src);
  if (rel.startsWith("src/")) {
    for (const m of code.matchAll(TEST_ONLY_LITERAL))
      report(rel, lineAt(code, m.index), `test-only XSLT engine "${m[2]}" referenced from src/`);
  }

  // AC17.8 / PRODUCT Q5: the evaluation harness (and its second provider adapter) is a separate
  // entry point; no application code may import it, so it can never reach a server bundle.
  if (rel.startsWith("src/") && !rel.startsWith(EVAL_DIR)) {
    for (const { spec, line } of extractImports(code)) {
      if (inLayer(resolveLocal(spec, abs), ["eval"]))
        report(rel, line, `import "${spec}" of the evaluation harness (src/eval) from the app`);
    }
  }

  const isPure = PURE_DIRS.some((d) => rel.startsWith(d));
  const isClient = rel.startsWith(CLIENT_DIR);
  if (!isPure && !isClient) continue;

  for (const { spec, typeOnly, line } of extractImports(code)) {
    const local = resolveLocal(spec, abs);
    if (isPure) {
      if (PURE_FORBIDDEN_SPECIFIERS.some((re) => re.test(spec)))
        report(rel, line, `forbidden import "${spec}" in the functional core`);
      if (inLayer(local, ["db", "server", "client"]))
        report(rel, line, `forbidden import "${spec}" (shell layer) in the functional core`);
    }
    if (isClient && !typeOnly && inLayer(local, ["db", "server"]))
      report(rel, line, `runtime import "${spec}" from db/server in the client; use "import type"`);
  }
  const checks = isPure
    ? [[PURE_FORBIDDEN_TEXT, code]]
    : [
        [CLIENT_FORBIDDEN_TEXT, code],
        [CLIENT_FORBIDDEN_IDENTIFIERS, bare],
      ];
  const seen = new Set();
  for (const [rules, text] of checks) {
    for (const [re, msg] of rules) {
      for (const m of text.matchAll(new RegExp(re.source, "g"))) {
        const line = lineAt(text, m.index);
        if (seen.has(line)) continue;
        seen.add(line);
        report(rel, line, msg);
      }
    }
  }
}

for (const rel of BUILD_CONFIGS) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) continue;
  const [code] = strip(readFileSync(abs, "utf8"));
  for (const { spec, line } of extractImports(code)) {
    const local = spec.startsWith(".")
      ? relative(ROOT, resolve(dirname(abs), spec))
          .split(sep)
          .join("/")
      : null;
    if (local !== null && TEST_CODE.test(local)) {
      report(
        rel,
        line,
        `build config must not import test code "${spec}" (absent from the Docker build)`,
      );
    }
  }
}

const pkgPath = join(ROOT, "package.json");
if (existsSync(pkgPath)) {
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  for (const field of RUNTIME_DEPENDENCY_FIELDS) {
    for (const name of TEST_ONLY_PACKAGES) {
      if (pkg[field] && Object.hasOwn(pkg[field], name))
        violations.push(`package.json: test-only XSLT engine "${name}" in ${field}`);
    }
  }
}

if (violations.length > 0) {
  console.error(`check-boundaries: ${violations.length} violation(s)`);
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}
console.log(`check-boundaries: ${files.length} files + ${stylesheets.length} stylesheets OK`);
