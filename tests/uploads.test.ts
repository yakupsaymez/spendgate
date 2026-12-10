import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { invoice, line, netInvoice, twoLineInvoice } from "./fixtures";
import { asFile, demoJpeg, demoPdf, demoPng, sized } from "./fixtures/files";
import { type DocBody, output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const MiB = 1024 * 1024;
const T = new Date("2020-01-01T09:00:00Z");

afterEach(() => {
  s.setNow(null);
  s.setExtractDelay(0);
});

type FileInfo = { mime: string; sizeBytes: number; sha256: string } | null;
type Doc = DocBody & { file: FileInfo };

let seq = 0;
const freshPdf = (tag: string) => {
  seq += 1;
  const name = `${tag}-${process.pid}-${seq}.pdf`;
  return asFile(demoPdf(name), name);
};
const body = async (res: Response) =>
  (await res.json()) as Doc & { error?: string; documentId?: string };
const docCount = async () =>
  (await h.conn.db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM documents`))[0]?.n;
const blobFiles = () =>
  readdirSync(h.blobRoot, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && !e.parentPath.includes(".tmp"))
    .map((e) => join(e.parentPath, e.name));

async function uploadAs(file: File, raw: unknown = twoLineInvoice()): Promise<Doc> {
  const res = await s.uploadFile(file, output(raw));
  expect(res.status).toBe(201);
  return (await res.json()) as unknown as Doc;
}

/** Brings a holder of `file` to the given state through the real routes. */
async function holderIn(state: string, file: File, period: string): Promise<string> {
  if (state === "PARSE_FAILED") {
    const res = await s.uploadFile(file, { kind: "fail", reason: "TIMEOUT" });
    return ((await res.json()) as Doc).id;
  }
  await s.setEnvelope(1_000_000, period);
  const doc = await uploadAs(file, netInvoice(10_000, `${period}-15`));
  if (state === "EXTRACTED") return doc.id;
  if (state === "DISCARDED") {
    expect((await s.discard(doc.id)).status).toBe(200);
    return doc.id;
  }
  if (state === "EXPIRED") s.setNow(T);
  const token = await s.submitOk(doc.id);
  s.setNow(null);
  if (state === "EXPIRED") expect((await s.approval().$get({ param: { token } })).status).toBe(410);
  if (state === "POSTED" || state === "REVERSED")
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
  if (state === "REJECTED")
    expect((await s.approval().reject.$post({ param: { token } })).status).toBe(200);
  if (state === "REVERSED") expect((await s.reverse(doc.id, "drill")).status).toBe(200);
  return doc.id;
}

describe("AC9.1 a real PDF, PNG or JPEG is sniffed, stored by content and extracted", () => {
  it.each([
    ["PDF", demoPdf, "application/pdf"],
    ["PNG", demoPng, "image/png"],
    ["JPEG", demoJpeg, "image/jpeg"],
  ] as const)("%s", async (_, make, mime) => {
    const bytes = make(`ac91-${mime}-${process.pid}`);
    // The client's type and extension are ignored; only the magic bytes decide.
    const doc = await uploadAs(asFile(bytes, "scan.pdf", "text/plain"));
    expect(doc.status).toBe("EXTRACTED");
    expect(doc.file).toMatchObject({ mime, sizeBytes: bytes.length });
    const sha = doc.file?.sha256 as string;
    expect(sha).toMatch(/^[0-9a-f]{64}$/);
    expect(s.extractRequests().at(-1)?.mimeType).toBe(mime);
    const path = join(h.blobRoot, sha.slice(0, 2), sha);
    expect(statSync(path).mode & 0o777).toBe(0o444);
    expect(new Uint8Array(readFileSync(path))).toEqual(bytes);
  });
});

describe("AC9.2 wrong signature or size is refused before any AI, row or file", () => {
  it.each([
    ["fake extension", asFile(new TextEncoder().encode("<html>not a pdf</html>"), "x.pdf"), 415],
    ["empty file", asFile(new Uint8Array(0), "empty.pdf"), 415],
    ["PDF over 10 MiB", asFile(sized(demoPdf("big"), 10 * MiB + 1), "big.pdf"), 413],
    ["PNG over 5 MiB", asFile(sized(demoPng("big"), 5 * MiB + 1), "big.png", "image/png"), 413],
    ["body over the limit", asFile(sized(demoPdf("huge"), 11 * MiB), "huge.pdf"), 413],
  ] as const)("%s", async (_, file, status) => {
    const calls = s.extractCalls();
    const rows = await docCount();
    const blobs = blobFiles().length;
    const res = await s.uploadFile(file);
    expect(res.status).toBe(status);
    expect((await res.json()) as unknown).toEqual({
      error: status === 413 ? "FILE_TOO_LARGE" : "UNSUPPORTED_FILE_TYPE",
    });
    expect(s.extractCalls()).toBe(calls);
    expect(await docCount()).toBe(rows);
    expect(blobFiles()).toHaveLength(blobs);
  });
});

describe("AC9.3 a file held by a live document is blocked before any AI", () => {
  it.each([
    ["EXTRACTED", "2029-01"],
    ["RESERVED", "2029-02"],
    ["EXPIRED", "2029-03"],
    ["POSTED", "2029-04"],
  ])("holder %s → 409 DUPLICATE_FILE, nothing written", async (state, period) => {
    const file = freshPdf(`live-${state}`);
    const holder = await holderIn(state, file, period);
    expect((await s.detail(holder)).status).toBe(state);
    const calls = s.extractCalls();
    const rows = await docCount();
    const res = await s.uploadFile(file);
    expect(res.status).toBe(409);
    expect(await body(res as unknown as Response)).toEqual({
      error: "DUPLICATE_FILE",
      documentId: holder,
    });
    expect(s.extractCalls()).toBe(calls);
    expect(await docCount()).toBe(rows);
  });
});

describe("AC9.4 a file held only by closed or unparsed documents is accepted again", () => {
  it.each([
    ["DISCARDED", "2029-05"],
    ["REJECTED", "2029-06"],
    ["REVERSED", "2029-07"],
    ["PARSE_FAILED", "2029-08"],
  ])("holder %s → parsed normally, same stored file", async (state, period) => {
    const file = freshPdf(`closed-${state}`);
    await holderIn(state, file, period);
    const calls = s.extractCalls();
    const again = await uploadAs(file, twoLineInvoice());
    expect(again.status).toBe("EXTRACTED");
    expect(s.extractCalls()).toBe(calls + 1);
    const sha = again.file?.sha256 as string;
    expect(blobFiles().filter((p) => p.endsWith(sha))).toHaveLength(1);
  });
});

describe("live-file uniqueness on correction and under concurrency", () => {
  it("a quarantined holder does not block; correcting it next to a live twin → DUPLICATE_CONFLICT", async () => {
    const file = freshPdf("quarantined-holder");
    const broken = await uploadAs(file, twoLineInvoice(5_002));
    expect(broken).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "ARITHMETIC_MISMATCH",
    });
    const twin = await uploadAs(file, twoLineInvoice());
    expect(twin.status).toBe("EXTRACTED");

    const fields = broken.fields;
    if (!fields) throw new Error("quarantined document lost its fields");
    const fixed = {
      ...fields,
      lines: fields.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: 5_000 } : l)),
    };
    const res = await s.correct(broken.id, fixed);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "DUPLICATE_CONFLICT",
    });
  });

  it("two identical uploads at once: exactly one 201 and one 409, never a 500", async () => {
    const file = freshPdf("race");
    s.setExtractDelay(150);
    const raw = invoice([line()], { netMinor: 100_000, vatMinor: 20_000, grossMinor: 120_000 });
    const [a, b] = await Promise.all([s.uploadFile(file, output(raw)), s.uploadFile(file)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(((await loser.json()) as { error: string }).error).toBe("DUPLICATE_FILE");
    const rows = await h.conn.db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM documents WHERE file_name = ${file.name}`,
    );
    expect(rows[0]?.n).toBe(1);
  });
});

