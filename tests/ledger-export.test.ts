import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { documents } from "../src/db/schema";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const PERIOD = "2033-11";

/** Minimal RFC 4180 reader for the test: BOM checked on the bytes, `;` separated, quotes unescaped. */
function parseCsv(bytes: ArrayBuffer): string[][] {
  expect([...new Uint8Array(bytes.slice(0, 3))]).toEqual([0xef, 0xbb, 0xbf]);
  const text = new TextDecoder("utf-8", { ignoreBOM: false }).decode(bytes);
  expect(text.charCodeAt(0)).not.toBe(0xfeff);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ";") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += ch;
  }
  return rows;
}

const query = (q: Record<string, string>, cookie = h.financeCookie) =>
  h.client.budget.entries.$get({ query: q }, { headers: { cookie } });

async function page(q: Record<string, string>) {
  const res = await query(q);
  expect(res.status).toBe(200);
  const body = await res.json();
  if (!("rows" in body)) throw new Error("expected a ledger page");
  return body;
}
const csv = (q: Record<string, string>, cookie = h.financeCookie) =>
  h.client.budget["entries.csv"].$get({ query: q }, { headers: { cookie } });

const HEADER = [
  "İşlendi",
  "Dönem",
  "Departman",
  "Tür",
  "Fatura no",
  "Tedarikçi",
  "VKN/TCKN",
  "Tutar (TL)",
  "Gerekçe",
  "Yapan",
];
const TCKN = "12345678945";

async function posted(
  netMinor: number,
  extra: { invoiceNo?: string; supplierTaxId?: string } = {},
) {
  const inv = { ...netInvoice(netMinor, `${PERIOD}-05`), ...extra };
  const doc = await s.uploadOk(output(inv));
  const token = await s.submitOk(doc.id);
  expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
  return doc.id;
}

describe("AC10.5 ledger list and CSV export", () => {
  it("filters by envelope period, pages, totals, and the CSV sums to net_ledger_minor", async () => {
    await s.setEnvelope(10_000_000, PERIOD);
    const ids = [
      await posted(100_000, { invoiceNo: "=1+2" }),
      await posted(200_000, { supplierTaxId: TCKN }),
      await posted(300_000),
      await posted(400_000),
      await posted(500_050),
    ];
    // The name is stored from an e-Fatura only; one document gets one directly.
    await h.conn.db
      .update(documents)
      .set({ supplierName: "=Tedarik A.Ş." })
      .where(eq(documents.id, ids[2] as string));
    // Reversals are written now (not in 2033-11): the envelope's period still owns them.
    const reasons = ['=HYPERLINK("http://x")', "+1 wrong", "-2 wrong", "@SUM(A1)"];
    for (const [i, reason] of reasons.entries()) {
      expect((await s.reverse(ids[i] as string, reason)).status).toBe(200);
    }
    const envRes = await h.client.envelopes.$get({}, { headers: { cookie: h.financeCookie } });
    const env = (await envRes.json()).find(
      (e) => e.period === PERIOD && e.departmentId === h.departmentId,
    );
    expect(env?.ledgerMinor).toBe(500_050);

    const filter = { period: PERIOD, departmentId: h.departmentId };
    const p1 = await page({ ...filter, page: "1", pageSize: "4" });
    expect(p1.total).toBe(9);
    expect(p1.totalMinor).toBe(500_050);
    expect(p1.rows).toHaveLength(4);
    const p3 = await page({ ...filter, page: "3", pageSize: "4" });
    expect(p3.rows).toHaveLength(1);
    const reversalsOnly = await page({ ...filter, kind: "REVERSAL" });
    expect(reversalsOnly.total).toBe(4);
    expect(reversalsOnly.totalMinor).toBe(-1_000_000);
    expect(reversalsOnly.rows.every((r) => r.period === PERIOD && r.kind === "REVERSAL")).toBe(
      true,
    );

    // The CSV carries the whole filter, not one page.
    const res = await csv(filter);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/csv; charset=utf-8/);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="ledger-/);
    const [header, ...rows] = parseCsv(await res.arrayBuffer());
    expect(rows).toHaveLength(9);
    // AC34.5: Turkish headers in every language, lira with a decimal comma.
    expect(header).toEqual(HEADER);
    const col = (name: string) => HEADER.indexOf(name);
    const cells = (name: string) => rows.map((r) => r[col(name)] as string);
    const amounts = cells("Tutar (TL)");
    expect(amounts.every((a) => /^-?\d+,\d{2}$/.test(a))).toBe(true);
    // Dropping the comma is the exact kuruş again: no float is involved.
    const minor = amounts.map((a) => Number(a.replace(",", "")));
    expect(minor.reduce((sum, a) => sum + a, 0)).toBe(env?.ledgerMinor);

    // Newest first, in the file as in the list read page by page. Every amount here is distinct.
    const newestFirst = [
      -400_000, -300_000, -200_000, -100_000, 500_050, 400_000, 300_000, 200_000, 100_000,
    ];
    const p2 = await page({ ...filter, page: "2", pageSize: "4" });
    const listed = [...p1.rows, ...p2.rows, ...p3.rows].map((r) => r.amountMinor);
    expect(listed).toEqual(newestFirst);
    expect(minor).toEqual(newestFirst);

    const reasonCells = cells("Gerekçe").filter((r) => r !== "");
    expect(reasonCells.sort()).toEqual(
      ["'+1 wrong", "'-2 wrong", '\'=HYPERLINK("http://x")', "'@SUM(A1)"].sort(),
    );
    expect(cells("Fatura no")).toContain("'=1+2");
    expect(cells("Tedarikçi")).toContain("'=Tedarik A.Ş.");
    expect(cells("VKN/TCKN").filter((v) => v === "TCKN 123******45")).toHaveLength(2);
    expect(cells("VKN/TCKN").filter((v) => /^VKN \d{10}$/.test(v))).toHaveLength(7);
    expect(new Set(cells("Dönem"))).toEqual(new Set([PERIOD]));
    expect(cells("İşlendi").every((v) => /^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/.test(v))).toBe(true);
    expect(cells("Tür")).toEqual([...Array(4).fill("Ters kayıt"), ...Array(5).fill("Onaylanan")]);
    expect(cells("Yapan")).toEqual([...Array(4).fill("Finans"), ...Array(5).fill("Asıl onaycı")]);
    for (const r of rows) {
      for (const [i, value] of r.entries()) {
        expect(value).not.toMatch(i === col("Tutar (TL)") ? /^[=+@]/ : /^[=+\-@]/);
      }
    }
  });

  it("is FINANCE-only: OPERATOR gets 403 on the list and the CSV", async () => {
    expect((await query({}, h.operatorCookie)).status).toBe(403);
    expect((await csv({}, h.operatorCookie)).status).toBe(403);
  });

  it("rejects a malformed filter with 400", async () => {
    expect((await query({ period: "2033-13" })).status).toBe(400);
    expect((await query({ pageSize: "101" })).status).toBe(400);
  });
});
