// K15.6 / AC15.8 / AC15.9 (ADR-0010 §2–§5): the safe parser, before any route uses it.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_EINVOICE_XML_BYTES } from "../src/contracts/documents";
import { isXmlCandidate, sniffUploadMime } from "../src/domain/file-signature";
import { type SafeParse, safeParseXml, type XmlElement } from "../src/server/einvoice/safe-parse";
import {
  byteFixtures,
  EINVOICE_FIXTURES as FIXTURES,
  VARIANTS,
  variantXml,
} from "./fixtures/einvoice/synthetic";
import { demoPdf } from "./fixtures/files";

const encoder = new TextEncoder();
const read = (path: string) => new Uint8Array(readFileSync(join(FIXTURES, path)));
const xmlIn = (dir: string) =>
  readdirSync(join(FIXTURES, dir))
    .filter((name) => name.endsWith(".xml"))
    .map((name) => (dir === "." ? name : `${dir}/${name}`))
    .sort();
const rejected = (result: SafeParse) =>
  result.ok ? "accepted" : `${result.status} ${result.reason}`;
const find = (element: XmlElement, local: string): XmlElement | undefined =>
  element.local === local
    ? element
    : element.children.map((child) => find(child, local)).find((hit) => hit !== undefined);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("type detection (ADR-0010 §2–§3)", () => {
  it("binary signatures are unchanged and never XML candidates", () => {
    expect(sniffUploadMime(demoPdf("x"))).toBe("application/pdf");
    expect(isXmlCandidate(demoPdf("x"))).toBe(false);
  });

  it("accepts a UTF-8 BOM and leading XML whitespace within the first KiB", () => {
    const bom = Uint8Array.from([0xef, 0xbb, 0xbf, 0x0a, 0x09, 0x3c]);
    expect(isXmlCandidate(bom)).toBe(true);
    expect(isXmlCandidate(encoder.encode(`${" ".repeat(1023)}<a/>`))).toBe(true);
    expect(isXmlCandidate(encoder.encode(`${" ".repeat(1024)}<a/>`))).toBe(false);
  });

  it("rejects empty input, text, a UTF-16 BOM and a zip header", () => {
    const bytes = byteFixtures();
    expect(isXmlCandidate(new Uint8Array())).toBe(false);
    expect(isXmlCandidate(encoder.encode("hello <a/>"))).toBe(false);
    expect(isXmlCandidate(bytes["utf-16le-bom"] ?? new Uint8Array())).toBe(false);
    expect(isXmlCandidate(bytes.zip ?? new Uint8Array())).toBe(false);
  });
});

describe("accepted UBL Invoice documents", () => {
  it.each([...xmlIn("."), ...xmlIn("gib")])("%s parses to an Invoice root", (path) => {
    const result = safeParseXml(read(path));
    expect(rejected(result)).toBe("accepted");
  });

  it.each(VARIANTS.map((v) => [v.name, v] as const))("variant %s parses", (_name, variant) => {
    expect(rejected(safeParseXml(encoder.encode(variantXml(variant))))).toBe("accepted");
  });

  it("keeps namespaces, attributes and text; ignores the xml-stylesheet PI", () => {
    const result = safeParseXml(read("xml-stylesheet.xml"));
    if (!result.ok) throw new Error(result.reason);
    const amount = find(result.root, "PayableAmount");
    expect(amount?.attrs).toEqual({ currencyID: "TRY" });
    expect(amount?.text).toBe("1950.15");
    expect(amount?.uri).toBe(
      "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
    );
  });

  it("does not keep EmbeddedDocumentBinaryObject content (embedded XSLT)", () => {
    const bytes = read("gib/YTB_Satis_Efatura.xml");
    expect(new TextDecoder().decode(bytes)).toContain("EmbeddedDocumentBinaryObject");
    const result = safeParseXml(bytes);
    if (!result.ok) throw new Error(result.reason);
    expect(find(result.root, "EmbeddedDocumentBinaryObject")?.text).toBe("");
  });

  it("accepts a UTF-8 BOM, the five predefined entities and character references", () => {
    const xml = `﻿<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"><n>&lt;&gt;&amp;&apos;&quot;&#x130;</n></Invoice>`;
    const result = safeParseXml(encoder.encode(xml));
    if (!result.ok) throw new Error(result.reason);
    expect(result.root.children[0]?.text).toBe("<>&'\"İ");
  });

  it("depth 32 is accepted, size exactly 5 MiB is accepted", () => {
    const bytes = byteFixtures();
    expect(rejected(safeParseXml(bytes["depth-32"] ?? new Uint8Array()))).toBe("accepted");
    const exact = new Uint8Array(MAX_EINVOICE_XML_BYTES).fill(0x20);
    exact.set(read("temel-satis.xml"));
    expect(rejected(safeParseXml(exact))).toBe("accepted");
  });
});

