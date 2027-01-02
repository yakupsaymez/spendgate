import { describe, expect, it } from "vitest";
import {
  actorLabel,
  CSV_BOM,
  csvInstant,
  kindLabel,
  taxIdLabel,
  toCsv,
} from "../src/domain/ledger-csv";

describe("toCsv — AC10.5 formula-injection-safe, Excel-friendly CSV", () => {
  it("starts with a UTF-8 BOM, separates with ';' and ends rows with CRLF", () => {
    const csv = toCsv(["a", "b"], [[{ text: "x" }, { lira: 100 }]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.slice(1)).toBe('"a";"b"\r\n"x";1,00\r\n');
  });

  it("prefixes text cells that start with = + - @ tab or CR with an apostrophe", () => {
    const cells = ["=HYPERLINK(1)", "+1", "-2", "@SUM(A1)", "\tx", "\rx", "ok", "a=b"];
    const csv = toCsv(
      ["v"],
      cells.map((text) => [{ text }]),
    );
    const lines = csv.slice(1).split("\r\n");
    expect(lines.slice(1, 9)).toEqual([
      `"'=HYPERLINK(1)"`,
      `"'+1"`,
      `"'-2"`,
      `"'@SUM(A1)"`,
      `"'\tx"`,
      `"'\rx"`,
      `"ok"`,
      `"a=b"`,
    ]);
  });

  it("quotes text and doubles embedded quotes; ';' and newlines stay inside the cell", () => {
    const csv = toCsv(["v"], [[{ text: 'say "hi"; bye\nnow' }]]);
    expect(csv.slice(1)).toBe('"v"\r\n"say ""hi""; bye\nnow"\r\n');
  });

  it("AC34.5: writes kuruş as lira with a decimal comma, unquoted and never escaped", () => {
    const amounts = [9_642_000, -7_430_000, -50, 5, 0, -0, Number.MAX_SAFE_INTEGER];
    const csv = toCsv(
      ["v"],
      amounts.map((lira) => [{ lira }]),
    );
    expect(csv.slice(1).split("\r\n").slice(1, -1)).toEqual([
      "96420,00",
      "-74300,00",
      "-0,50",
      "0,05",
      "0,00",
      "0,00",
      "90071992547409,91",
    ]);
  });

  it("refuses a non-integer amount (M1)", () => {
    expect(() => toCsv(["x"], [[{ lira: 1.5 }]])).toThrow();
    expect(() => toCsv(["x"], [[{ lira: Number.MAX_SAFE_INTEGER + 1 }]])).toThrow();
  });
});

describe("AC34.5 ledger CSV words", () => {
  it("names who acted; an approval recorded without a role is only 'Onaycı'", () => {
    expect(actorLabel("POSTING", "PRIMARY")).toBe("Asıl onaycı");
    expect(actorLabel("POSTING", "BACKUP")).toBe("Yedek onaycı");
    expect(actorLabel("POSTING", null)).toBe("Onaycı");
    expect(actorLabel("REVERSAL", null)).toBe("Finans");
  });

  it("names the kind", () => {
    expect(kindLabel("POSTING")).toBe("Onaylanan");
    expect(kindLabel("REVERSAL")).toBe("Ters kayıt");
  });

  it("writes an instant as Europe/Istanbul 'gg.aa.yyyy ss:dd'", () => {
    expect(csvInstant(new Date("2026-12-17T08:02:59Z"))).toBe("17.12.2026 11:02");
    expect(csvInstant(new Date("2026-12-31T21:00:00Z"))).toBe("01.01.2027 00:00");
  });

  it("prefixes a VKN and a masked TCKN; a missing id stays empty", () => {
    expect(taxIdLabel("6130587214")).toBe("VKN 6130587214");
    expect(taxIdLabel("0130587214")).toBe("VKN 0130587214");
    expect(taxIdLabel("123******45")).toBe("TCKN 123******45");
    expect(taxIdLabel(null)).toBe("");
  });
});
