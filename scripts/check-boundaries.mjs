#!/usr/bin/env node
// Architecture boundary + file size gate. Zero dependencies, deterministic output.
// Usage: node scripts/check-boundaries.mjs [rootDir]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const ROOT = resolve(process.argv[2] ?? process.cwd());
const MAX_LINES = 350;
const SCANNED_DIRS = ["src", "tests", "e2e"];
const PURE_DIRS = ["src/domain/", "src/contracts/"];
const CLIENT_DIR = "src/client/";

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
const CLIENT_FORBIDDEN_TEXT = [
  [/(^|[^.\w$])fetch\s*\(/, "raw fetch( is forbidden in the client; use hc RPC + TanStack Query"],
  [/\b(window|globalThis|self)\.fetch\s*\(/, "raw fetch( is forbidden in the client; use hc RPC"],
];

function walk(dir, out) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    if (name === "node_modules") continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else if (/\.tsx?$/.test(name)) out.push(abs);
  }
  return out;
}

/**
 * Returns [code, bare]: `code` has comments blanked; `bare` additionally blanks string contents.
 * Newlines are preserved so indices map to the original line numbers.
 */
function strip(src) {
  let code = "";
  let bare = "";
  let i = 0;
  const keep = (ch, inString) => {
    code += ch;
    bare += inString && ch !== "\n" ? " " : ch;
  };
  const blank = (ch) => {
    const out = ch === "\n" ? "\n" : " ";
    code += out;
    bare += out;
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
    } else if (ch === '"' || ch === "'" || ch === "`") {
      keep(src[i++], false);
      while (i < src.length && src[i] !== ch) {
        if (src[i] === "\\" && i + 1 < src.length) keep(src[i++], true);
        keep(src[i++], true);
      }
      if (i < src.length) keep(src[i++], false);
    } else {
      keep(src[i++], false);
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
    [/\bimport\s*\(\s*(['"])([^'"]+)\1/g, null, 2],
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
for (const abs of files) {
  const rel = relative(ROOT, abs).split(sep).join("/");
  const src = readFileSync(abs, "utf8");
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
  const rules = isPure ? PURE_FORBIDDEN_TEXT : CLIENT_FORBIDDEN_TEXT;
  for (const [re, msg] of rules) {
    const global = new RegExp(re.source, "g");
    for (const m of bare.matchAll(global)) report(rel, lineAt(bare, m.index), msg);
  }
}

if (violations.length > 0) {
  console.error(`check-boundaries: ${violations.length} violation(s)`);
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}
console.log(`check-boundaries: ${files.length} files OK`);
