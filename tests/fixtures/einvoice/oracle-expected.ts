// AC15.12: the fixtures that knowingly fail the GİB schematron, each with its reason and the exact
// svrl:text set. Keys are paths under tests/fixtures/einvoice/ for files and names for variants
// (synthetic.ts). Every fixture not listed here must pass the schematron.

const M = {
  unitCode:
    "cbc:InvoicedQuantity elemanı geçerli ve boş değer içermeyen bir adet unitCode niteliğine sahip olmalıdır.",
  exchangeRate: "Para birimi TRY olmayan belgelerde kur bilgisi zorunludur.",
  vkn10:
    "cbc:ID elemanının schemeID niteliği değeri 'VKN' olması durumunda cbc:ID elemanına 10 haneli vergi kimlik numarası yazılmalıdır.",
  oneTaxId:
    "schemeID niteliği değeri 'VKN' ve ya 'TCKN' olan bir tane cbc:ID elemanı bulunmalıdır.",
  bothTaxIds:
    "schemeID niteliği değeri hem 'VKN' hem de 'TCKN' olan cbc:ID elemanları bulunmamalıdır.",
  tcknPerson: "schemeID niteliği değeri 'TCKN' olması durumunda cac:Person elemanı bulunmalıdır.",
  currency:
    "Geçersiz cbc:DocumentCurrencyCode elemanı değeri. Geçerli değerler için kod listesine bakınız.",
  profile: (value: string) =>
    `Geçersiz cbc:ProfileID elemanı değeri : '${value}'. Geçerli cbc:ProfileID değerleri için ProfileIDType listesine bakınız.`,
  type: (value: string) =>
    `Geçersiz cbc:InvoiceTypeCode elemanı değeri : '${value}'. Geçerli cbc:InvoiceTypeCode değerleri için kod listesine bakınız.`,
  taxType: (code: string) =>
    `Geçersiz cbc:TaxTypeCode değeri : '${code}'. Geçerli değerler için kod listesine bakınız.`,
  withholdingCode: (code: string) =>
    `Geçersiz cac:TaxCategory/cac:TaxScheme/cbc:TaxTypeCode elemanı : '${code}'. Geçerli değerler için kod listesine bakınız.`,
  withholdingPercent: (code: string, percent: number) =>
    `Uyumsuz vergi tipi yüzdesi: '${code}' vergi tipinin yüzdesi '${percent}' olamaz`,
  uuid: "Geçersiz cbc:UUID elemanı değeri. cbc:UUID elemanı UUID formatında olmalıdır.",
};

const SIGNATURE = [
  "ds:SignedInfo/ds:Reference/ds:Transforms elemanı zorunlu bir elemandır.",
  "ds:KeyInfo elemanı zorunlu bir elemandır.",
  "ds:Object elemanı zorunlu bir elemandır.",
  'ds:SignedInfo elamanı içerisinde URI niteliği boşluğa("") eşit olan sadece bir tane ds:Reference elemanı bulunmaldır.',
];

