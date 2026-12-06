#!/usr/bin/env node
// Fails when product/roadmap/milestone contracts change without a new or updated ADR in the same diff.
// Usage: BASE_REF=origin/main node scripts/check-adr-gate.mjs
//        git diff --name-status A...B | node scripts/check-adr-gate.mjs --stdin
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PROTECTED = ["docs/PRODUCT.md", "docs/ROADMAP.md", "docs/MILESTONES.md"];
const ADR_PATTERN = /^docs\/adr\/[^/]+\.md$/;

const raw = process.argv.includes("--stdin")
  ? readFileSync(0, "utf8")
  : execFileSync(
      "git",
      ["diff", "--name-status", `${process.env.BASE_REF ?? "origin/main"}...HEAD`],
      {
        encoding: "utf8",
      },
    );

// Each line: STATUS<TAB>path, or R###<TAB>old<TAB>new for renames.
const changes = raw
  .split("\n")
  .filter((l) => l.trim() !== "")
  .map((l) => {
    const [status, ...paths] = l.split("\t");
    return { status: status.charAt(0), paths };
  });

const touched = changes.filter((c) => c.paths.some((p) => PROTECTED.includes(p)));
const adrs = changes.filter((c) => "AMR".includes(c.status) && ADR_PATTERN.test(c.paths.at(-1)));

if (touched.length > 0 && adrs.length === 0) {
  console.error("adr-gate: protected contract docs changed without a new or updated ADR:");
  for (const c of touched) console.error(`  ${c.status} ${c.paths.join(" -> ")}`);
  console.error("Add or update an ADR under docs/adr/ in the same PR (see /adr-new).");
  process.exit(1);
}
console.log(
  touched.length > 0
    ? `adr-gate: OK (${adrs.map((c) => c.paths.at(-1)).join(", ")})`
    : "adr-gate: OK (no protected docs changed)",
);
