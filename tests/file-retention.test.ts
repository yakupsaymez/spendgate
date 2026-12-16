import { existsSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DOCUMENT_STATUSES, QUARANTINE_REASONS } from "../src/contracts/documents";
import { auditEvents, documents } from "../src/db/schema";
import { blobSha, pastGrace, retentionVerdict } from "../src/domain/retention";
import { cleanOrphanFiles, markExpiredFiles } from "../src/server/file-retention";
import { netInvoice, twoLineInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// AC20.4–AC20.6, AC20.8 / ADR-0013 §5–§7.
const s = setupDocumentsSuite();
const { h } = s;
const DAY = 86_400_000;
const later = (days: number) => new Date(Date.now() + days * DAY);

let seq = 0;
/** A distinct invoice number per upload: a re-upload must never collide on the duplicate key. */
let invoiceSeq = 0;
const invoiceScript = () => {
  invoiceSeq += 1;
  return output({ ...netInvoice(10_000, "2030-02-15"), invoiceNo: `RET-${invoiceSeq}` });
};

async function uploadPdf(script = invoiceScript()) {
  seq += 1;
  const name = `ret-${process.pid}-${seq}.pdf`;
  const bytes = demoPdf(name);
  const res = await s.uploadFile(asFile(bytes, name), script);
  expect(res.status).toBe(201);
  const body = (await res.json()) as { id: string; file: { sha256: string } };
  const sha = body.file.sha256;
  return { id: body.id, name, bytes, sha, key: `${sha.slice(0, 2)}/${sha}` };
}

const row = async (id: string) =>
  (await h.conn.db.select().from(documents).where(eq(documents.id, id)))[0];
const blobPath = (key: string) => join(h.blobRoot, key);
const preview = (id: string) =>
  h.app.request(`/documents/${id}/file`, { headers: { cookie: h.operatorCookie } });
const mark = (now: Date, apply: boolean) => markExpiredFiles(h.conn.db, { now, days: 90, apply });
const clean = (apply: boolean, graceHours = 0) =>
  cleanOrphanFiles(h.conn.db, { root: h.blobRoot, now: later(1), graceHours, apply });

describe("retention verdict (domain)", () => {
  const base = { fileStorageKey: "ab/x", filePurgedAt: null, since: new Date(0) };
  it("only DISCARDED and QUARANTINED/PARSE_FAILED with a stored, unmarked file are eligible", () => {
    const now = new Date(91 * DAY);
    for (const status of DOCUMENT_STATUSES) {
      for (const quarantineReason of [null, ...QUARANTINE_REASONS]) {
        const v = retentionVerdict({ ...base, status, quarantineReason }, now, 90);
        const parseFailed = status === "QUARANTINED" && quarantineReason === "PARSE_FAILED";
        const eligible = status === "DISCARDED" || parseFailed;
        expect(v, `${status}/${quarantineReason}`).toBe(eligible ? "DUE" : "NOT_ELIGIBLE");
      }
    }
    const d = { ...base, status: "DISCARDED" as const, quarantineReason: null };
    expect(retentionVerdict({ ...d, fileStorageKey: null }, now, 90)).toBe("NOT_ELIGIBLE");
    expect(retentionVerdict({ ...d, filePurgedAt: now }, now, 90)).toBe("NOT_ELIGIBLE");
    expect(retentionVerdict({ ...d, since: null }, now, 90)).toBe("NO_EVENT");
    expect(retentionVerdict(d, new Date(90 * DAY - 1), 90)).toBe("NOT_YET");
    expect(retentionVerdict(d, new Date(90 * DAY), 90)).toBe("DUE");
  });
  it("recognizes only ab/<sha256> and applies the grace period", () => {
    const sha = `ab${"0".repeat(62)}`;
    expect(blobSha("ab", sha)).toBe(sha);
    expect(blobSha("cd", sha)).toBeNull();
    expect(blobSha("ab", `${sha}.tmp`)).toBeNull();
    expect(pastGrace(new Date(0), new Date(3_600_000), 1)).toBe(true);
    expect(pastGrace(new Date(1), new Date(3_600_000), 1)).toBe(false);
  });
});

describe("retention:mark (AC20.4)", () => {
  it("marks expired DISCARDED and PARSE_FAILED rows only with --apply; the file stays", async () => {
    const discarded = await uploadPdf();
    expect((await s.discard(discarded.id)).status).toBe(200);
    const failed = await uploadPdf({ kind: "fail", reason: "REFUSAL" });
    expect((await row(failed.id))?.quarantineReason).toBe("PARSE_FAILED");
    const kept = await uploadPdf(); // EXTRACTED
    const mismatch = await uploadPdf(output(twoLineInvoice(5_002))); // ARITHMETIC_MISMATCH
    expect((await row(mismatch.id))?.quarantineReason).toBe("ARITHMETIC_MISMATCH");

    expect((await mark(later(89), false)).due).toEqual([]);
    const dry = await mark(later(91), false);
    expect(dry.due).toEqual(expect.arrayContaining([discarded.id, failed.id]));
    expect(dry.due).not.toContain(kept.id);
    expect(dry.due).not.toContain(mismatch.id);
    expect(dry.marked).toBe(0);
    expect((await row(discarded.id))?.filePurgedAt).toBeNull();

    const at = later(91);
    const applied = await mark(at, true);
    expect(applied.marked).toBe(applied.due.length);
    for (const doc of [discarded, failed]) {
      expect((await row(doc.id))?.filePurgedAt).toEqual(at);
      expect(existsSync(blobPath(doc.key))).toBe(true);
      const events = await h.conn.db
        .select()
        .from(auditEvents)
        .where(and(eq(auditEvents.documentId, doc.id), eq(auditEvents.event, "FILE_PURGE_MARKED")));
      expect(events).toHaveLength(1);
      expect(events[0]?.actorId).toBeNull();
    }
    expect((await mark(later(91), true)).marked).toBe(0);
  });

  it("never marks a DISCARDED row without its starting audit event (fail-safe)", async () => {
    const doc = await uploadPdf();
    const source = await row(doc.id);
    if (!source) throw new Error("missing row");
    await s.discard(doc.id);
    // A copy of the discarded row written straight to the table: no DISCARDED event exists.
    const { id: _, createdAt: __, ...rest } = source;
    const [orphan] = await h.conn.db
      .insert(documents)
      .values({ ...rest, status: "DISCARDED", invoiceNoNormalized: null, ettn: null })
      .returning({ id: documents.id });
    if (!orphan) throw new Error("insert failed");
    const report = await mark(later(365), true);
    expect(report.noEvent).toContain(orphan.id);
    expect(report.due).not.toContain(orphan.id);
    expect((await row(orphan.id))?.filePurgedAt).toBeNull();
  });

  it("the database refuses a mark on any other status", async () => {
    const live = await uploadPdf();
    const update = h.conn.db.execute(
      sql`UPDATE documents SET file_purged_at = now() WHERE id = ${live.id}`,
    );
    await expect(update).rejects.toMatchObject({ cause: { code: "23514" } });
  });
});

describe("preview of a marked file (AC20.8) and retention:clean (AC20.5, AC20.6)", () => {
  it("answers 410 FILE_PURGED, then clean deletes the orphan; the same file uploads again", async () => {
    const doc = await uploadPdf();
    await s.discard(doc.id);
    await mark(later(91), true);
    const gone = await preview(doc.id);
    expect(gone.status).toBe(410);
    expect(await gone.json()).toEqual({ error: "FILE_PURGED" });
    expect((await s.detail(doc.id)) as unknown).toMatchObject({ file: { purged: true } });

    const dry = await clean(false);
    expect(dry.orphans).toContain(doc.key);
    expect(dry.deleted).toBe(0);
    expect(existsSync(blobPath(doc.key))).toBe(true);
    const young = await clean(true, 24 * 365);
    expect(young.deleted).toBe(0);

    const applied = await clean(true);
    expect(applied.orphans).toContain(doc.key);
    expect(applied.deleted).toBe(applied.orphans.length);
    expect(existsSync(blobPath(doc.key))).toBe(false);
    expect((await clean(true)).deleted).toBe(0);

    const again = await s.uploadFile(asFile(doc.bytes, doc.name), invoiceScript());
    expect(again.status).toBe(201);
    const { id } = (await again.json()) as { id: string };
    expect((await preview(id)).status).toBe(200);
  });

  it("keeps a file a POSTED document shares with a marked one", async () => {
    await s.setEnvelope(1_000_000, "2030-02");
    const first = await uploadPdf();
    await s.discard(first.id);
    const res = await s.uploadFile(asFile(first.bytes, first.name), invoiceScript());
    const { id: posted } = (await res.json()) as { id: string };
    await mark(later(91), true);
    expect((await row(first.id))?.filePurgedAt).not.toBeNull();
    const token = await s.submitOk(posted);
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    expect((await row(posted))?.status).toBe("POSTED");

    const report = await clean(true);
    expect(report.orphans).not.toContain(first.key);
    expect(existsSync(blobPath(first.key))).toBe(true);
    expect((await preview(posted)).status).toBe(200);
  });

  it("skips and counts .tmp/ and anything not shaped ab/<sha256>", async () => {
    mkdirSync(join(h.blobRoot, ".tmp"), { recursive: true });
    writeFileSync(join(h.blobRoot, ".tmp", "partial"), "x");
    mkdirSync(join(h.blobRoot, "zz"), { recursive: true });
    writeFileSync(join(h.blobRoot, "zz", "notes.txt"), "x");
    const stray = join(h.blobRoot, "ab", `cd${"0".repeat(62)}`);
    mkdirSync(join(h.blobRoot, "ab"), { recursive: true });
    writeFileSync(stray, "x");
    utimesSync(stray, new Date(0), new Date(0));
    const report = await clean(true);
    const expected = [".tmp", "zz", `ab/cd${"0".repeat(62)}`];
    expect(report.skipped).toEqual(expect.arrayContaining(expected));
    expect(existsSync(join(h.blobRoot, ".tmp", "partial"))).toBe(true);
    expect(existsSync(join(h.blobRoot, "zz", "notes.txt"))).toBe(true);
    expect(existsSync(stray)).toBe(true);
  });
});
