#!/usr/bin/env node
// PR metadata gates run by .github/workflows/pr-meta.yml on non-draft PRs.
//   product-sync (AC13B.4): a PR that changes contracts, schema, migrations, domain or server code
//   must also change docs/PRODUCT.md or say why not with a body line "PRODUCT: değişmedi — <gerekçe>".
// Usage: PR_BODY="..." BASE_REF=origin/main node scripts/check-pr-meta.mjs product-sync
//        git diff --name-status A...B | PR_BODY="..." node scripts/check-pr-meta.mjs product-sync --stdin
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BEHAVIOR_PATHS = [
  /^src\/contracts\//,
  /^src\/db\/schema/,
  /^drizzle\//,
  /^src\/domain\//,
  /^src\/server\//,
];
const PRODUCT = "docs/PRODUCT.md";
const PRODUCT_UNCHANGED = /^PRODUCT: değişmedi — \S/m;

const mode = process.argv[2];
const body = (process.env.PR_BODY ?? "").replaceAll("\r\n", "\n");

function changedPaths() {
  const raw = process.argv.includes("--stdin")
    ? readFileSync(0, "utf8")
    : execFileSync(
        "git",
        ["diff", "--name-status", `${process.env.BASE_REF ?? "origin/main"}...HEAD`],
        {
          encoding: "utf8",
        },
      );
  return raw
    .split("\n")
    .filter((l) => l.trim() !== "")
    .flatMap((l) => l.split("\t").slice(1));
}

function productSync() {
  const paths = changedPaths();
  const behavior = paths.filter((p) => BEHAVIOR_PATHS.some((re) => re.test(p)));
  if (behavior.length === 0) return "product-sync: OK (no behavior paths changed)";
  if (paths.includes(PRODUCT)) return `product-sync: OK (${PRODUCT} changed)`;
  if (PRODUCT_UNCHANGED.test(body)) return "product-sync: OK (PRODUCT: değişmedi line present)";
  console.error(`product-sync: behavior paths changed but ${PRODUCT} did not:`);
  for (const p of behavior) console.error(`  ${p}`);
  console.error(`Update ${PRODUCT} or add a PR body line "PRODUCT: değişmedi — <gerekçe>".`);
  process.exit(1);
}

const MODES = { "product-sync": productSync };
if (!MODES[mode]) {
  console.error(
    `check-pr-meta: unknown mode "${mode}"; expected ${Object.keys(MODES).join(" | ")}`,
  );
  process.exit(2);
}
console.log(MODES[mode]());
