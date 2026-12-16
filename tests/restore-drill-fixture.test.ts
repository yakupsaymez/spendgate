import { createHash } from "node:crypto";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { cleanOrphanFiles, markExpiredFiles } from "../src/server/file-retention";
import { expireDueReservations } from "../src/server/sla-store";
import { netInvoice, threeLineInvoice, twoLineInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// Day 18 restore drill: populates a dedicated source database with every representative state so
// scripts/restore-drill.sh can back it up and prove the restore. Skipped in `npm run check`; the
// data is intentionally left in place (the harness truncates only in beforeAll). Slice 12: the
// suite's file store is copied to SPENDGATE_DRILL_STORAGE so the backup archives real PDFs.
const enabled = process.env.SPENDGATE_DRILL_FIXTURE === "1";
const drillStorage = process.env.SPENDGATE_DRILL_STORAGE;

describe.skipIf(!enabled)("restore drill source fixture", () => {
  const s = setupDocumentsSuite("fake");
  const { h } = s;

  // T is pinned in the past so the expiry sweep only reaches the reservation meant to expire.
  const T = new Date("2020-01-01T09:00:00Z");
  const hoursAfterT = (hours: number) => new Date(T.getTime() + hours * 3_600_000);

  const reserve = async (netMinor: number, period: string, pinned: Date | null, pdf?: string) => {
    await s.setEnvelope(1_000_000, period);
    const script = output(netInvoice(netMinor, `${period}-15`));
    const doc = pdf
      ? ((await (await s.uploadFile(asFile(demoPdf(pdf), `${pdf}.pdf`), script)).json()) as {
          id: string;
        })
      : await s.uploadOk(script);
    s.setNow(pinned);
    const token = await s.submitOk(doc.id);
    s.setNow(null);
    return { id: doc.id, token };
  };

  // Single block on purpose: every state must coexist in the database when the drill dumps it.
  it("creates POSTED, REVERSED, EXPIRED, RESERVED, a purged DISCARDED and both QUARANTINED kinds", async () => {
    // POSTED with a real stored PDF: the restore must bring back its preview byte for byte.
    const posted = await reserve(250_000, "2029-01", null, "restore drill posted invoice");
    expect((await s.approval().approve.$post({ param: { token: posted.token } })).status).toBe(200);

    const reversed = await reserve(120_000, "2029-02", null);
    expect((await s.approval().approve.$post({ param: { token: reversed.token } })).status).toBe(
      200,
    );
    expect((await s.reverse(reversed.id, "Restore drill reversal")).status).toBe(200);

    const expired = await reserve(80_000, "2029-03", T);
    expect(await expireDueReservations(h.conn.db, hoursAfterT(72))).toEqual([expired.id]);

    const open = await reserve(40_000, "2029-04", null);

    const mismatch = await s.uploadOk(output(threeLineInvoice(5)));
    const usd = await s.uploadOk(output({ ...twoLineInvoice(), currency: "USD" }));
    expect(mismatch).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "ARITHMETIC_MISMATCH",
    });
    expect(usd).toMatchObject({ status: "QUARANTINED", quarantineReason: "UNSUPPORTED_CONTENT" });

    expect((await s.detail(posted.id)).status).toBe("POSTED");
    expect((await s.detail(reversed.id)).status).toBe("REVERSED");
    expect((await s.detail(expired.id)).status).toBe("EXPIRED");
    expect((await s.detail(open.id)).status).toBe("RESERVED");

    // Slice 20 (AC20.7): a DISCARDED row whose file was marked and then deleted; the backup and
    // the restore must treat that missing file as expected, not as MISSING_BLOB.
    const purgedRes = await s.uploadFile(
      asFile(demoPdf("restore drill purged invoice"), "restore drill purged invoice.pdf"),
      output({ ...netInvoice(30_000, "2029-05-15"), invoiceNo: "DRILL-PURGED" }),
    );
    const purged = (await purgedRes.json()) as { id: string; file: { sha256: string } };
    expect((await s.discard(purged.id)).status).toBe(200);
    const future = new Date(Date.now() + 365 * 86_400_000);
    const marked = await markExpiredFiles(h.conn.db, { now: future, days: 90, apply: true });
    expect(marked.due).toEqual([purged.id]);
    const purgedKey = `${purged.file.sha256.slice(0, 2)}/${purged.file.sha256}`;
    const cleaned = await cleanOrphanFiles(h.conn.db, {
      root: h.blobRoot,
      now: future,
      graceHours: 0,
      apply: true,
    });
    expect(cleaned.orphans).toEqual([purgedKey]);
    expect(existsSync(join(h.blobRoot, purgedKey))).toBe(false);

    // Slice 19: an administration action, so the drill sees admin_events rows and its trigger.
    const dept = await h.client.admin.departments.$post(
      { json: { name: "Restore drill", approverEmail: "drill-approver@test.local" } },
      { headers: { cookie: h.financeCookie } },
    );
    expect(dept.status).toBe(201);

    const [counts] = (await h.conn.db.execute(sql`
      SELECT
        (SELECT count(*) FROM reservations)::int AS reservations,
        (SELECT count(*) FROM ledger_entries)::int AS ledger,
        (SELECT count(*) FROM audit_events)::int AS audit,
        (SELECT count(*) FROM admin_events)::int AS admin
    `)) as unknown as { reservations: number; ledger: number; audit: number; admin: number }[];
    expect(counts).toMatchObject({ reservations: 4, ledger: 3, admin: 1 });
    expect(counts?.audit).toBeGreaterThan(0);

    // Every upload with a PDF signature is stored since Slice 9 (src/server/documents.ts), the
    // harness's `%PDF-replay` uploads included. What the backup needs: at least one stored file,
    // and each referenced file present in the store with the bytes its file_sha256 records.
    const stored = (await h.conn.db.execute(sql`
      SELECT file_storage_key AS key, file_sha256 AS sha256
      FROM documents WHERE file_storage_key IS NOT NULL AND file_purged_at IS NULL
    `)) as unknown as { key: string; sha256: string }[];
    expect(stored.length).toBeGreaterThanOrEqual(1);
    for (const { key, sha256 } of stored) {
      const path = join(h.blobRoot, key);
      expect(existsSync(path), key).toBe(true);
      expect(createHash("sha256").update(readFileSync(path)).digest("hex"), key).toBe(sha256);
    }
    if (drillStorage) cpSync(h.blobRoot, drillStorage, { recursive: true });
  });
});
