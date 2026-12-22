import { describe, expect, it } from "vitest";
import { MAX_EINVOICE_XML_BYTES } from "../src/contracts/documents";
import { documents } from "../src/db/schema";
import { setupDocumentsSuite } from "./harness";
import { captureOutput, jsonLines } from "./log-capture";

// AC23C.7 (#73): why a refused e-Fatura was refused is in the log under the request's id; the
// file name, the content and any raw XML value never are (R2), and no row is written.
const s = setupDocumentsSuite();
const { h } = s;

const FILE_NAME = "gizli-tedarikci-faturasi.xml";
const TCKN = "10000000146";
const RAW_VALUE = "x-gizli-kodlama";
const NS = 'xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"';
const DECL = '<?xml version="1.0" encoding="UTF-8"?>';
const invoice = (inner: string) => `<Invoice ${NS}><ID>${TCKN}</ID>${inner}</Invoice>`;

const countRows = async () => (await h.conn.db.select({ id: documents.id }).from(documents)).length;

async function refused(content: string | Uint8Array<ArrayBuffer>) {
  const rows = await countRows();
  const { result: res, text } = await captureOutput(() =>
    s.uploadFile(new File([content], FILE_NAME, { type: "application/xml" })),
  );
  expect(await countRows()).toBe(rows);
  const lines = jsonLines(text);
  // Positive control: the capture saw this very request.
  expect(lines).toContainEqual(expect.objectContaining({ msg: "request", status: res.status }));
  return { res, text, rejected: lines.filter((l) => l.msg === "einvoice.rejected") };
}

describe("a refused e-Fatura logs its reason only (AC23C.7)", () => {
  it.each([
    ["DOCTYPE", 415, `${DECL}<!DOCTYPE Invoice>${invoice("")}`],
    ["TOO_MANY_NODES", 415, `${DECL}${invoice("<a/>".repeat(50_000))}`],
    ["ENCODING_DECLARED", 415, `<?xml version="1.0" encoding="${RAW_VALUE}"?>${invoice("")}`],
    ["TOO_LARGE", 413, `${DECL}${invoice(" ".repeat(MAX_EINVOICE_XML_BYTES))}`],
  ])("%s → %i with the response's request id", async (reason, status, xml) => {
    const { res, text, rejected } = await refused(xml);
    expect(res.status).toBe(status);
    expect(rejected).toEqual([
      {
        time: expect.any(String),
        level: "warn",
        msg: "einvoice.rejected",
        requestId: res.headers.get("x-request-id"),
        status,
        reason,
      },
    ]);
    expect(rejected[0]?.requestId).toMatch(/^[0-9a-f-]{36}$/);
    for (const value of [FILE_NAME, "gizli", TCKN, RAW_VALUE, "Invoice-2"]) {
      expect(text, value).not.toContain(value);
    }
  });

  it("logs nothing for refused files that are not XML", async () => {
    const pdf = new Uint8Array(10 * 1024 * 1024 + 1);
    pdf.set(new TextEncoder().encode("%PDF-1.7\n"));
    const png = new Uint8Array(10 * 1024 * 1024);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const large = [await refused(pdf), await refused(png)];
    expect(large.map((r) => r.res.status)).toEqual([413, 413]);
    const unknown = await refused("neither a known signature nor XML");
    expect(unknown.res.status).toBe(415);
    expect([...large, unknown].flatMap((r) => r.rejected)).toEqual([]);
  });
});
