import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { build } from "vite";
import { describe, expect, it } from "vitest";

// A module that runs its CLI when `import.meta.url === file://argv[1]` must stay its own bundle
// entry: inlined into another entry, the check compares that entry's URL and is true, so the CLI
// also runs inside it (found in C5 part 4: backup-snapshot's CLI ran at every ops start).
// Only modules reachable from an entry matter; tsx-only dev scripts keep their own URL.
const MAIN_GUARD = /import\.meta\.url\s*===\s*`file:\/\/\$\{process\.argv\[1\]\}`/;
const RELATIVE_IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g;

function entries(file = "vite.server.config.ts"): string[] {
  const config = readFileSync(file, "utf8");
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

// AC26.7 (ADR-0026 §5): the live check's sample step is its own bundle, outside the image.
describe("vite.samples.config.ts (AC26.7)", () => {
  const SAMPLES = "src/db/livecheck-samples.ts";

  it("no module of the image's bundle reaches the sample step, and var/ stays out of the image", () => {
    const image = [...reachable(entries())];
    expect(image).not.toContain(SAMPLES);
    // Nor what draws its files.
    expect(image).not.toContain("src/db/demo-files.ts");
    expect(readFileSync(".dockerignore", "utf8").split("\n")).toContain("var/");
  });

  it("runs one CLI only and holds no stand-in extractor (PRODUCT Q5)", async () => {
    expect(entries("vite.samples.config.ts")).toEqual([SAMPLES]);
    const guarded = [...reachable([SAMPLES])].filter((f) =>
      MAIN_GUARD.test(readFileSync(f, "utf8")),
    );
    expect(guarded).toEqual([SAMPLES]);
    // What is really bundled: the type-only imports of the extractor module leave nothing behind.
    const built = await build({
      configFile: "vite.samples.config.ts",
      logLevel: "silent",
      build: { write: false },
    });
    const chunks = [built].flat().flatMap((b) => ("output" in b ? b.output : []));
    expect(chunks.map((c) => c.fileName)).toEqual(["livecheck-samples.mjs"]);
    const code = chunks.map((c) => (c.type === "chunk" ? c.code : "")).join("\n");
    expect(code).toContain("persistExtraction");
    expect(code).not.toMatch(/FakeLLMAdapter|DEMO_SCRIPTS|@anthropic-ai/);
  });
});
