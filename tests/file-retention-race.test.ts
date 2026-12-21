import { createHash } from "node:crypto";
import { existsSync, readFileSync, unlinkSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createBlobStore } from "../src/server/blob-store";
import { lockStoredFile } from "../src/server/file-lock";
import { cleanOrphanFiles } from "../src/server/file-retention";
import type { FakeScript } from "../src/server/llm/extractor";
import { netInvoice } from "./fixtures";
import { signInPlace } from "./fixtures/einvoice/signing/sign";
import { EINVOICE_FIXTURES, VARIANTS, variantXml } from "./fixtures/einvoice/synthetic";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// ADR-0013 §6: the file lock is held from the write of the bytes to the COMMIT of the row in every
// path that writes a `documents` row with a file, so cleanup can never delete a file between the
// two. Each case: the file already exists unreferenced; the test holds the lock (as cleanup does),
// lets the upload queue on it, deletes the file and releases. The upload must write it again.
const s = setupDocumentsSuite();
const { h } = s;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const keyOf = (hash: string) => `${hash.slice(0, 2)}/${hash}`;
// ADR-0016 §9: signed here, so the hash the test predicts is the hash of the bytes uploaded.
const signed = (text: string) =>
  new TextEncoder().encode(signInPlace(text)) as Uint8Array<ArrayBuffer>;
const xml = (name: string) => signed(readFileSync(join(EINVOICE_FIXTURES, name), "utf8"));

async function lockWaiters(): Promise<number> {
  const [r] = await h.conn.db.execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`,
  );
  return r?.n ?? 0;
}

async function raceUpload(bytes: Uint8Array<ArrayBuffer>, file: File, script?: FakeScript) {
  const hash = sha(bytes);
  const path = join(h.blobRoot, keyOf(hash));
  await createBlobStore(h.blobRoot).put(hash, bytes);
  let release = () => {};
  let locked = () => {};
  const isLocked = new Promise<void>((r) => {
    locked = r;
  });
  const holder = h.conn.db.transaction(async (tx) => {
    await lockStoredFile(tx, hash);
    locked();
    await new Promise<void>((r) => {
      release = r;
    });
  });
  await isLocked;
  const upload = s.uploadFile(file, script, undefined, false);
  const deadline = Date.now() + 10_000;
  while ((await lockWaiters()) === 0) {
    if (Date.now() > deadline) throw new Error("upload never queued on the file lock");
    await new Promise((r) => setTimeout(r, 20));
  }
  unlinkSync(path); // what cleanup does while it holds the lock
  release();
  await holder;
  const res = await upload;
  expect(res.status).toBe(201);
  const { id, status, quarantineReason } = (await res.json()) as {
    id: string;
    status: string;
    quarantineReason: string | null;
  };
  expect(existsSync(path)).toBe(true);
  const preview = await h.app.request(`/documents/${id}/file`, {
    headers: { cookie: h.operatorCookie },
  });
  expect(preview.status).toBe(200);
  return { status, quarantineReason };
}

let seq = 0;
const pdf = () => {
  seq += 1;
  const name = `race-${process.pid}-${seq}.pdf`;
  const bytes = demoPdf(name);
  return { bytes, file: asFile(bytes, name) };
};
const xmlFile = (name: string) => {
  const bytes = xml(name);
  return { bytes, file: asFile(bytes, name, "application/xml") };
};

describe("upload writes its file under the cleanup lock (ADR-0013 §6)", () => {
  it("LLM, extracted", async () => {
    const { bytes, file } = pdf();
    const r = await raceUpload(bytes, file, output(netInvoice(10_000, "2030-03-15")));
    expect(r.status).toBe("EXTRACTED");
  });

  it("LLM, PARSE_FAILED", async () => {
    const { bytes, file } = pdf();
    const r = await raceUpload(bytes, file, { kind: "fail", reason: "REFUSAL" });
    expect(r.quarantineReason).toBe("PARSE_FAILED");
  });

  it("e-Fatura XML, extracted", async () => {
    const { bytes, file } = xmlFile("temel-satis.xml");
    expect((await raceUpload(bytes, file)).status).toBe("EXTRACTED");
  });

  it("e-Fatura XML, quarantined (ETTN duplicate of the live document above)", async () => {
    const { bytes, file } = xmlFile("temel-satis-ettn-ikiz.xml");
    expect((await raceUpload(bytes, file)).quarantineReason).toBe("DUPLICATE_CONFLICT");
  });

  it("e-Fatura XML, PARSE_FAILED", async () => {
    const variant = VARIANTS.find((v) => v.name === "vergi-kodu-bos");
    if (!variant) throw new Error("variant vergi-kodu-bos missing");
    const bytes = signed(variantXml(variant));
    const file = asFile(bytes, "vergi-kodu-bos.xml", "application/xml");
    expect((await raceUpload(bytes, file)).quarantineReason).toBe("PARSE_FAILED");
  });

  it("clean --apply and an upload of the same bytes at once: the file survives", async () => {
    const { bytes, file } = pdf();
    const hash = sha(bytes);
    const path = join(h.blobRoot, keyOf(hash));
    await createBlobStore(h.blobRoot).put(hash, bytes);
    utimesSync(path, new Date(0), new Date(0));
    const now = new Date();
    const [, res] = await Promise.all([
      cleanOrphanFiles(h.conn.db, { root: h.blobRoot, now, graceHours: 0, apply: true }),
      s.uploadFile(file, output(netInvoice(10_000, "2030-03-15"))),
    ]);
    expect(res.status).toBe(201);
    expect(existsSync(path)).toBe(true);
    const { id } = (await res.json()) as { id: string };
    const preview = await h.app.request(`/documents/${id}/file`, {
      headers: { cookie: h.operatorCookie },
    });
    expect(preview.status).toBe(200);
  });
});
