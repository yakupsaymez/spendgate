// AC16.6 (ADR-0008 §3: one gate, two sources) and AC16.2 (D1 across sources). Each Slice 1–2 and
// Slice 10 gate scenario runs twice: as an e-Fatura upload and as the LLM path (fake adapter) fed
// the extraction the XML maps to. "Same result" = status + quarantine reason (Slice 16, item 20).
// Out of scope (written in docs/discovery/slice-16.md): AC1.6 (LLM-only failures), every
// correction flow (AC1.8, AC1.9, AC2.2, AC10.1 :56, AC10.2 :39 second half; closed for XML by
// AC15.11), AC1.10 and AC1.11 (state and role rules, not gates).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Extraction } from "../src/contracts/documents";
import { auditEvents } from "../src/db/schema";
import { extractEinvoice } from "../src/server/einvoice/extract";
import { freshEttn, TEMEL_ETTN, withKeys } from "./fixtures/einvoice/keys";
import { EINVOICE_FIXTURES, VARIANTS, variantXml } from "./fixtures/einvoice/synthetic";
import { type DocBody, output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const COMPANY_TAX_ID = "1234567890";

/** The invoice number and ETTN each base fixture carries (withKeys replaces them once). */
const BASES: Record<string, { no: string; ettn: string }> = {
  "temel-satis.xml": { no: "SGF2026000000101", ettn: TEMEL_ETTN },
  "tevkifat.xml": { no: "SGF2026000000103", ettn: "A4E7C9D2-1B3F-4A6E-8C5D-0F2B7E9A3C18" },
  "belge-iskonto.xml": { no: "SGF2026000000105", ettn: "E9B3A7C1-2D5F-4E8A-9B6C-3F0D1A7E5C24" },
};
type Source = "EINVOICE_XML" | "LLM";
type Doc = { base: string; xml: string };

const fixture = (base: string): Doc => ({
  base,
  xml: readFileSync(join(EINVOICE_FIXTURES, base), "utf8"),
});
const variant = (name: string): Doc => {
  const v = VARIANTS.find((x) => x.name === name);
  if (!v) throw new Error(`no variant ${name}`);
  return { base: v.base, xml: variantXml(v) };
};

let seq = 0;
const freshNo = () => {
  seq += 1;
  return `PAR16${String(process.pid % 10_000).padStart(4, "0")}${String(seq).padStart(5, "0")}`;
};
/** The document with this invoice number and a fresh ETTN (its D1 key is `no`). */
const keyed = (doc: Doc, invoiceNo: string) => {
  const from = BASES[doc.base] as { no: string; ettn: string };
  return withKeys(doc.xml, { invoiceNo, ettn: freshEttn(), fromNo: from.no, fromEttn: from.ettn });
};

/** What the XML path maps the text to: the LLM side is fed exactly this extraction. */
function extractionOf(xml: string): Extraction {
  const outcome = extractEinvoice(new TextEncoder().encode(xml), COMPANY_TAX_ID);
  if (outcome.kind !== "MAPPED" || outcome.extraction === null) {
    throw new Error(`fixture does not map to an extraction: ${outcome.kind}`);
  }
  return outcome.extraction;
}

async function send(source: Source, xml: string): Promise<DocBody> {
  seq += 1;
  const res =
    source === "EINVOICE_XML"
      ? await s.uploadFile(new File([xml], `parity-${seq}.xml`))
      : await s.upload(output(extractionOf(xml)));
  expect(res.status).toBe(201);
  return (await res.json()) as unknown as DocBody;
}
const outcome = (d: DocBody) =>
  `${d.status}${d.quarantineReason ? ` (${d.quarantineReason})` : ""}`;

const SOURCES: Source[] = ["EINVOICE_XML", "LLM"];

describe("AC16.6 single-document gate scenarios: same status and reason from both sources", () => {
  const cases: [ac: string, doc: () => Doc, expected: string][] = [
    ["AC1.1 documents.test.ts:11", () => fixture("temel-satis.xml"), "EXTRACTED"],
    ["AC1.2 documents.test.ts:22", () => variant("parite-satir-kdv-1"), "EXTRACTED"],
    [
      "AC1.3 documents.test.ts:26",
      () => variant("parite-satir-kdv-2"),
      "QUARANTINED (ARITHMETIC_MISMATCH)",
    ],
    ["AC1.4 documents.test.ts:32 (n kuruş)", () => variant("parite-net-2"), "EXTRACTED"],
    [
      "AC1.4 documents.test.ts:32 (n+1)",
      () => variant("parite-net-3"),
      "QUARANTINED (ARITHMETIC_MISMATCH)",
    ],
    [
      "AC1.5 documents.test.ts:40",
      () => variant("parite-brut-1"),
      "QUARANTINED (ARITHMETIC_MISMATCH)",
    ],
    [
      "AC1.7 documents.test.ts:67 (USD)",
      () => variant("parite-usd"),
      "QUARANTINED (UNSUPPORTED_CONTENT)",
    ],
    [
      "AC1.7 documents.test.ts:166 (18%)",
      () => variant("parite-kdv-18"),
      "QUARANTINED (UNSUPPORTED_CONTENT)",
    ],
    ["AC10.1 withholding.test.ts:9", () => fixture("tevkifat.xml"), "EXTRACTED"],
    [
      "AC10.1 withholding.test.ts:27",
      () => variant("parite-odenecek-1"),
      "QUARANTINED (ARITHMETIC_MISMATCH)",
    ],
    ["AC10.2 withholding.test.ts:32", () => fixture("belge-iskonto.xml"), "EXTRACTED"],
    [
      "AC10.2 withholding.test.ts:39 (first half)",
      () => variant("parite-iskonto-kdv"),
      "QUARANTINED (ARITHMETIC_MISMATCH)",
    ],
  ];
  it.each(cases)("%s → %s", async (_ac, doc, expected) => {
    const results: Record<string, string> = {};
    for (const source of SOURCES)
      results[source] = outcome(await send(source, keyed(doc(), freshNo())));
    expect(results).toEqual({ EINVOICE_XML: expected, LLM: expected });
  });
});

describe("AC16.6 duplicate gate scenarios: same sequence of outcomes from both sources", () => {
  it.each(SOURCES)(
    "AC2.1 duplicates.test.ts:88 — a reformatted invoice number (%s)",
    async (source) => {
      const no = freshNo();
      const reformatted = `${no.slice(0, 3).toLowerCase()}-${no.slice(3, 8)} ${no.slice(8)}`;
      const temel = fixture("temel-satis.xml");
      expect(outcome(await send(source, keyed(temel, no)))).toBe("EXTRACTED");
      const second = await send(source, keyed(temel, reformatted));
      expect(outcome(second)).toBe("QUARANTINED (DUPLICATE_CONFLICT)");
    },
  );

  it.each(SOURCES)(
    "AC2.3 duplicates.test.ts:151 + AC2.4 :161 — DISCARD frees the key (%s)",
    async (source) => {
      const no = freshNo();
      const temel = fixture("temel-satis.xml");
      const first = await send(source, keyed(temel, no));
      const dup = await send(source, keyed(temel, no));
      expect([outcome(first), outcome(dup)]).toEqual([
        "EXTRACTED",
        "QUARANTINED (DUPLICATE_CONFLICT)",
      ]);
      expect((await s.discard(dup.id)).status).toBe(200);
      expect((await s.discard(first.id)).status).toBe(200);
      expect(outcome(await send(source, keyed(temel, no)))).toBe("EXTRACTED");
    },
  );

  it.each(SOURCES)(
    "AC2.5 duplicates.test.ts:181 — parallel uploads of one key (%s)",
    async (source) => {
      const no = freshNo();
      const temel = fixture("temel-satis.xml");
      const xmls = [keyed(temel, no), keyed(temel, no), keyed(temel, no)];
      const docs = await Promise.all(xmls.map((xml) => send(source, xml)));
      expect(docs.map(outcome).sort()).toEqual([
        "EXTRACTED",
        "QUARANTINED (DUPLICATE_CONFLICT)",
        "QUARANTINED (DUPLICATE_CONFLICT)",
      ]);
    },
  );
});

async function duplicateKeyOf(id: string): Promise<unknown> {
  const audit = await h.conn.db.select().from(auditEvents).where(eq(auditEvents.documentId, id));
  return (audit.at(-1)?.after as { duplicateKey?: unknown } | undefined)?.duplicateKey;
}

describe("AC16.2 the D1 key is shared across sources (PDF side: fake adapter, N3)", () => {
  it("a PDF read first blocks the XML of the same invoice: DUPLICATE_CONFLICT (D1)", async () => {
    const xml = keyed(fixture("temel-satis.xml"), freshNo());
    expect(outcome(await send("LLM", xml))).toBe("EXTRACTED");
    const second = await send("EINVOICE_XML", xml);
    expect(outcome(second)).toBe("QUARANTINED (DUPLICATE_CONFLICT)");
    expect(await duplicateKeyOf(second.id)).toBe("D1");
  });

  it("an XML read first blocks the PDF of the same invoice: DUPLICATE_CONFLICT (D1)", async () => {
    const xml = keyed(fixture("temel-satis.xml"), freshNo());
    expect(outcome(await send("EINVOICE_XML", xml))).toBe("EXTRACTED");
    const second = await send("LLM", xml);
    expect(outcome(second)).toBe("QUARANTINED (DUPLICATE_CONFLICT)");
    expect(await duplicateKeyOf(second.id)).toBe("D1");
  });
  // F2 on the XML path (E5): tests/einvoice-upload.test.ts:236.
});
