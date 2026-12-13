import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/check-boundaries.mjs");
const roots: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "sg-boundaries-"));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

function run(root: string) {
  const res = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

const lines = (n: number) =>
  Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`).join("\n");

// Writes template placeholders as #{...} to keep fixture source out of noTemplateCurlyInString.
const tpl = (code: string) => code.replaceAll("#{", "${");

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-boundaries", () => {
  it("passes on the real repository", () => {
    expect(run(process.cwd()).status).toBe(0);
  });

  it("passes when domain/contracts folders do not exist", () => {
    expect(run(fixture({ "src/server/a.ts": "export const a = 1;\n" })).status).toBe(0);
  });

  it("allows exactly 350 lines and rejects 351 in src, tests and e2e", () => {
    expect(run(fixture({ "src/server/a.ts": lines(350) })).status).toBe(0);
    for (const dir of ["src/server", "tests", "e2e"]) {
      const res = run(fixture({ [`${dir}/big.ts`]: lines(351) }));
      expect(res.status).toBe(1);
      expect(res.output).toContain("351 lines");
    }
  });

  it("rejects infrastructure imports in src/domain and src/contracts", () => {
    const cases = [
      'import { Hono } from "hono";',
      'import { eq } from "drizzle-orm";',
      'import postgres from "postgres";',
      'import { useState } from "react";',
      'import { createRoot } from "react-dom/client";',
      'import { useQuery } from "@tanstack/react-query";',
      'import { readFileSync } from "node:fs";',
      'import { createServer } from "node:http";',
      'import { users } from "../db/schema";',
      'export { createApp } from "../server/app";',
      'import "../client/main";',
      'const m = await import("../server/app");',
    ];
    for (const dir of ["src/domain", "src/contracts"]) {
      for (const code of cases) {
        const res = run(fixture({ [`${dir}/x.ts`]: `${code}\n` }));
        expect(res.status, `${dir}: ${code}`).toBe(1);
      }
    }
  });

  it("rejects process.env and new Date( in src/domain", () => {
    expect(run(fixture({ "src/domain/a.ts": "export const u = process.env.X;\n" })).status).toBe(1);
    expect(run(fixture({ "src/domain/a.ts": "export const d = new Date();\n" })).status).toBe(1);
  });

  it("ignores forbidden text inside comments", () => {
    const code = [
      '// import { Hono } from "hono";',
      "/* process.env.X",
      "   new Date( */",
      'import { z } from "zod";',
      "export const s = z.string(); // fetch(url)",
    ].join("\n");
    expect(run(fixture({ "src/domain/a.ts": code, "src/client/b.ts": code })).status).toBe(0);
  });

  it("rejects raw fetch in src/client", () => {
    expect(run(fixture({ "src/client/a.ts": 'fetch("/auth/me");\n' })).status).toBe(1);
    expect(run(fixture({ "src/client/a.ts": 'window.fetch("/auth/me");\n' })).status).toBe(1);
  });

  it("catches forbidden code hidden in template expressions and after regex literals", () => {
    const domainCases = [
      tpl("export const id = `#{new Date().toISOString()}-#{process.env.X}`;"),
      "export const re = /^[^']+$/;\nexport const u = process.env.X;",
      "export const m = import(`../server/app`);",
    ];
    for (const code of domainCases) {
      expect(run(fixture({ "src/domain/a.ts": `${code}\n` })).status, code).toBe(1);
    }
    const clientCases = [
      tpl('export const r = `#{await fetch("/x")}`;'),
      "const f = fetch;\nf('/x');",
      'globalThis["fetch"]("/x");',
    ];
    for (const code of clientCases) {
      expect(run(fixture({ "src/client/a.ts": `${code}\n` })).status, code).toBe(1);
    }
  });

  it("allows fetch mentioned inside plain string text and app.fetch method calls", () => {
    const code = 'export const msg = "failed to fetch data";\nexport const h = app.fetch(req);\n';
    expect(run(fixture({ "src/client/a.ts": code })).status).toBe(0);
  });

  it("scans .mts and .cts files too", () => {
    expect(run(fixture({ "src/domain/a.mts": 'import { Hono } from "hono";\n' })).status).toBe(1);
    expect(run(fixture({ "src/server/a.cts": lines(351) })).status).toBe(1);
  });

  it("AC17.8 no application code imports the evaluation harness (src/eval)", () => {
    const evalFile = { "src/eval/gemini.ts": "export const g = 1;\n" };
    for (const [file, code] of [
      ["src/server/llm/config.ts", 'import { g } from "../../eval/gemini";'],
      ["src/server/app.ts", 'import type { g } from "../eval/gemini";'],
      ["src/domain/a.ts", 'export { g } from "../eval/gemini";'],
      ["src/client/a.ts", 'import "../eval/gemini";'],
    ]) {
      const res = run(fixture({ ...evalFile, [file as string]: `${code}\n` }));
      expect(res.status, code).toBe(1);
      expect(res.output).toContain("of the evaluation harness (src/eval) from the app");
    }
    const inside = { ...evalFile, "src/eval/run.ts": 'import { g } from "./gemini";\n' };
    expect(run(fixture(inside)).status).toBe(0);
  });

  it("allows type-only server imports in src/client but rejects value imports", () => {
    const typeOnly = 'import type { AppType } from "../server/app";\n';
    expect(run(fixture({ "src/client/a.ts": typeOnly })).status).toBe(0);
    for (const code of [
      'import { createApp } from "../server/app";',
      'import { type AppType } from "../server/app";',
      'import { users } from "../db/schema";',
    ]) {
      expect(run(fixture({ "src/client/a.ts": `${code}\n` })).status, code).toBe(1);
    }
  });

  // ADR-0007: the Docker build context has no tests/ or e2e/, so the build configs must not
  // depend on them (a `./tests/db-guard.ts` import once broke `docker compose up --build`).
  it("rejects tests/ and e2e/ imports in vite.config.ts and vite.server.config.ts", () => {
    for (const config of ["vite.config.ts", "vite.server.config.ts"]) {
      for (const code of [
        'import { assertTestDatabaseName } from "./tests/db-guard.ts";',
        'import { x } from "./tests/fixtures/files";',
        'export { y } from "./e2e/support/helpers.ts";',
        'import "./tests/setup";',
      ]) {
        const res = run(fixture({ [config]: `${code}\n` }));
        expect(res.status, `${config}: ${code}`).toBe(1);
        expect(res.output).toContain(`${config}:1: build config must not import test code`);
      }
    }
  });

  it("allows build configs to import src/ and packages, and vitest.config.ts to import tests/", () => {
    const ok = fixture({
      "vite.config.ts":
        'import react from "@vitejs/plugin-react";\nimport { API_PREFIXES } from "./src/contracts/api-prefixes.ts";\n',
      "vite.server.config.ts": 'import { defineConfig } from "vite";\n',
      "vitest.config.ts": 'import { assertTestDatabaseName } from "./tests/db-guard.ts";\n',
    });
    expect(run(ok).status).toBe(0);
  });
});

