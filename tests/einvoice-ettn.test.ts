// AC16.1 (ADR-0008 §3, ADR-0010 §5, K16.1): the ETTN (cbc:UUID) is a second duplicate key of an
// e-Fatura, held only by live documents. Slice 16 R1: E1 (expand/contract), E2, E3, E9.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditEvents, documents } from "../src/db/schema";
import { normalizeEttn } from "../src/domain/ettn";
import { freshEttn, TEMEL_ETTN, withKeys } from "./fixtures/einvoice/keys";
import { EINVOICE_FIXTURES, VARIANTS, variantXml } from "./fixtures/einvoice/synthetic";
import { setupDocumentsSuite } from "./harness";

describe("normalizeEttn (pure, K16.1 / Common:225-227)", () => {
  it.each([
    [TEMEL_ETTN, TEMEL_ETTN.toLowerCase()],
    [TEMEL_ETTN.toLowerCase(), TEMEL_ETTN.toLowerCase()],
    [` \n\t${TEMEL_ETTN} `, TEMEL_ETTN.toLowerCase()],
  ])("%j → canonical lower case %s", (text, canonical) => {
    expect(normalizeEttn(text)).toBe(canonical);
  });
  it.each([
    "",
    "   ",
    TEMEL_ETTN.replaceAll("-", ""),
    `${TEMEL_ETTN}0`,
    TEMEL_ETTN.replace("3B1F", "3G1F"),
    `{${TEMEL_ETTN}}`,
  ])("%j is not an ETTN", (text) => {
    expect(normalizeEttn(text)).toBeNull();
  });
});

const s = setupDocumentsSuite();
const { h } = s;

const temel = readFileSync(join(EINVOICE_FIXTURES, "temel-satis.xml"), "utf8");
const variant = (name: string) =>
  variantXml(VARIANTS.find((v) => v.name === name) as (typeof VARIANTS)[number]);

let seq = 0;
/** A unique invoice number per upload: the D1 key never collides unless a test says so. */
const freshNo = () => {
  seq += 1;
  return `SGF16${String(process.pid % 10_000).padStart(4, "0")}${String(seq).padStart(5, "0")}`;
};
const keyed = (ettn: string, xml = temel) => withKeys(xml, { invoiceNo: freshNo(), ettn });

async function uploadXml(xml: string) {
  seq += 1;
  const res = await s.uploadFile(new File([xml], `ettn-${seq}.xml`));
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return row(id);
}
async function row(id: string) {
  const [doc] = await h.conn.db.select().from(documents).where(eq(documents.id, id));
  if (!doc) throw new Error("no row");
  const audit = await h.conn.db.select().from(auditEvents).where(eq(auditEvents.documentId, id));
  return { ...doc, audit };
}
const setStatus = (id: string, status: typeof documents.$inferSelect.status) =>
  h.conn.db
    .update(documents)
    .set({ status, quarantineReason: status === "QUARANTINED" ? "DUPLICATE_CONFLICT" : null })
    .where(eq(documents.id, id));
const lastAfter = (doc: { audit: { after: unknown }[] }) =>
  doc.audit.at(-1)?.after as Record<string, unknown>;

/** The PostgreSQL constraint behind a rejected query, wherever it sits in the cause chain. */
function constraintOf(err: unknown): string | undefined {
  for (let e = err; e !== null && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const name = (e as { constraint_name?: unknown }).constraint_name;
    if (typeof name === "string") return name;
  }
  return undefined;
}
async function rejectedBy(query: Promise<unknown>): Promise<string | undefined> {
  try {
    await query;
  } catch (err) {
    return constraintOf(err);
  }
  throw new Error("query was not rejected");
}

