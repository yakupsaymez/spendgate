import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// N5 (ADR-0010 §1): the XSLT/schematron engine is a test oracle only. It never reaches src/ in any
// layer, nor package.json dependencies (the image installs those with npm ci --omit=dev).
const SCRIPT = join(process.cwd(), "scripts/check-boundaries.mjs");
const roots: string[] = [];

function run(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "sg-oracle-"));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  const res = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

const pkg = (deps: Record<string, Record<string, string>>) =>
  JSON.stringify({ name: "x", ...deps });

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-boundaries XSLT isolation (N5)", () => {
  const forms = [
    'import SaxonJS from "saxon-js";',
    'const s = await import("saxon-js/SaxonJS2N.js");',
    'const s = require("saxon-js");',
    'const cli = require.resolve("xslt3/xslt3.js");',
    "export { x } from 'xslt3';",
  ];

  it("rejects every reference form in every src/ layer with file:line", () => {
    for (const dir of ["src/server", "src/server/llm", "src/db", "src/domain", "src/client"]) {
      for (const code of forms) {
        const res = run({ [`${dir}/x.ts`]: `export const a = 1;\n${code}\n` });
        expect(res.status, `${dir}: ${code}`).toBe(1);
        expect(res.output).toContain(`${dir}/x.ts:2: test-only XSLT engine`);
      }
    }
  });

  it("allows the engine in tests/ and ignores look-alike names in src/", () => {
    const res = run({
      "tests/oracle/schematron.ts": 'import SaxonJS from "saxon-js";\nexport default SaxonJS;\n',
      "src/server/x.ts": 'export const label = "saxon-json";\nexport const y = "my-xslt3";\n',
    });
    expect(res.status, res.output).toBe(0);
  });

  it("rejects the engine in dependencies, optionalDependencies and peerDependencies", () => {
    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      for (const name of ["saxon-js", "xslt3"]) {
        const res = run({ "package.json": pkg({ [field]: { [name]: "2.7.0" } }) });
        expect(res.status, `${field} ${name}`).toBe(1);
        expect(res.output).toContain(`package.json: test-only XSLT engine "${name}" in ${field}`);
      }
    }
  });

  it("allows the engine in devDependencies", () => {
    const res = run({
      "package.json": pkg({ devDependencies: { "saxon-js": "2.7.0", xslt3: "2.7.0" } }),
    });
    expect(res.status, res.output).toBe(0);
  });
});
