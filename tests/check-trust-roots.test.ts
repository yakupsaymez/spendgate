import { spawnSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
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
const TEST_CERTS = "src/server/einvoice/signature/test-certs.sha256";
const SIGNING = "tests/fixtures/einvoice/signing";
const TEST_ROOT = join(process.cwd(), SIGNING, "test-root.pem");
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

/** A copy of the real roots folder, both test lists and the test PKI in a throwaway root. */
function copy(): string {
  const root = mkdtempSync(join(tmpdir(), "sg-trust-roots-"));
  roots.push(root);
  cpSync(join(process.cwd(), DIR), join(root, DIR), { recursive: true });
  cpSync(join(process.cwd(), PIN), join(root, PIN));
  cpSync(join(process.cwd(), TEST_CERTS), join(root, TEST_CERTS));
  cpSync(join(process.cwd(), SIGNING), join(root, SIGNING), { recursive: true });
  return root;
}

const run = (root: string) => {
  const res = spawnSync(process.execPath, [SCRIPT, "--root", root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
};

const listPath = (root: string) => join(root, DIR, "ROOTS.sha256");

/** Puts `bytes` in the roots folder under `name` and lists it with its correct digest. */
function pin(root: string, name: string, bytes: Buffer) {
  writeFileSync(join(root, DIR, name), bytes);
  writeFileSync(
    listPath(root),
    `${readFileSync(listPath(root), "utf8")}${sha256(bytes)}  ${name}\n`,
  );
}

const fixture = (name: string) => readFileSync(join(process.cwd(), SIGNING, name));
const derOf = (pem: Buffer) => Buffer.from(new X509Certificate(pem).raw);

/** The same test certificate in forms whose bytes differ from the fixture file (ADR-0016 §9). */
const DISGUISES: [string, string, () => Buffer][] = [
  ["the test root as PEM under another name", "kamusm-kok-v8.crt", () => fixture("test-root.pem")],
  ["the test root as DER", "kok.cer", () => derOf(fixture("test-root.pem"))],
  [
    "the test root as CRLF PEM",
    "kok-crlf.pem",
    () => Buffer.from(fixture("test-root.pem").toString("utf8").replace(/\n/g, "\r\n")),
  ],
  [
    "the test root re-signed with the same key (other fingerprint, same SPKI)",
    "kok-resigned.cer",
    () => {
      const der = derOf(fixture("test-root.pem"));
      der[der.length - 1] = (der[der.length - 1] as number) ^ 1;
      return der;
    },
  ],
  ["the test EC root", "ec-kok.crt", () => fixture("test-ec-root.pem")],
  ["a test intermediate", "ara.crt", () => fixture("test-ec-sub.pem")],
  ["a test leaf", "yaprak.crt", () => fixture("test-leaf-rsa.pem")],
];

describe("check-trust-roots (AC23.8)", () => {
  it("passes on the real repository with 26 pinned certificates", () => {
    const res = run(process.cwd());
    expect(res).toMatchObject({ status: 0 });
    expect(res.output).toContain("OK (26 pinned certificates, 13 test certificates)");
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

  it.each(DISGUISES)("fails on %s even when it is listed (ADR-0016 §9)", (_, name, bytes) => {
    const root = copy();
    pin(root, name, bytes());
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${DIR}/${name}: a repository test certificate is never pinned`);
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

  it("fails when the test certificate list is missing", () => {
    const root = copy();
    rmSync(join(root, TEST_CERTS));
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${TEST_CERTS}: missing`);
  });

  it("fails when the test certificate list lacks a fixture or names one that is gone", () => {
    const root = copy();
    const lines = readFileSync(join(root, TEST_CERTS), "utf8").split("\n");
    const dropped = lines.find((l) => l.endsWith("  test-ec-sub.pem"));
    writeFileSync(join(root, TEST_CERTS), lines.filter((l) => l !== dropped).join("\n"));
    rmSync(join(root, SIGNING, "leaf-rogue.pem"));
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${TEST_CERTS}: test-ec-sub.pem not listed`);
    expect(res.output).toContain(`${TEST_CERTS}: leaf-rogue.pem listed but not a fixture`);
  });

  it("fails when a listed digest differs from the fixture", () => {
    const root = copy();
    const path = join(root, TEST_CERTS);
    const text = readFileSync(path, "utf8");
    const line = text.split("\n").find((l) => l.endsWith("  test-root.pem")) as string;
    writeFileSync(path, text.replace(line, `${"0".repeat(64)}${line.slice(64)}`));
    const res = run(root);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${TEST_CERTS}: test-root.pem digests differ from the fixture`);
  });
});

describe("application start checks (ADR-0016 §9, §10)", () => {
  const testCerts = join(process.cwd(), TEST_CERTS);

  it("loads the 26 pinned roots from the real folder", () => {
    expect(loadPinnedRoots(join(process.cwd(), DIR), testCerts)).toHaveLength(26);
  });

  it("refuses an unlisted or changed root", () => {
    const root = copy();
    writeFileSync(join(root, DIR, "extra.crt"), "x");
    expect(() => loadPinnedRoots(join(root, DIR), testCerts)).toThrow("unlisted file extra.crt");
    rmSync(join(root, DIR, "extra.crt"));
    writeFileSync(join(root, DIR, "mobil-s5.crt"), "x");
    expect(() => loadPinnedRoots(join(root, DIR), testCerts)).toThrow(
      "digest mismatch for mobil-s5.crt",
    );
  });

  it.each(DISGUISES)("refuses %s even when it is listed", (_, name, bytes) => {
    const root = copy();
    pin(root, name, bytes());
    expect(() => loadPinnedRoots(join(root, DIR), testCerts)).toThrow(
      `trust roots: ${name} is a repository test certificate`,
    );
  });

  it("refuses to start without the test certificate list", () => {
    const missing = join(tmpdir(), "sg-no-such-dir", "test-certs.sha256");
    expect(() => loadPinnedRoots(join(process.cwd(), DIR), missing)).toThrow();
  });

  it("accepts only the pinned test root file", () => {
    const pin = join(process.cwd(), PIN);
    expect(loadTestRoot(TEST_ROOT, pin).equals(readFileSync(TEST_ROOT))).toBe(true);
    const other = TEST_ROOT.replace("test-root", "test-ec-root");
    expect(() => loadTestRoot(other, pin)).toThrow("does not match the pinned one");
  });
});
