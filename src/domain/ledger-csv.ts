/** AC10.5: a UTF-8 BOM and `;` so Turkish-locale Excel opens the file in columns. */
export const CSV_BOM = "﻿";
const SEPARATOR = ";";
const EOL = "\r\n";

/**
 * Escaping is decided by the column type, never by sniffing the content: free text is quoted and,
 * when it could start a formula (`= + - @`, tab, CR), prefixed with `'`; integer amounts are
 * written raw so a negative REVERSAL stays a number and sums exactly.
 */
type Cell = { text: string } | { int: number };

const FORMULA_START = /^[=+\-@\t\r]/;

function textCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function cell(c: Cell): string {
  if ("text" in c) return textCell(c.text);
  if (!Number.isSafeInteger(c.int)) throw new Error("CSV amounts are integer minor units (M1)");
  return String(c.int);
}

export function toCsv(header: readonly string[], rows: readonly (readonly Cell[])[]): string {
  const lines = [header.map(textCell), ...rows.map((r) => r.map(cell))];
  return CSV_BOM + lines.map((l) => l.join(SEPARATOR) + EOL).join("");
}