describe("AC16.1 a missing, empty or malformed ETTN is PARSE_FAILED (ADR-0010 §5, N2)", () => {
  it.each([
    ["ettn-eksik", "XML_MISSING_FIELD"],
    ["ettn-bos", "XML_MISSING_FIELD"],
    ["ettn-bicim", "XML_ETTN_FORMAT"],
  ])("%s → QUARANTINED (PARSE_FAILED, %s), no ETTN stored", async (name, cause) => {
    const doc = await uploadXml(withKeys(variant(name), { invoiceNo: freshNo() }));
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" });
    expect(doc.ettn).toBeNull();
    expect(lastAfter(doc)).toMatchObject({ cause, field: "UUID" });
  });

  it("spaces around a valid ETTN are trimmed and it is stored in lower case", async () => {
    const doc = await uploadXml(withKeys(variant("ettn-bosluklu"), { invoiceNo: freshNo() }));
    expect(doc.status).toBe("EXTRACTED");
    expect(doc.ettn).toBe(TEMEL_ETTN.toLowerCase());
    await s.discard(doc.id);
  });
});

describe("AC16.1 a live document's ETTN blocks a second upload (E3: VKN + no differ)", () => {
  it.each(["EXTRACTED", "RESERVED", "EXPIRED", "POSTED"] as const)(
    "holder %s → DUPLICATE_CONFLICT with duplicateKey ETTN (E9)",
    async (state) => {
      const ettn = freshEttn();
      const holder = await uploadXml(keyed(ettn));
      expect(holder.status).toBe("EXTRACTED");
      await setStatus(holder.id, state);
      const second = await uploadXml(keyed(ettn));
      expect(second.invoiceNoNormalized).not.toBe(holder.invoiceNoNormalized);
      expect(second).toMatchObject({
        status: "QUARANTINED",
        quarantineReason: "DUPLICATE_CONFLICT",
        ettn: ettn.toLowerCase(),
      });
      expect(lastAfter(second)).toMatchObject({ duplicateKey: "ETTN" });
    },
  );

  it.each(["DISCARDED", "REJECTED", "REVERSED", "QUARANTINED"] as const)(
    "holder %s does not block: the second upload is EXTRACTED",
    async (state) => {
      const ettn = freshEttn();
      const holder = await uploadXml(keyed(ettn));
      await setStatus(holder.id, state);
      const second = await uploadXml(keyed(ettn));
      expect(second.status).toBe("EXTRACTED");
      await s.discard(second.id);
    },
  );

  it("two ETTNs that differ only in letter case are the same key", async () => {
    const ettn = freshEttn().replace("5E5E5E5E", "ABCDEFAB");
    const holder = await uploadXml(keyed(ettn));
    expect(holder.ettn).toBe(ettn.toLowerCase());
    const second = await uploadXml(keyed(ettn.toLowerCase()));
    expect(second.quarantineReason).toBe("DUPLICATE_CONFLICT");
    await s.discard(holder.id);
  });

  it("E9: the same VKN + no with another ETTN is DUPLICATE_CONFLICT with duplicateKey D1", async () => {
    const no = freshNo();
    const holder = await uploadXml(withKeys(temel, { invoiceNo: no, ettn: freshEttn() }));
    const second = await uploadXml(withKeys(temel, { invoiceNo: no, ettn: freshEttn() }));
    expect(second.quarantineReason).toBe("DUPLICATE_CONFLICT");
    expect(lastAfter(second)).toMatchObject({ duplicateKey: "D1" });
    await s.discard(holder.id);
  });
});

describe("E3: a quarantined XML document stores its ETTN (only live ones hold it)", () => {
  it.each([
    ["alici-uyusmaz", "UNSUPPORTED_CONTENT"],
    ["hassasiyet-fiyat", "UNSUPPORTED_CONTENT"], // extraction withheld: persistXmlUnsupported
    ["parite-brut-1", "ARITHMETIC_MISMATCH"],
  ])("%s → %s with the ETTN stored", async (name, reason) => {
    const ettn = freshEttn();
    const doc = await uploadXml(keyed(ettn, variant(name)));
    expect(doc).toMatchObject({ quarantineReason: reason, ettn: ettn.toLowerCase() });
  });
});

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
  throw new Error("no backend ever waited on the ETTN index");
}

