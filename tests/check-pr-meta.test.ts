import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/check-pr-meta.mjs");

function meta(mode: string, nameStatus: string[], body: string) {
  const res = spawnSync(process.execPath, [SCRIPT, mode, "--stdin"], {
    input: `${nameStatus.join("\n")}\n`,
    encoding: "utf8",
    env: { ...process.env, PR_BODY: body },
  });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

describe("check-pr-meta product-sync (AC13B.4)", () => {
  const behavior = [
    "M\tsrc/contracts/documents.ts",
    "M\tsrc/db/schema-documents.ts",
    "A\tdrizzle/0019_x.sql",
    "M\tsrc/domain/outbox.ts",
    "M\tsrc/server/app.ts",
  ];

  it("fails for each behavior path when PRODUCT.md is unchanged and the body is silent", () => {
    for (const line of behavior) {
      const res = meta("product-sync", [line], "## Summary\nfix");
      expect(res.status, line).toBe(1);
      expect(res.output).toContain(line.split("\t")[1]);
    }
  });

  it("passes when docs/PRODUCT.md changes in the same PR", () => {
    expect(meta("product-sync", [...behavior, "M\tdocs/PRODUCT.md"], "").status).toBe(0);
  });

  it("passes with a 'PRODUCT: değişmedi — <gerekçe>' body line, not with an empty reason", () => {
    const ok = "x\r\nPRODUCT: değişmedi — retry timing only, no observable behavior\r\n";
    expect(meta("product-sync", behavior, ok).status).toBe(0);
    expect(meta("product-sync", behavior, "PRODUCT: değişmedi — ").status).toBe(1);
    expect(meta("product-sync", behavior, "PRODUCT: değişmedi").status).toBe(1);
  });

  it("passes when no behavior path changes", () => {
    expect(meta("product-sync", ["M\tdocs/ROADMAP.md", "M\ttests/x.test.ts"], "").status).toBe(0);
    expect(meta("product-sync", ["M\tsrc/client/main.tsx"], "").status).toBe(0);
  });

  it("rejects an unknown mode", () => {
    expect(meta("nope", [], "").status).toBe(2);
  });
});

describe("check-pr-meta oddities (AC13B.13)", () => {
  const check = (body: string) => meta("oddities", [], body);

  it("fails without the heading", () => {
    const res = check("## Summary\nAll good.\nyok\n");
    expect(res.status).toBe(1);
    expect(res.output).toContain('no "## Gözlenen tuhaflıklar" heading');
  });

  it("passes with issue numbers or an explicit 'yok' under the heading", () => {
    expect(check("## Gözlenen tuhaflıklar\n- #46 design audit\n- #48\n").status).toBe(0);
    expect(check("## Summary\nx\n\n## Gözlenen tuhaflıklar\nyok\n\n## Test\nok").status).toBe(0);
    expect(check("### Gözlenen tuhaflıklar\r\n- yok.\r\n").status).toBe(0);
  });

  it("fails when the section is empty or only says something else", () => {
    expect(check("## Gözlenen tuhaflıklar\n\n## Test\nyok").status).toBe(1);
    expect(check("## Gözlenen tuhaflıklar\nnothing notable, yoktu sanırım\n").status).toBe(1);
  });
});
