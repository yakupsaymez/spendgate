import { and, eq, inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  type DocumentFields,
  type Extraction,
  normalizeInvoiceNo,
} from "../src/contracts/documents";
import { documents } from "../src/db/schema";
import { twoLineInvoice } from "./fixtures";
import { type DocBody, output, setupDocumentsSuite } from "./harness";

const { h, upload, uploadOk, correct, discard } = setupDocumentsSuite();

let vknSeq = 0;
/** A fresh 10-digit VKN per test keeps every duplicate key test-local. */
function freshVkn(): string {
  vknSeq += 1;
  return `77${String(process.pid % 10_000).padStart(4, "0")}${String(vknSeq).padStart(4, "0")}`;
}

const keyed = (supplierTaxId: string, invoiceNo: string, base: Extraction = twoLineInvoice()) =>
  output({ ...base, supplierTaxId, invoiceNo });

const fieldsOf = (doc: DocBody) => doc.fields as DocumentFields;
const corrections = (doc: DocBody) => doc.audit.filter((a) => a.event === "FIELD_CORRECTED");

async function liveHolders(supplierTaxId: string) {
  return h.conn.db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.supplierTaxId, supplierTaxId),
        inArray(documents.status, ["EXTRACTED", "RESERVED", "EXPIRED", "POSTED"]),
      ),
    );
}