describe("0010 schema guarantees", () => {
  const pgCode = async (q: Promise<unknown>) => {
    try {
      await q;
    } catch (err) {
      for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
        const code = (e as { code?: unknown }).code;
        if (typeof code === "string") return code;
      }
    }
    return undefined;
  };
  const insert = (
    sha: string | null,
    mime: string | null,
    size: number | null,
    key: string | null,
  ) =>
    h.conn.db.execute(sql`INSERT INTO documents (status, quarantine_reason, department_id,
        uploaded_by, file_name, source, file_sha256, file_mime, file_size_bytes, file_storage_key)
      VALUES ('QUARANTINED', 'PARSE_FAILED', ${h.departmentId}, ${h.operatorId}, 'raw.pdf', 'LLM',
        ${sha}, ${mime}, ${size}, ${key})`);
  const sha = "a".repeat(64);

  it("file columns are all set or all NULL, with a key derived from the hash", async () => {
    expect(await pgCode(insert(sha, null, null, null))).toBe("23514");
    expect(await pgCode(insert(sha, "application/pdf", 10, "zz/../etc"))).toBe("23514");
    expect(await pgCode(insert(sha, "text/html", 10, `aa/${sha}`))).toBe("23514");
    expect(await pgCode(insert("ABC", "application/pdf", 10, "AB/ABC"))).toBe("23514");
    expect(await pgCode(insert(sha, "application/pdf", 0, `aa/${sha}`))).toBe("23514");
    expect(await pgCode(insert(sha, "application/pdf", 10, `aa/${sha}`))).toBeUndefined();
    expect(await pgCode(insert(null, null, null, null))).toBeUndefined();
  });

  it("the file hash is unique only among live documents", async () => {
    const [idx] = await h.conn.db.execute<{ indexdef: string }>(
      sql`SELECT indexdef FROM pg_indexes WHERE indexname = 'documents_file_sha256_live_idx'`,
    );
    expect(idx?.indexdef).toMatch(/UNIQUE INDEX .* \(file_sha256\) WHERE/);
    for (const st of ["EXTRACTED", "RESERVED", "EXPIRED", "POSTED"]) {
      expect(idx?.indexdef).toContain(`'${st}'`);
    }
  });

  it("a document from before file storage reads file: null", async () => {
    const res = await h.conn.db.execute<{ id: string }>(sql`INSERT INTO documents (status,
        quarantine_reason, department_id, uploaded_by, file_name, source)
      VALUES ('QUARANTINED', 'PARSE_FAILED', ${h.departmentId}, ${h.operatorId}, 'legacy.pdf', 'LLM')
      RETURNING id`);
    const legacy = (await s.detail(res[0]?.id as string)) as Doc;
    expect(legacy.file).toBeNull();
  });
});
