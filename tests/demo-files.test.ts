// Slice 27, C4b: the picture invoice of the live check samples. These tests say that the file is a
// whole PNG and that every printed value reaches its pixels; that it can be read is seen by eye.
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { invoicePng, type PrintedInvoice } from "../src/db/demo-files";

const INVOICE: PrintedInvoice = {
  invoiceNo: "SMP2026120007",
  invoiceDate: "2026-12-21",
  netMinor: 2_060_000,
  vatMinor: 395_000,
  grossMinor: 2_455_000,
};

/** The PNG's chunks by type, with their data. */
function chunks(png: Uint8Array): Map<string, Buffer> {
  const file = Buffer.from(png);
  expect(file.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  const found = new Map<string, Buffer>();
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at);
    found.set(file.toString("latin1", at + 4, at + 8), file.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  return found;
}

describe("invoicePng", () => {
  it("is a whole grey page of 1240 × 1754 with ink on it", () => {
    const parts = chunks(invoicePng(INVOICE));
    expect([...parts.keys()]).toEqual(["IHDR", "IDAT", "IEND"]);
    const head = parts.get("IHDR") as Buffer;
    expect([head.readUInt32BE(0), head.readUInt32BE(4)]).toEqual([1240, 1754]);
    const pixels = inflateSync(parts.get("IDAT") as Buffer);
    expect(pixels.length).toBe((1240 + 1) * 1754);
    expect(new Set(pixels).size).toBeGreaterThan(1);
  });

  it("depends on the invoice only", () => {
    expect(invoicePng({ ...INVOICE })).toEqual(invoicePng(INVOICE));
  });

  it.each<[string, Partial<PrintedInvoice>]>([
    ["invoice number", { invoiceNo: "SMP2026120008" }],
    ["date", { invoiceDate: "2026-12-22" }],
    ["net amount", { netMinor: 2_060_001 }],
    ["VAT", { vatMinor: 395_001 }],
    ["total", { grossMinor: 2_455_001 }],
  ])("another %s alone is another picture", (_name, change) => {
    expect(invoicePng({ ...INVOICE, ...change })).not.toEqual(invoicePng(INVOICE));
  });

  it("refuses a character it cannot draw instead of leaving a gap", () => {
    expect(() => invoicePng({ ...INVOICE, invoiceNo: "SMP*1" })).toThrow(/no glyph/);
  });
});
