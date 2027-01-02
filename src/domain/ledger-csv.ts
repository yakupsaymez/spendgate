import type { ApproverRole, LEDGER_KINDS } from "../contracts/budget";

/** AC10.5: a UTF-8 BOM and `;` so Turkish-locale Excel opens the file in columns. */
export const CSV_BOM = "﻿";
const SEPARATOR = ";";
const EOL = "\r\n";

/**
 * Escaping is decided by the column type, never by sniffing the content: free text is quoted and,
 * when it could start a formula (`= + - @`, tab, CR), prefixed with `'`; amounts are written raw
 * so a negative REVERSAL stays a number and sums exactly.
 */
type Cell = { text: string } | { lira: number };

const FORMULA_START = /^[=+\-@\t\r]/;

function textCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** AC34.5: integer kuruş as lira, `-74300,00`; no thousands separator and no float division. */
function liraText(minor: number): string {
  if (!Number.isSafeInteger(minor)) throw new Error("CSV amounts are integer minor units (M1)");
  const abs = Math.abs(minor);
  const kurus = abs % 100;
  return `${minor < 0 ? "-" : ""}${(abs - kurus) / 100},${String(kurus).padStart(2, "0")}`;
}

function cell(c: Cell): string {
  return "text" in c ? textCell(c.text) : liraText(c.lira);
}

export function toCsv(header: readonly string[], rows: readonly (readonly Cell[])[]): string {
  const lines = [header.map(textCell), ...rows.map((r) => r.map(cell))];
  return CSV_BOM + lines.map((l) => l.join(SEPARATOR) + EOL).join("");
}

// AC34.5: the file is Turkish whatever the screen's language is.
type Kind = (typeof LEDGER_KINDS)[number];

const KIND_LABELS: Record<Kind, string> = { POSTING: "Onaylanan", REVERSAL: "Ters kayıt" };
const APPROVER_LABELS: Record<ApproverRole, string> = {
  PRIMARY: "Asıl onaycı",
  BACKUP: "Yedek onaycı",
};

export const kindLabel = (kind: Kind): string => KIND_LABELS[kind];

/** Only FINANCE reverses (L4); an approval recorded without a role is not guessed. */
export function actorLabel(kind: Kind, approverRole: ApproverRole | null): string {
  if (kind === "REVERSAL") return "Finans";
  return approverRole ? APPROVER_LABELS[approverRole] : "Onaycı";
}

const istanbulMinute = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** `gg.aa.yyyy ss:dd` in Europe/Istanbul (A1). */
export function csvInstant(instant: Date): string {
  const parts = istanbulMinute.formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")}.${part("month")}.${part("year")} ${part("hour")}:${part("minute")}`;
}

/** Takes the already masked id (AC20.1): only a masked TCKN carries `*`. */
export function taxIdLabel(masked: string | null): string {
  if (masked === null) return "";
  return `${masked.includes("*") ? "TCKN" : "VKN"} ${masked}`;
}
