import { randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCases, ManifestError, PRIVATE_DIR } from "../src/eval/cases";
import { runEval } from "../src/eval/run";

// V8: the owner's declarations are asked of `real` cases only, so a case that reaches
// eval/private/ (directly, by `..`, or through a symlink) under any other origin is refused
// with its id before a single provider call.

const XML = resolve("tests/fixtures/einvoice/temel-satis.xml");
const made: string[] = [];
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A uniquely named folder inside the real eval/private/ (git-ignored); only it is removed. */
function privateFolder(): string {
  const dir = join(PRIVATE_DIR, `test-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  made.push(dir);
  copyFileSync(XML, join(dir, "fatura.xml"));
  writeFileSync(join(dir, "fatura.pdf"), "%PDF-1.4\n");
  return dir;
}
function manifest(cases: unknown[]): string {
  const dir = mkdtempSync(join(tmpdir(), "sg-eval-private-"));
  made.push(dir);
  const file = join(dir, "manifest.json");
  writeFileSync(file, JSON.stringify({ version: 1, companyTaxId: "1234567890", cases }));
  return file;
}
const fileCase = (id: string, origin: string, pdf: string, xml = XML) => ({
  id,
  origin,
  kind: "digital",
  input: { kind: "file", path: pdf, mimeType: "application/pdf" },
  oracle: { kind: "xml", path: xml },
});
const KEYS = { ANTHROPIC_API_KEY: "placeholder-no-call", ANTHROPIC_MODEL: "claude-sonnet-5-5" };
const run = (set: string, fetch: typeof globalThis.fetch) =>
  runEval({
    argv: ["--adapter=anthropic", `--set=${set}`, `--out=${join(tmpdir(), "sg-eval-unused")}`],
    env: KEYS,
    now: () => new Date("2026-12-13T10:00:00.000Z"),
    clock: () => 0,
    fetch,
  });

describe("Slice 17 — V8 eval/private/ is read by real cases only", () => {
  it("a synthetic case whose input is in eval/private/ is refused with its id; no call", async () => {
    const dir = privateFolder();
    const spy = vi.fn();
    const set = manifest([fileCase("sizinti", "synthetic", join(dir, "fatura.pdf"))]);
    const refused = run(set, spy);
    await expect(refused).rejects.toBeInstanceOf(ManifestError);
    await expect(refused).rejects.toThrow(
      "case sizinti: input path is under eval/private/ but origin is synthetic",
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it("the oracle path counts too, whatever the non-real origin", () => {
    const dir = privateFolder();
    for (const origin of ["synthetic", "synthetic-degraded", "gib-sample"]) {
      const set = manifest([
        {
          id: "kahin",
          origin,
          kind: "digital",
          input: { kind: "generated-pdf" },
          oracle: { kind: "xml", path: join(dir, "fatura.xml") },
        },
      ]);
      expect(() => loadCases(set), origin).toThrow(
        `case kahin: oracle path is under eval/private/ but origin is ${origin}`,
      );
    }
  });

  it("a symlink or a .. path into eval/private/ is resolved and refused; no call", async () => {
    const dir = privateFolder();
    const set = manifest([fileCase("bag", "synthetic", "bag/fatura.pdf")]);
    symlinkSync(dir, join(set, "..", "bag"));
    const spy = vi.fn();
    await expect(run(set, spy)).rejects.toThrow(
      "case bag: input path is under eval/private/ but origin is synthetic",
    );
    const dotted = manifest([
      fileCase("nokta", "gib-sample", `${dir}/../../private/${basename(dir)}/fatura.pdf`),
    ]);
    await expect(run(dotted, spy)).rejects.toThrow("case nokta: input path is under eval/private/");
    expect(spy).not.toHaveBeenCalled();
  });

  it("a real case may read eval/private/ (it then needs the declarations, V8)", () => {
    const dir = privateFolder();
    const set = manifest([
      fileCase("gercek", "real", join(dir, "fatura.pdf"), join(dir, "fatura.xml")),
    ]);
    expect(loadCases(set).map((c) => c.origin)).toEqual(["real"]);
  });
});