describe("rejected before any row, file or LLM call (AC15.8, AC15.9)", () => {
  it.each([
    ["reject/doctype.xml", "415 DOCTYPE"],
    ["reject/xxe-file.xml", "415 DOCTYPE"],
    ["reject/xxe-network.xml", "415 DOCTYPE"],
    ["reject/billion-laughs.xml", "415 DOCTYPE"],
    ["reject/iso-8859-9.xml", "415 ENCODING_DECLARED"],
    ["reject/yanlis-ad-alani.xml", "415 NOT_UBL_INVOICE"],
    ["reject/ad-alanisiz.xml", "415 NOT_UBL_INVOICE"],
    ["reject/gib/1_TEMEL_FATURA_ZARF.xml", "415 NOT_UBL_INVOICE"],
    ["reject/gib/KabulUygulamaYanitiOrnegi.xml", "415 NOT_UBL_INVOICE"],
    ["reject/gib/Irsaliye-Ornek1.xml", "415 NOT_UBL_INVOICE"],
    ["reject/gib/7_UYGULAMA_YANITI_IADE.xml", "415 MALFORMED"],
  ])("%s → %s", (path, expected) => {
    expect(rejected(safeParseXml(read(path)))).toBe(expected);
  });

  it("every reject/ file is covered above", () => {
    expect([...xmlIn("reject"), ...xmlIn("reject/gib")]).toHaveLength(11);
  });

  it.each([
    ["utf-16le-bom", "415 NOT_XML"],
    ["invalid-utf8", "415 NOT_UTF8"],
    ["zip", "415 NOT_XML"],
    ["depth-33", "415 TOO_DEEP"],
    ["size-5mib-plus-1", "413 TOO_LARGE"],
  ])("%s → %s", (name, expected) => {
    expect(rejected(safeParseXml(byteFixtures()[name] ?? new Uint8Array()))).toBe(expected);
  });

  it("an undefined entity without a DOCTYPE is malformed, never resolved", () => {
    const xml = `<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2">&nbsp;</Invoice>`;
    expect(rejected(safeParseXml(encoder.encode(xml)))).toBe("415 MALFORMED");
  });

  it("touches neither network nor file system, and billion laughs ends at once", () => {
    const inputs = ["reject/xxe-file.xml", "reject/xxe-network.xml", "reject/billion-laughs.xml"]
      .map(read)
      .concat([read("xml-stylesheet.xml")]);
    const require = createRequire(import.meta.url);
    const fs = require("node:fs");
    const net = require("node:net");
    const dns = require("node:dns");
    const http = require("node:http");
    const https = require("node:https");
    const spies = [
      vi.spyOn(fs, "openSync"),
      vi.spyOn(fs, "open"),
      vi.spyOn(fs, "readFileSync"),
      vi.spyOn(fs, "readFile"),
      vi.spyOn(fs.promises, "open"),
      vi.spyOn(net.Socket.prototype, "connect"),
      vi.spyOn(dns, "lookup"),
      vi.spyOn(http, "request"),
      vi.spyOn(https, "request"),
      vi.spyOn(globalThis, "fetch"),
    ];
    const started = performance.now();
    const results = inputs.map((bytes) => rejected(safeParseXml(bytes)));
    const ms = performance.now() - started;
    expect(results).toEqual(["415 DOCTYPE", "415 DOCTYPE", "415 DOCTYPE", "accepted"]);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(ms).toBeLessThan(1_000);
  });
});