export const EXPECTED_FAIL: Record<string, { reason: string; messages: string[] }> = {
  // Untouched GİB originals (byte copies, SHA256SUMS)
  "gib/1_TEMEL_FATURA.xml": {
    reason: "e-FaturaPaketi sample in the old UBL 2.0 / TR1.0 format with currency TRL",
    messages: [
      "Geçersiz cbc:UBLVersionID elemanı değeri : '2.0'. cbc:UBLVersionID değeri '2.1' olmalıdır.",
      "Geçersiz cbc:CustomizationID elemanı değeri : 'TR1.0' cbc:CustomizationID elemanı değeri 'TR1.2' veya 'TR1.2.1' olmalıdır.",
      "Invoice alanın xsi:schemaLocation özeliği 'UBL-Invoice-2.1.xsd' olmalıdır",
      M.currency,
      M.exchangeRate,
    ],
  },
  "gib/HASTANE.xml": { reason: "GİB sample omits unitCode on its lines", messages: [M.unitCode] },
  "gib/IHRACAT.xml": {
    reason: "GİB sample carries a placeholder ds:Signature",
    messages: SIGNATURE,
  },
  "gib/ISTISNA-1.xml": {
    reason:
      "GİB sample: foreign currency without exchange rate, 9-digit supplier VKN, customer without VKN/TCKN, empty schemeID, no unitCode",
    messages: [
      M.exchangeRate,
      M.vkn10,
      M.oneTaxId,
      "Geçersiz schemeID niteliği : ''. Geçerli değerler için kod listesine bakınız.",
      M.unitCode,
    ],
  },
  "gib/ISTISNA-2.xml": {
    reason: "GİB sample: foreign currency without exchange rate, no unitCode",
    messages: [M.exchangeRate, M.unitCode],
  },
  "gib/IadeFaturasiOrnegi.xml": {
    reason: "GİB sample: IADE under TICARIFATURA and without the returned-invoice reference",
    messages: [
      "Fatura tipi IADE iken fatura profili sadece TEMELFATURA , EARSIVFATURA, ILAC_TIBBICIHAZ, YATIRIMTESVIK, IDIS veya KAMU olabilir",
      "IADE, TEVKIFATIADE ve YTBIADE fatura tiplerinde iade bilgilerini içeren cbc:DocumentTypeCode değeri IADE ve 16 haneli ID değeri olan iade fatura sayısı kadar cac:BillingReference/cac:InvoiceDocumentReference elemanı içermelidir.",
    ],
  },
  "gib/OTV.xml": { reason: "GİB sample: 9-digit VKN (333063526)", messages: [M.vkn10] },
  "gib/OZELMATRAH.xml": {
    reason: "GİB sample omits unitCode on its lines",
    messages: [M.unitCode],
  },

  // Synthetic variants that break a schematron rule on purpose: our gate must catch what GİB catches
  earsiv: {
    reason: "AC15.4: an e-Arşiv profile is outside the e-Fatura ProfileID list",
    messages: [M.profile("EARSIVFATURA")],
  },
  "bilinmeyen-tip": { reason: "AC15.3: unknown InvoiceTypeCode", messages: [M.type("YENITIP")] },
  "tevkifat-kod-disi": {
    reason: "AC15.5: withholding code 699 is in no withholding list",
    messages: [M.withholdingCode("699"), M.withholdingPercent("699", 90)],
  },
  "alici-cift": {
    reason:
      "AC15.10: two recipient candidates (VKN and TCKN); GİB forbids it, our gate must not pick one",
    messages: [M.bothTaxIds, M.tcknPerson],
  },
  "alici-kimliksiz": {
    reason: "AC15.10: recipient identified only by MERSISNO, no VKN/TCKN candidate",
    messages: [M.oneTaxId],
  },
  "tedarikci-cift": {
    reason: "B5: two supplier candidates (VKN and TCKN) → PARSE_FAILED",
    messages: [M.bothTaxIds, M.tcknPerson],
  },
  "profil-tip-eksik": {
    reason: "Plan rev. 1 d: ProfileID and InvoiceTypeCode missing → PARSE_FAILED, not 500",
    messages: [M.profile(""), M.type("")],
  },
  "uzun-tip": { reason: "E1: 10 KiB InvoiceTypeCode", messages: [M.type("A".repeat(10_240))] },
  "tip-64": {
    reason: "E1 boundary: 64-character code passes the bound, fails the allow-list",
    messages: [M.type("A".repeat(64))],
  },
  "tip-karakter": { reason: "E1: non-ASCII İ in the code", messages: [M.type("SATİS")] },
  "uzun-profil": { reason: "E1: 65-character ProfileID", messages: [M.profile("T".repeat(65))] },
  "uzun-para-birimi": {
    reason: "E1: 65-character DocumentCurrencyCode",
    messages: [M.currency, M.exchangeRate],
  },
  "uzun-vergi-kodu": {
    reason: "E1: 65-character TaxTypeCode",
    messages: [M.taxType("0".repeat(65))],
  },
  "uzun-tevkifat-kodu": {
    reason: "E1: 65-character withholding code",
    messages: [M.withholdingCode("6".repeat(65)), M.withholdingPercent("6".repeat(65), 90)],
  },
  "vergi-kodu-bos": { reason: "P2-2: empty TaxTypeCode", messages: [M.taxType("")] },
  "tevkifat-kodu-bos": {
    reason: "P2-2: empty withholding TaxTypeCode",
    messages: [
      "cac:WithholdingTaxTotal elemanı geçerli ve boş değer içermeyen cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:TaxTypeCode ve cac:TaxSubtotal/cbc:Percent elemanlarına sahip olmalıdır.",
      M.withholdingCode(""),
      M.withholdingPercent("", 90),
    ],
  },
  // AC16.1 (K16.1): UUIDCheck (Common:225-227). A missing cbc:UUID fires no schematron rule (only
  // the XSD's 1..1 catches it), so `ettn-eksik` passes the oracle and is not listed.
  "ettn-bos": { reason: "AC16.1: empty cbc:UUID → PARSE_FAILED", messages: [M.uuid] },
  "ettn-bicim": { reason: "AC16.1 (N2): UUID without dashes → PARSE_FAILED", messages: [M.uuid] },
  "ettn-bosluklu": {
    reason: "AC16.1: spaces around a valid UUID; SpendGate trims XML text (ADR-0010 §6), GİB not",
    messages: [M.uuid],
  },
  "parite-usd": {
    reason: "AC16.6 / AC1.7: USD document currency without an exchange rate",
    messages: [M.exchangeRate],
  },
};
