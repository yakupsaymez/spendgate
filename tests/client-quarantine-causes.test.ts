import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { xmlCauses } from "../src/client/screens/desk/quarantine-causes";
import { UNSUPPORTED_CAUSES } from "../src/domain/einvoice-gate";

const audit = (causes: { cause: string; value: string; length?: number }[]) => [
  { after: null },
  { after: { causes } },
];
const words = (causes: Parameters<typeof audit>[0], lang: "tr" | "en" = "tr") =>
  xmlCauses(audit(causes), DICTIONARIES[lang], lang).map((c) => c.words);

describe("the named causes of a quarantined e-Fatura (K29.3)", () => {
  it("names all twelve, with the value beside the name", () => {
    const all = UNSUPPORTED_CAUSES.map((cause) => ({ cause, value: "X" }));
    expect(words(all)).toEqual([
      "Fatura tipi: X",
      "Senaryo: X",
      "Para birimi: X",
      "Vergi türü: X",
      "KDV oranı: X",
      "Tevkifat kodu belirsiz: X",
      "Tevkifat kodu satırla tutmuyor: X",
      "Ek masraf: X",
      "Kuruştan küçük tutar: X",
      "Satırın vergisi belirsiz: X",
      "Alıcı şirketimiz değil: X",
      "Şirketin vergi numarası tanımlı değil: X",
    ]);
    expect(words(all, "en")).toEqual([
      "Invoice type: X",
      "Scenario: X",
      "Currency: X",
      "Tax type: X",
      "VAT rate: X",
      "Ambiguous withholding code: X",
      "Withholding code does not match the line: X",
      "Extra charge: X",
      "Amount below one kuruş: X",
      "Ambiguous line tax: X",
      "Buyer is not our company: X",
      "Company tax number is not set: X",
    ]);
  });

  it("writes a whole VAT rate the way the language does", () => {
    const rate = [{ cause: "VAT_RATE", value: "18" }];
    expect(words(rate)).toEqual(["KDV oranı: %18"]);
    expect(words(rate, "en")).toEqual(["VAT rate: 18%"]);
    expect(words([{ cause: "VAT_RATE", value: "18.5" }])).toEqual(["KDV oranı: 18.5"]);
  });

  it("masks every 11-digit number of the recipient and leaves a VKN open", () => {
    for (const cause of ["RECIPIENT_MISMATCH", "RECIPIENT_UNCONFIGURED"]) {
      const [line = ""] = words([{ cause, value: "10000000146,9205121120,20000000428" }]);
      expect(line).toContain("100******46, 9205121120, 200******28");
      expect(line).not.toContain("10000000146");
    }
  });

  it("drops the half number a cut value ends in, and writes the name alone for no value", () => {
    const cut = { cause: "RECIPIENT_MISMATCH", value: "9205121120,2000000", length: 80 };
    expect(words([cut])).toEqual(["Alıcı şirketimiz değil: 9205121120"]);
    expect(words([{ cause: "RECIPIENT_UNCONFIGURED", value: "" }])).toEqual([
      "Şirketin vergi numarası tanımlı değil",
    ]);
  });

  it("keeps the raw code beside the name and reads nothing from an audit without causes", () => {
    expect(xmlCauses(audit([{ cause: "TYPE", value: "IADE" }]), DICTIONARIES.tr, "tr")).toEqual([
      { code: "TYPE", words: "Fatura tipi: IADE" },
    ]);
    expect(xmlCauses([{ after: { cause: "XML_MISSING_FIELD" } }], DICTIONARIES.tr, "tr")).toEqual(
      [],
    );
  });
});
