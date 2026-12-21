import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// AC13B.10: time and randomness reach the functional core as parameters; no TLS client either.
const SCRIPT = join(process.cwd(), "scripts/check-boundaries.mjs");
const roots: string[] = [];

function run(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "sg-purity-"));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  const res = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-boundaries purity (AC13B.10)", () => {
  const violations: [string, string][] = [
    ["export const t = Date.now();", "Date.now( is forbidden"],
    ["export const t = Date . now ();", "Date.now( is forbidden"],
    ["export const r = Math.random();", "Math.random( is forbidden"],
    ['import { request } from "https";', 'forbidden import "https"'],
    ['import { get } from "node:https";', 'forbidden import "node:https"'],
  ];

  it("rejects each rule in src/domain and src/contracts with file:line", () => {
    for (const dir of ["src/domain", "src/contracts"]) {
      for (const [code, message] of violations) {
        const res = run({ [`${dir}/x.ts`]: `export const a = 1;\n${code}\n` });
        expect(res.status, `${dir}: ${code}`).toBe(1);
        expect(res.output).toContain(`${dir}/x.ts:2: ${message}`);
      }
    }
  });

  it("AC23B.2: rejects crypto.randomUUID(, getRandomValues( and node:crypto in src/domain", () => {
    const crypto: [string, string][] = [
      ["export const id = crypto.randomUUID();", "crypto.randomUUID( is forbidden"],
      ["export const id = globalThis.crypto . randomUUID ();", "crypto.randomUUID( is forbidden"],
      ["crypto.getRandomValues(new Uint8Array(4));", "getRandomValues( is forbidden"],
      ['import { randomUUID } from "node:crypto";', 'forbidden import "node:crypto"'],
      ['import { createHash } from "crypto";', 'forbidden import "crypto"'],
    ];
    for (const [code, message] of crypto) {
      const res = run({ "src/domain/x.ts": `export const a = 1;\n${code}\n` });
      expect(res.status, code).toBe(1);
      expect(res.output).toContain(`src/domain/x.ts:2: ${message}`);
    }
    const shell = 'import { randomUUID } from "node:crypto";\nexport const id = randomUUID();\n';
    expect(run({ "src/server/x.ts": shell }).status).toBe(0);
  });

  it("allows the same text in comments and in the shell layer", () => {
    const quiet = [
      "// Date.now() and Math.random() are passed in",
      "export const now = (clock: { now(): number }) => clock.now();",
    ].join("\n");
    expect(run({ "src/domain/x.ts": `${quiet}\n` }).status).toBe(0);
    const shell =
      'import { get } from "node:https";\nexport const t = Date.now() + Math.random();\n';
    expect(run({ "src/server/x.ts": shell }).status).toBe(0);
  });
});
