import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// A module that runs its CLI when `import.meta.url === file://argv[1]` must stay its own bundle
// entry: inlined into another entry, the check compares that entry's URL and is true, so the CLI
// also runs inside it (found in C5 part 4: backup-snapshot's CLI ran at every ops start).
// Only modules reachable from an entry matter; tsx-only dev scripts keep their own URL.
const MAIN_GUARD = /import\.meta\.url\s*===\s*`file:\/\/\$\{process\.argv\[1\]\}`/;
const RELATIVE_IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g;

function entries(): string[] {
  const config = readFileSync("vite.server.config.ts", "utf8");
  const input = config.slice(config.indexOf("input:"), config.indexOf("output:"));
  return [...input.matchAll(/"(src\/[^"]+\.ts)"/g)].map((m) => m[1] as string);
}

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const file of [base, `${base}.ts`, `${base}/index.ts`]) {
    if (file.endsWith(".ts") && existsSync(file)) return relative(process.cwd(), file);
  }
  return null;
}

function reachable(roots: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...roots];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, "utf8").matchAll(RELATIVE_IMPORT)) {
      const next = resolveImport(file, m[1] as string);
      if (next) queue.push(next);
    }
  }
  return seen;
}

describe("vite.server.config.ts entries (ADR-0007)", () => {
  it("makes every bundled module with a main-module check its own entry", () => {
    const roots = entries();
    expect(roots).toEqual(expect.arrayContaining(["src/server/index.ts", "src/db/ops-run.ts"]));
    const guarded = [...reachable(roots)].filter((f) => MAIN_GUARD.test(readFileSync(f, "utf8")));
    expect(guarded).toContain("src/db/ops-run.ts");
    expect(guarded.filter((f) => !roots.includes(f)).sort()).toEqual([]);
  });
});
