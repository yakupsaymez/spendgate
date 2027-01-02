/** Slice 29: the open row's quarantine heading, in the board's words (Main.dc.html). */
import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { quarantineHeadingOf } from "../src/client/screens/desk/desk-groups";
import type { QuarantineReason } from "../src/contracts/documents";

const heading = (
  lang: "tr" | "en",
  reason: QuarantineReason | null,
  source: "LLM" | "EINVOICE_XML" = "LLM",
) => quarantineHeadingOf({ quarantineReason: reason, source }, DICTIONARIES[lang]);

describe("quarantineHeadingOf", () => {
  it.each([
    ["ARITHMETIC_MISMATCH", "Hesap tutmuyor", "Sums do not match"],
    ["PARSE_FAILED", "Okunamadı", "Could not be read"],
    ["SIGNATURE_INVALID", "İmza doğrulanamadı", "Signature not verified"],
    ["UNSUPPORTED_CONTENT", "Desteklenmeyen içerik", "Unsupported content"],
    ["DUPLICATE_CONFLICT", "Mükerrer", "Duplicate"],
  ] as const)("%s reads as on the board", (reason, tr, en) => {
    expect(heading("tr", reason)).toBe(tr);
    expect(heading("en", reason)).toBe(en);
  });

  it("names the e-Fatura when its XML could not be read", () => {
    expect(heading("tr", "PARSE_FAILED", "EINVOICE_XML")).toBe("e-Fatura okunamadı");
    expect(heading("en", "PARSE_FAILED", "EINVOICE_XML")).toBe("e-Invoice could not be read");
  });

  it("is empty without a reason", () => {
    expect(heading("tr", null)).toBe("");
  });
});