describe("AC16.1 concurrent uploads of one ETTN (KEY_AND_FILE_INDEXES, as D1)", () => {
  it("two at once: exactly one EXTRACTED, the other QUARANTINED (DUPLICATE_CONFLICT)", async () => {
    const ettn = freshEttn();
    const [a, b] = await Promise.all([uploadXml(keyed(ettn)), uploadXml(keyed(ettn))]);
    const outcomes = [a, b].map((d) => d.quarantineReason ?? d.status).sort();
    expect(outcomes).toEqual(["DUPLICATE_CONFLICT", "EXTRACTED"]);
  });

  it("an upload losing the ETTN index race (23505) lands in DUPLICATE_CONFLICT, not PARSE_FAILED", async () => {
    const ettn = freshEttn();
    const sha = "e".repeat(63) + String(seq % 10);
    let pending: Promise<Awaited<ReturnType<typeof uploadXml>>> | undefined;
    await h.conn.db.transaction(async (tx) => {
      await tx.insert(documents).values({
        status: "EXTRACTED",
        departmentId: h.departmentId,
        uploadedBy: h.operatorId,
        fileName: "holder.xml",
        source: "EINVOICE_XML",
        einvoiceProfile: "TEMELFATURA",
        einvoiceType: "SATIS",
        ettn: ettn.toLowerCase(),
        supplierTaxId: "1288331521",
        invoiceNo: "RACE-ETTN",
        invoiceNoNormalized: `RACEETTN${process.pid}`,
        invoiceDate: "2026-11-20",
        currency: "TRY",
        netMinor: 1,
        vatMinor: 0,
        grossMinor: 1,
        documentDiscountMinor: 0,
        withheldVatMinor: 0,
        payableMinor: 1,
        fileSha256: sha,
        fileMime: "application/xml",
        fileSizeBytes: 1,
        fileStorageKey: `${sha.slice(0, 2)}/${sha}`,
      });
      pending = uploadXml(keyed(ettn));
      await waitForLockWait();
    });
    const doc = await (pending as Promise<Awaited<ReturnType<typeof uploadXml>>>);
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "DUPLICATE_CONFLICT" });
    expect(doc.audit.map((a) => a.event)).toEqual(["QUARANTINED"]);
    expect(lastAfter(doc)).toMatchObject({ duplicateKey: "ETTN" });
  });
});

describe("E1/E2: the database holds the ETTN and manual-flag rules (0021, 0022)", () => {
  it("documents_ettn_xml_only: an LLM row cannot carry an ETTN", async () => {
    const llm = (await s.uploadOk({ kind: "output", raw: {} })).id; // PARSE_FAILED LLM row
    const query = h.conn.db
      .update(documents)
      .set({ ettn: freshEttn() })
      .where(eq(documents.id, llm));
    expect(await rejectedBy(query)).toBe("documents_ettn_xml_only");
  });

  it("documents_passed_einvoice_ettn_present: a passed XML row cannot drop its ETTN", async () => {
    const doc = await uploadXml(keyed(freshEttn()));
    const query = h.conn.db.update(documents).set({ ettn: null }).where(eq(documents.id, doc.id));
    expect(await rejectedBy(query)).toBe("documents_passed_einvoice_ettn_present");
    await s.discard(doc.id);
  });

  it("documents_xml_not_manually_corrected: a direct UPDATE to true is refused (E2)", async () => {
    const doc = await uploadXml(keyed(freshEttn()));
    const query = h.conn.db
      .update(documents)
      .set({ manuallyCorrected: true })
      .where(eq(documents.id, doc.id));
    expect(await rejectedBy(query)).toBe("documents_xml_not_manually_corrected");
    await s.discard(doc.id);
  });

  it("documents_ettn_live_idx is a partial unique index over the live statuses", async () => {
    const rows = await h.conn.db.execute(
      sql`SELECT indexdef FROM pg_indexes WHERE indexname = 'documents_ettn_live_idx'`,
    );
    const def = String((rows[0] as { indexdef?: string } | undefined)?.indexdef ?? "");
    expect(def).toMatch(
      /UNIQUE INDEX documents_ettn_live_idx ON public\.documents USING btree \(ettn\)/,
    );
    for (const live of ["EXTRACTED", "RESERVED", "EXPIRED", "POSTED"]) expect(def).toContain(live);
    for (const free of ["DISCARDED", "REJECTED", "REVERSED", "QUARANTINED"]) {
      expect(def).not.toContain(free);
    }
  });
});
