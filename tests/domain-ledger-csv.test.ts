import { describe, expect, it } from "vitest";
import { CSV_BOM, toCsv } from "../src/domain/ledger-csv";

describe("toCsv — AC10.5 formula-injection-safe, Excel-friendly CSV", () => {
  it("starts with a UTF-8 BOM, separates with ';' and ends rows with CRLF", () => {
    const csv = toCsv(["a", "b"], [[{ text: "x" }, { int: 1 }]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.slice(1)).toBe('"a";"b"\r\n"x";1\r\n');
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

  it("writes integer cells raw, negative amounts included (never escaped)", () => {
    const csv = toCsv(["amount_minor"], [[{ int: -250_000 }], [{ int: 0 }], [{ int: 12 }]]);
    expect(csv.slice(1)).toBe('"amount_minor"\r\n-250000\r\n0\r\n12\r\n');
  });

  it("refuses a non-integer amount (M1)", () => {
    expect(() => toCsv(["x"], [[{ int: 1.5 }]])).toThrow();
  });
});