/** Resolves once some backend of this database is blocked waiting on a lock. */
async function waitForLockWait(): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const rows = await h.conn.db.execute(
      sql`SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (rows.length > 0) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("no backend ever waited on the duplicate key lock");
}

/**
 * Holds `supplierTaxId + invoiceNo` in an uncommitted live row while `racer` runs, so the racer's
 * pre-check misses it and its write blocks on the unique index; the commit then forces 23505.
 */
async function raceAgainstUncommittedHolder<T>(
  supplierTaxId: string,
  invoiceNo: string,
  racer: () => Promise<T>,
): Promise<T> {
  let pending: Promise<T> | undefined;
  await h.conn.db.transaction(async (tx) => {
    await tx.insert(documents).values({
      status: "EXTRACTED",
      departmentId: h.departmentId,
      uploadedBy: h.operatorId,
      fileName: "holder.pdf",
      source: "LLM",
      supplierTaxId,
      invoiceNo,
      invoiceNoNormalized: normalizeInvoiceNo(invoiceNo),
      invoiceDate: "2026-11-15",
      currency: "TRY",
      netMinor: 350_001,
      vatMinor: 65_000,
      grossMinor: 415_001,
      documentDiscountMinor: 0,
      withheldVatMinor: 0,
      payableMinor: 415_001,
    });
    pending = racer();
    await waitForLockWait();
  });
  return pending as Promise<T>;
}

describe("Slice 2 — duplicate gate", () => {
  it("AC2.1 same VKN with a differently formatted invoice number is DUPLICATE_CONFLICT", async () => {
    const vkn = freshVkn();
    const first = await uploadOk(keyed(vkn, "ABC2026000000001"));
    expect(first.status).toBe("EXTRACTED");

    const second = await uploadOk(keyed(vkn, "abc-2026 000000001"));
    expect(second).toMatchObject({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    expect(second.audit.map((a) => a.event)).toEqual(["QUARANTINED"]);
    expect(await liveHolders(vkn)).toEqual([{ id: first.id }]);
  });

  it("same invoice number from a different supplier is not a duplicate", async () => {
    await uploadOk(keyed(freshVkn(), "SAME-1"));
    expect((await uploadOk(keyed(freshVkn(), "SAME-1"))).status).toBe("EXTRACTED");
  });

  it("ARITHMETIC_MISMATCH wins over DUPLICATE_CONFLICT", async () => {
    const vkn = freshVkn();
    await uploadOk(keyed(vkn, "PRIO-1"));
    const broken = await uploadOk(keyed(vkn, "PRIO-1", twoLineInvoice(5_002)));
    expect(broken.quarantineReason).toBe("ARITHMETIC_MISMATCH");
  });

  it("AC2.2 correcting a misread invoice number is audited and revalidates to EXTRACTED", async () => {
    const vkn = freshVkn();
    await uploadOk(keyed(vkn, "INV-100"));
    const conflict = await uploadOk(keyed(vkn, "INV 100"));
    expect(conflict.quarantineReason).toBe("DUPLICATE_CONFLICT");

    const res = await correct(conflict.id, { ...fieldsOf(conflict), invoiceNo: "INV-108" });
    expect(res.status).toBe(200);
    const after = (await res.json()) as unknown as DocBody;
    expect(after).toMatchObject({ status: "EXTRACTED", manuallyCorrected: true });
    expect(corrections(after)).toMatchObject([
      {
        actorId: h.operatorId,
        before: { field: "invoiceNo", value: "INV 100" },
        after: { field: "invoiceNo", value: "INV-108" },
      },
    ]);
    expect(after.audit.map((a) => a.event)).toEqual([
      "QUARANTINED",
      "FIELD_CORRECTED",
      "EXTRACTED",
    ]);
  });

  it("correcting to a key another live document holds stays DUPLICATE_CONFLICT with audit", async () => {
    const vkn = freshVkn();
    await uploadOk(keyed(vkn, "TAKEN-1"));
    await uploadOk(keyed(vkn, "TAKEN-2"));
    const conflict = await uploadOk(keyed(vkn, "taken-1"));
    const res = await correct(conflict.id, { ...fieldsOf(conflict), invoiceNo: "TAKEN-2" });
    const after = (await res.json()) as unknown as DocBody;
    expect(after).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "DUPLICATE_CONFLICT",
      manuallyCorrected: false,
    });
    expect(after.fields?.invoiceNo).toBe("TAKEN-2");
    expect(corrections(after)).toHaveLength(1);
  });

  it("AC2.3 discarding a real duplicate makes it DISCARDED and it holds no key", async () => {
    const vkn = freshVkn();
    const original = await uploadOk(keyed(vkn, "REAL-DUP-1"));
    const dup = await uploadOk(keyed(vkn, "REAL-DUP-1"));
    const res = await discard(dup.id);
    expect(res.status).toBe(200);
    expect(((await res.json()) as unknown as DocBody).status).toBe("DISCARDED");
    expect(await liveHolders(vkn)).toEqual([{ id: original.id }]);
  });

  it("AC2.4 a key held only by a DISCARDED document is free again", async () => {
    const vkn = freshVkn();
    const first = await uploadOk(keyed(vkn, "FREE-1"));
    expect((await discard(first.id)).status).toBe(200);
    expect((await uploadOk(keyed(vkn, "free 1"))).status).toBe("EXTRACTED");
  });

  it("Q2 revalidating an untouched conflict after the holder is discarded keeps manuallyCorrected false", async () => {
    const vkn = freshVkn();
    const holder = await uploadOk(keyed(vkn, "Q2-1"));
    const conflict = await uploadOk(keyed(vkn, "Q2-1"));
    await discard(holder.id);

    const res = await correct(conflict.id, fieldsOf(conflict));
    expect(res.status).toBe(200);
    const after = (await res.json()) as unknown as DocBody;
    expect(after).toMatchObject({ status: "EXTRACTED", manuallyCorrected: false });
    expect(corrections(after)).toEqual([]);
  });

  it("AC2.5 parallel uploads of one key: exactly one EXTRACTED, the rest DUPLICATE_CONFLICT", async () => {
    const vkn = freshVkn();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => uploadOk(keyed(vkn, "RACE-1"))),
    );
    const statuses = results.map((d) => d.quarantineReason ?? d.status).sort();
    expect(statuses).toEqual([
      "DUPLICATE_CONFLICT",
      "DUPLICATE_CONFLICT",
      "DUPLICATE_CONFLICT",
      "DUPLICATE_CONFLICT",
      "EXTRACTED",
    ]);
    expect(await liveHolders(vkn)).toHaveLength(1);
  });

  it("AC2.5 upload losing the unique-index race (23505) lands in DUPLICATE_CONFLICT", async () => {
    const vkn = freshVkn();
    const res = await raceAgainstUncommittedHolder(vkn, "RACE2", () =>
      upload(keyed(vkn, "race-2")),
    );
    expect(res.status).toBe(201);
    const doc = (await res.json()) as unknown as DocBody;
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    expect(doc.audit.map((a) => a.event)).toEqual(["QUARANTINED"]);
  });

  it("/correct losing the unique-index race keeps the operator's fields and audit", async () => {
    const vkn = freshVkn();
    await uploadOk(keyed(vkn, "RACE3-OLD"));
    const conflict = await uploadOk(keyed(vkn, "RACE3-OLD"));
    const res = await raceAgainstUncommittedHolder(vkn, "RACE3-NEW", () =>
      correct(conflict.id, { ...fieldsOf(conflict), invoiceNo: "race3-new" }),
    );
    expect(res.status).toBe(200);
    const after = (await res.json()) as unknown as DocBody;
    expect(after).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "DUPLICATE_CONFLICT",
      manuallyCorrected: false,
    });
    expect(after.fields?.invoiceNo).toBe("race3-new");
    expect(corrections(after)).toMatchObject([
      { before: { value: "RACE3-OLD" }, after: { field: "invoiceNo", value: "race3-new" } },
    ]);
    expect(after.audit.map((a) => a.event)).toEqual([
      "QUARANTINED",
      "FIELD_CORRECTED",
      "QUARANTINED",
    ]);
  });

  it("an invoice number that normalizes to empty is PARSE_FAILED on upload and 400 on correct", async () => {
    const vkn = freshVkn();
    const doc = await uploadOk(keyed(vkn, " - - "));
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" });

    const conflict = await uploadOk(keyed(vkn, "EMPTY-1", twoLineInvoice(5_002)));
    expect((await correct(conflict.id, { ...fieldsOf(conflict), invoiceNo: "--" })).status).toBe(
      400,
    );
  });

  it("DB enforces the key: unique among live documents, non-empty and a 10/11-digit tax id", async () => {
    const vkn = freshVkn();
    const live = await uploadOk(keyed(vkn, "DB-1"));
    const conflict = await uploadOk(keyed(vkn, "DB-1"));
    const setOn = (id: string, set: ReturnType<typeof sql>) =>
      h.conn.db.execute(sql`UPDATE documents SET ${set} WHERE id = ${id}`);

    await expect(
      setOn(conflict.id, sql`status = 'EXTRACTED', quarantine_reason = NULL`),
    ).rejects.toThrow();
    await expect(setOn(live.id, sql`invoice_no_normalized = ''`)).rejects.toThrow();
    await expect(setOn(live.id, sql`invoice_no_normalized = NULL`)).rejects.toThrow();
    await expect(setOn(live.id, sql`supplier_tax_id = '12345'`)).rejects.toThrow();
  });
});
