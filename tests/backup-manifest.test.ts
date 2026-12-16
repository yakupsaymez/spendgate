import { chmodSync, cpSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BackupManifest } from "../src/contracts/backup-manifest";
import { collectManifest, verifyRestore } from "../src/db/backup-manifest";
import { markExpiredFiles } from "../src/server/file-retention";
import { netInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

const URL_ = process.env.DATABASE_URL as string;

describe("AC12.2/12.3 backup manifest: restore is verified against what the backup recorded", () => {
  const s = setupDocumentsSuite("fake");
  const { h } = s;
  let manifest: BackupManifest;
  let work = "";
  let blobKey = "";

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-manifest-"));
    expect((await s.setEnvelope(1_000_000, "2031-05")).status).toBe(200);
    const res = await s.uploadFile(
      asFile(demoPdf("manifest drill invoice"), "manifest.pdf"),
      output(netInvoice(25_000, "2031-05-15")),
    );
    expect(res.status).toBe(201);
    const doc = (await res.json()) as { id: string };
    const token = await s.submitOk(doc.id);
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    manifest = await collectManifest(URL_);
    blobKey = manifest.blobs[0]?.key as string;
  });
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  const restoredCopy = (name: string) => {
    const dir = join(work, name);
    cpSync(h.blobRoot, dir, { recursive: true });
    return dir;
  };

  it("records row counts (sessions excluded), envelope ledger sums and blob hashes", () => {
    expect(manifest.tables["public.users"]).toBe(2);
    expect(manifest.tables["drizzle.__drizzle_migrations"]).toBeGreaterThanOrEqual(18);
    expect(Object.keys(manifest.tables)).not.toContain("public.sessions");
    expect(Object.values(manifest.envelopes)).toContain("25000");
    expect(manifest.blobs).toHaveLength(1);
    expect(blobKey).toMatch(/^[0-9a-f]{2}\/[0-9a-f]{64}$/);
  });

  it("a complete restore verifies clean", async () => {
    expect(await verifyRestore(manifest, URL_, restoredCopy("complete"))).toEqual([]);
  });

  it("catches a blob deliberately left out of the restored store", async () => {
    const dir = restoredCopy("missing");
    unlinkSync(join(dir, blobKey));
    expect(await verifyRestore(manifest, URL_, dir)).toEqual([
      { kind: "MISSING_BLOB", detail: blobKey },
    ]);
  });

  it("catches a restored blob whose bytes no longer match file_sha256", async () => {
    const dir = restoredCopy("tampered");
    chmodSync(join(dir, blobKey), 0o644);
    writeFileSync(join(dir, blobKey), "not the original bytes");
    const problems = await verifyRestore(manifest, URL_, dir);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ kind: "HASH_MISMATCH" });
    expect(problems[0]?.detail).toContain(blobKey);
  });

  it("catches a row count or an envelope ledger sum that differs from the manifest", async () => {
    const [envelopeId] = Object.keys(manifest.envelopes);
    const expected: BackupManifest = {
      ...manifest,
      tables: { ...manifest.tables, "public.users": 3 },
      envelopes: { ...manifest.envelopes, [envelopeId as string]: "25001" },
    };
    const kinds = (await verifyRestore(expected, URL_, restoredCopy("counts"))).map((p) => p.kind);
    expect(kinds).toEqual(["ROW_COUNT", "LEDGER"]);
  });

  it("AC20.7: a marked row's file is expected missing; an unmarked one is still MISSING_BLOB", async () => {
    const res = await s.uploadFile(
      asFile(demoPdf("manifest purged invoice"), "manifest-purged.pdf"),
      output({ ...netInvoice(25_000, "2031-05-16"), invoiceNo: "MANIFEST-PURGED" }),
    );
    const doc = (await res.json()) as { id: string; file: { sha256: string } };
    const key = `${doc.file.sha256.slice(0, 2)}/${doc.file.sha256}`;
    expect((await s.discard(doc.id)).status).toBe(200);
    expect((await collectManifest(URL_)).blobs.map((b) => b.key)).toContain(key);

    const future = new Date(Date.now() + 365 * 86_400_000);
    await markExpiredFiles(h.conn.db, { now: future, days: 90, apply: true });
    const after = await collectManifest(URL_);
    expect(after.blobs.map((b) => b.key)).toEqual([blobKey]);
    const dir = restoredCopy("purged");
    unlinkSync(join(dir, key));
    expect(await verifyRestore(after, URL_, dir)).toEqual([]);
    unlinkSync(join(dir, blobKey));
    expect(await verifyRestore(after, URL_, dir)).toEqual([
      { kind: "MISSING_BLOB", detail: blobKey },
    ]);
  });
});
