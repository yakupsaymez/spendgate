/** Integer kuruş → "1.234,56 TL" using string operations only (no float money math). */
export function formatMinor(minor: number | null): string {
  if (minor === null) return "—";
  const digits = String(Math.abs(minor)).padStart(3, "0");
  const lira = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${minor < 0 ? "-" : ""}${lira},${digits.slice(-2)} TL`;
}

/** "10.000,50" → 1_000_050 kuruş by string parsing; `null` when the input is not a TL amount. */
export function parseTl(input: string): number | null {
  const m = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const minor = Number(`${(m[1] ?? "").replaceAll(".", "")}${(m[2] ?? "").padEnd(2, "0")}`);
  return Number.isSafeInteger(minor) ? minor : null;
}