describe("design lock (AC7.3)", () => {
  const page = (rel: string, content: string) => run(fixture({ [rel]: `${content}\n` }));

  it("rejects raw colours in page CSS", () => {
    for (const decl of [
      "color: #c2202b;",
      "background: #FFF;",
      "border-color: rgb(0 0 0);",
      "color: rgba(0, 0, 0, 0.5);",
      "fill: hsl(0 50% 50%);",
      "color: hsla(0, 50%, 50%, 1);",
      "color: oklch(0.6 0.2 30);",
      "color: color-mix(in srgb, var(--ink), white);",
    ]) {
      const res = page("src/client/screens/a.css", `.a { ${decl} }`);
      expect(res.status, decl).toBe(1);
      expect(res.output, decl).toContain("design lock");
    }
  });

  it("rejects spacing outside var(--…), 0 and auto in page CSS", () => {
    for (const decl of [
      "padding: 8px;",
      "margin: 0 1rem;",
      "gap: 4px;",
      "padding-inline: var(--sp-4) 2px;",
      "margin-top: calc(var(--sp-4) + 2px);",
      "inset: 10%;",
    ]) {
      expect(page("src/client/screens/a.css", `.a { ${decl} }`).status, decl).toBe(1);
    }
  });

  it("accepts token-only page CSS, ID selectors and media queries", () => {
    const css = [
      "/* #c2202b in a comment is fine */",
      "#top, #link-band:hover { color: var(--ink); background: var(--s1); }",
      ".a { padding: var(--sp-4) 0; margin: 0 auto; gap: var(--sp-2);",
      "  margin-left: calc(var(--sp-4) * -1); width: 440px; border: var(--stroke) solid var(--line); }",
      "@media (min-width: 1280px) { .a { padding-block: var(--sp-8); } }",
    ].join("\n");
    const res = page("src/client/screens/a.css", css);
    expect(res.status, res.output).toBe(0);
  });

  it("lets tokens.css and src/client/ui/** hold raw values", () => {
    expect(page("src/client/tokens.css", ":root { --acc: #1c2f5e; --sp-2: 2px; }").status).toBe(0);
    expect(page("src/client/ui/ui.css", ".x { padding: 2px; color: rgb(0 0 0); }").status).toBe(0);
    expect(
      page("src/client/ui/x.tsx", "export const X = () => <i style={{ color: '#fff' }} />;").status,
    ).toBe(0);
  });

  it("rejects an inline style attribute in page TSX, found by AST", () => {
    for (const code of [
      "export const A = () => <div style={{ padding: 4 }} />;",
      "const s = {};\nexport const A = () => <div className='a' style={s} />;",
      "export const A = () => (\n  <p\n    style={undefined}\n  />\n);",
    ]) {
      const res = page("src/client/screens/a.tsx", code);
      expect(res.status, code).toBe(1);
      expect(res.output, code).toContain("inline style");
    }
  });

  it("rejects raw colours hidden in custom properties of page CSS", () => {
    const res = page("src/client/screens/a.css", ".row { --c: #ff0000; color: var(--c); }");
    expect(res.status).toBe(1);
    expect(res.output).toContain("design lock");
  });

  it("rejects inline style through spread, createElement, setAttribute and .style", () => {
    for (const code of [
      'export const A = () => <div {...{ style: { color: "red" } }} />;',
      'import { createElement } from "react";\nexport const a = createElement("div", { style: { margin: 4 } });',
      'export const f = (el: HTMLElement) => el.setAttribute("style", "margin:4px");',
      'export const f = (el: HTMLElement) => { el.style.margin = "4px"; };',
      'export const p = { "style": { margin: 4 } };',
    ]) {
      const res = page("src/client/screens/a.tsx", code);
      expect(res.status, code).toBe(1);
      expect(res.output, code).toContain("inline style");
    }
  });

  it("rejects raw colour literals in page TSX/TS but not look-alikes", () => {
    for (const code of [
      'export const c = "#1c2f5e";',
      "export const c = 'rgba(0,0,0,.4)';",
      'export const A = () => <svg><path fill="#000" /></svg>;',
    ]) {
      expect(page("src/client/screens/a.tsx", code).status, code).toBe(1);
    }
    const ok = [
      'export const A = () => <a href="#main" data-style="x">skip</a>;',
      "// style={{ color: '#fff' }} in a comment\nexport const s = 'style';",
      'export const p = "stroke: currentColor";',
    ].join("\n");
    expect(page("src/client/screens/a.tsx", ok).status).toBe(0);
  });
});
