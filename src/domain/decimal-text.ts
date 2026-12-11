// ADR-0010 §7, §9: e-Fatura decimal text → integer at a fixed scale (kuruş = 2, milli = 3,
// whole = 0). String and BigInt only: no float ever touches the value, and it is never rounded.

export type DecimalText =
  | { ok: true; value: number }
  | { ok: false; error: "FORMAT" | "PRECISION" };

// XML whitespace only (not JS \s): NBSP and other Unicode spaces stay inside and fail the format.
const XML_SPACE_EDGES = /^[ \t\n\r]+|[ \t\n\r]+$/g;
const DECIMAL = /^([0-9]+)(?:\.([0-9]+))?$/;

/**
 * `digits[.digits]` after trimming XML whitespace; sign, exponent, group separators and empty text
 * are FORMAT. Fraction digits are counted after dropping trailing zeros (`45.5000` is 2 digits);
 * more than `scale` is PRECISION. A value beyond Number.MAX_SAFE_INTEGER is FORMAT.
 */
export function parseDecimalText(text: string, scale: number): DecimalText {
  const match = DECIMAL.exec(text.replace(XML_SPACE_EDGES, ""));
  if (!match) return { ok: false, error: "FORMAT" };
  const whole = match[1] ?? "";
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > scale) return { ok: false, error: "PRECISION" };
  const scaled = BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, "0") || "0");
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER)) return { ok: false, error: "FORMAT" };
  return { ok: true, value: Number(scaled) };
}
