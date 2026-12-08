#!/usr/bin/env node
// Architecture boundary + file size + design lock (AC7.3) gate. Deterministic output.
// Usage: node scripts/check-boundaries.mjs [rootDir]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { checkDesignLock } from "./boundaries/design-lock.mjs";

const ROOT = resolve(process.argv[2] ?? process.cwd());
const MAX_LINES = 350;
const SCANNED_DIRS = ["src", "tests", "e2e"];
const PURE_DIRS = ["src/domain/", "src/contracts/"];
const CLIENT_DIR = "src/client/";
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
];
const PURE_FORBIDDEN_TEXT = [
  [/\bprocess\.env\b/, "process.env is forbidden in the functional core"],
  [/\bnew\s+Date\s*\(/, "new Date( is forbidden in the functional core; pass time as input"],
];
// Call-form rules run on comment-stripped code (string contents kept: fail-safe toward false positives).
const CLIENT_FORBIDDEN_TEXT = [
  [/(^|[^.\w$])fetch\s*\(/, "raw fetch( is forbidden in the client; use hc RPC + TanStack Query"],
  [
    /\b(window|globalThis|self)\s*(\.\s*fetch\b|\[\s*['"`]fetch['"`]\s*\])/,
    "raw fetch is forbidden in the client; use hc RPC",
  ],
];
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

/**
 * Returns [code, bare]: `code` has comments blanked; `bare` additionally blanks string contents
 * (template `${...}` expressions stay visible as code). Newlines are preserved for line numbers.
 */
function strip(src) {
  let code = "";
  let bare = "";
  let i = 0;
  const emit = (ch, inString) => {
    code += ch;
    bare += inString && ch !== "\n" ? " " : ch;
  };
  const blank = (ch) => {
    const out = ch === "\n" ? "\n" : " ";
    code += out;
    bare += out;
  };
  // Each entry is the brace depth of an open `${` expression inside a template literal.
  const templateExprs = [];
  let depth = 0;
  const readTemplate = () => {
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\" && i + 1 < src.length) {
        emit(src[i++], true);
        emit(src[i++], true);
      } else if (src[i] === "$" && src[i + 1] === "{") {
        emit(src[i++], false);
        emit(src[i++], false);
        templateExprs.push(depth);
        depth += 1;
        return;
      } else emit(src[i++], true);
    }
    if (i < src.length) emit(src[i++], false);
  };
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "/" && next === "/") {
      while (i < src.length && src[i] !== "\n") blank(src[i++]);
    } else if (ch === "/" && next === "*") {
      blank(src[i++]);
      blank(src[i++]);
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) blank(src[i++]);
      if (i < src.length) {
        blank(src[i++]);
        blank(src[i++]);
      }
    } else if (ch === '"' || ch === "'") {
      emit(src[i++], false);
      while (i < src.length && src[i] !== ch && src[i] !== "\n") {
        if (src[i] === "\\" && i + 1 < src.length) emit(src[i++], true);
        emit(src[i++], true);
      }
      if (i < src.length && src[i] === ch) emit(src[i++], false);
    } else if (ch === "`") {
      emit(src[i++], false);
      readTemplate();
    } else if (ch === "{") {
      depth += 1;
      emit(src[i++], false);
    } else if (ch === "}") {
      depth -= 1;
      emit(src[i++], false);
      if (templateExprs.length > 0 && templateExprs.at(-1) === depth) {
        templateExprs.pop();
        readTemplate();
      }
    } else {
      emit(src[i++], false);
    }
  }
  return [code, bare];
}

const lineAt = (text, index) => text.slice(0, index).split("\n").length;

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

  const isPure = PURE_DIRS.some((d) => rel.startsWith(d));
  const isClient = rel.startsWith(CLIENT_DIR);
  if (!isPure && !isClient) continue;

  const [code, bare] = strip(src);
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

if (violations.length > 0) {
  console.error(`check-boundaries: ${violations.length} violation(s)`);
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}
console.log(`check-boundaries: ${files.length} files + ${stylesheets.length} stylesheets OK`);
