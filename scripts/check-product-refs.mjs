#!/usr/bin/env node
// Spec reference gate (AC13B.3, AC13A.3). Every bullet and table row in docs/PRODUCT.md §2–§7 is a
// rule and carries at least one [ADR-000N §M] or [ACn.m] that really exists; §8 rows carry [#N].
// It checks that a reference exists, not that it supports the rule, nor that issue #N is open.
// Usage: node scripts/check-product-refs.mjs [rootDir]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(process.argv[2] ?? process.cwd());
const PRODUCT = "docs/PRODUCT.md";
/** The roadmap and its archived slices; the archives are a citation source only (ADR-0027 §1). */
const AC_SOURCES = [
  "docs/ROADMAP.md",
  "docs/archive/ROADMAP-v3.md",
  "docs/archive/ROADMAP-v1-v2.md",
];
const RULE_SECTIONS = [2, 3, 4, 5, 6, 7];
const APPENDIX_SECTION = 8;
const REF = /\[(?:ADR-(\d{4}) §(\d+)|(AC\d+[A-Z]?\.\d+)|#(\d+))\]/g;

const read = (rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), "utf8") : "");

const acIds = new Set(
  AC_SOURCES.flatMap((f) =>
    [...read(f).matchAll(/\*\*(AC\d+[A-Z]?\.\d+)(?=\*\*| \()/g)].map((m) => m[1]),
  ),
);

const adrCache = new Map();
/** Numbers of the items in an ADR's "## Karar" section ("1. ...", "2. ..."). */
function adrSections(number) {
  if (!adrCache.has(number)) {
    const dir = join(ROOT, "docs/adr");
    const file = existsSync(dir)
      ? readdirSync(dir).find((f) => f.startsWith(`${number}-`))
      : undefined;
    const text = file ? readFileSync(join(dir, file), "utf8") : "";
    const decision = text.split(/^## Karar\s*$/m)[1]?.split(/^## /m)[0] ?? "";
    adrCache.set(number, new Set([...decision.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]))));
  }
  return adrCache.get(number);
}

const errors = [];
const lines = read(PRODUCT).split("\n");
if (lines.length < 2) errors.push(`${PRODUCT}: missing`);

const isSeparator = (l) => /^\|[\s:|-]+\|\s*$/.test(l);
let section = 0;
let rules = 0;
let seenRulesHeading = false;
lines.forEach((line, i) => {
  const heading = /^## (\d+)\./.exec(line);
  if (heading) {
    section = Number(heading[1]);
    if (section === 5) seenRulesHeading = true;
    return;
  }
  const isRow = line.startsWith("|") && !isSeparator(line) && !isSeparator(lines[i + 1] ?? "");
  const isItem = /^\s*- /.test(line);
  const at = `${PRODUCT}:${i + 1}`;
  const refs = [...line.matchAll(REF)];
  const issues = refs.filter((r) => r[4] !== undefined);
  const contract = refs.filter((r) => r[4] === undefined);

  if (section === APPENDIX_SECTION) {
    if (isRow && issues.length === 0)
      errors.push(`${at}: appendix row needs an issue reference [#N]`);
    return;
  }
  if (!RULE_SECTIONS.includes(section) || !(isRow || isItem)) return;
  rules += 1;
  if (contract.length === 0) {
    errors.push(
      issues.length > 0
        ? `${at}: [#N] is a reference only in the appendix (§${APPENDIX_SECTION}); cite an ADR or AC`
        : `${at}: rule has no [ADR-000N §M] or [ACn.m] reference`,
    );
  }
  for (const [ref, adr, item, ac] of contract) {
    if (adr !== undefined && !adrSections(adr).has(Number(item))) {
      errors.push(`${at}: ${ref} does not exist (no item ${item} under "## Karar" in ADR-${adr})`);
    }
    if (ac !== undefined && !acIds.has(ac)) {
      errors.push(`${at}: ${ref} does not exist in ${AC_SOURCES.join(" or ")}`);
    }
  }
});

// An empty result is a broken parse, not a clean spec: never pass vacuously.
if (!seenRulesHeading) errors.push(`${PRODUCT}: no '## 5.' section (rules) found`);
else if (rules === 0) errors.push(`${PRODUCT}: found 0 rules in §${RULE_SECTIONS.join(", §")}`);

if (errors.length > 0) {
  console.error(`check-product-refs: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`check-product-refs: ${rules} rules OK`);
