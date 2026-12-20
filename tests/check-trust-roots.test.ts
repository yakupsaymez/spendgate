import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPinnedRoots, loadTestRoot } from "../src/server/einvoice/signature/roots";

// AC23.8, ADR-0016 §9, §10: the pinned list changes only by PR; the script fails `check` and the
// application refuses to start on the same mismatches.

const SCRIPT = join(process.cwd(), "scripts/check-trust-roots.mjs");
const DIR = "src/server/einvoice/signature/roots";
const PIN = "src/server/einvoice/signature/test-root.sha256";
const TEST_ROOT = join(process.cwd(), "tests/fixtures/einvoice/signing/test-root.pem");
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

/** A copy of the real roots folder and test pin in a throwaway root. */
function copy(): string {
  const root = mkdtempSync(join(tmpdir(), "sg-trust-roots-"));
  roots.push(root);
  cpSync(join(process.cwd(), DIR), join(root, DIR), { recursive: true });
  cpSync(join(process.cwd(), PIN), join(root, PIN));
  return root;
}

const run = (root: string) => {
  const res = spawnSync(process.execPath, [SCRIPT, "--root", root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
};

const listPath = (root: string) => join(root, DIR, "ROOTS.sha256");

describe("check-trust-roots (AC23.8)", () => {
  it("passes on the real repository with 26 pinned certificates", () => {
    const res = run(process.cwd());
    expect(res).toMatchObject({ status: 0 });
    expect(res.output).toContain("OK (26 pinned certificates)");
  });

  it("fails on an unlisted file, even a real certificate", () => {
    const root = copy();
    cpSync(TEST_ROOT.replace("test-root", "rogue-root"), join(root, DIR, "extra.crt"));
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${DIR}/extra.crt: not listed in ROOTS.sha256`);
  });

  it("fails on a changed file and on a listed file that is missing", () => {
    const root = copy();
    const target = join(root, DIR, "mmeshs-s3.crt");
    writeFileSync(target, Buffer.concat([readFileSync(target), Buffer.from("\n")]));
    rmSync(join(root, DIR, "KOKSHS.V7.crt"));
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${DIR}/mmeshs-s3.crt: digest differs`);
    expect(res.output).toContain(`${DIR}/KOKSHS.V7.crt: listed but missing`);
  });

  it("fails on the test root even when it is listed (ADR-0016 §9)", () => {
    const root = copy();
    cpSync(TEST_ROOT, join(root, DIR, "test-root.pem"));
    const line = `${sha256(readFileSync(TEST_ROOT))}  test-root.pem\n`;
    writeFileSync(listPath(root), readFileSync(listPath(root), "utf8") + line);
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${DIR}/test-root.pem: the test root is never pinned`);
  });

  it("fails on a non-certificate, a folder and a malformed list line", () => {
    const root = copy();
    writeFileSync(join(root, DIR, "notes.txt"), "x");
    const line = `${sha256(Buffer.from("x"))}  notes.txt\nnot a line\n`;
    writeFileSync(listPath(root), readFileSync(listPath(root), "utf8") + line);
    mkdirSync(join(root, DIR, "old"));
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${DIR}/notes.txt: not an X.509 certificate`);
    expect(res.output).toContain(`${DIR}/old: folders are not allowed`);
    expect(res.output).toContain(`${DIR}/ROOTS.sha256:28: malformed line`);
  });
});

describe("application start checks (ADR-0016 §9, §10)", () => {
  it("loads the 26 pinned roots from the real folder", () => {
    expect(loadPinnedRoots(join(process.cwd(), DIR))).toHaveLength(26);
  });

  it("refuses an unlisted or changed root", () => {
    const root = copy();
    writeFileSync(join(root, DIR, "extra.crt"), "x");
    expect(() => loadPinnedRoots(join(root, DIR))).toThrow("unlisted file extra.crt");
    rmSync(join(root, DIR, "extra.crt"));
    writeFileSync(join(root, DIR, "mobil-s5.crt"), "x");
    expect(() => loadPinnedRoots(join(root, DIR))).toThrow("digest mismatch for mobil-s5.crt");
  });

  it("accepts only the pinned test root file", () => {
    const pin = join(process.cwd(), PIN);
    expect(loadTestRoot(TEST_ROOT, pin).equals(readFileSync(TEST_ROOT))).toBe(true);
    const other = TEST_ROOT.replace("test-root", "test-ec-root");
    expect(() => loadTestRoot(other, pin)).toThrow("does not match the pinned one");
  });
});
