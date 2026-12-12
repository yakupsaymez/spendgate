// Synthetic e-Fatura fixtures (tests/fixtures/einvoice/SOURCE.md). A variant is a committed base
// fixture plus exact text edits; each `from` must occur exactly once in the text it edits, so a
// variant cannot drift silently when its base changes. Byte-level rejects that cannot be written as
// UTF-8 text (UTF-16, invalid UTF-8, zip, size, depth) are generated here too.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TEMEL_ETTN } from "./keys";

export const EINVOICE_FIXTURES = join(process.cwd(), "tests/fixtures/einvoice");

type Edit = readonly [from: string, to: string];
export type Variant = { name: string; base: string; edits: readonly Edit[] };

const T = "temel-satis.xml";
const W = "tevkifat.xml";
const D = "belge-iskonto.xml";

const supplierId = "1288331521</cbc:ID>\n\t\t\t</cac:PartyIdentification>\n\t\t\t<cac:PartyName>";
const recipientId = '<cbc:ID schemeID="VKN">1234567890</cbc:ID>\n\t\t\t</cac:PartyIdentification>';
const headerTaxTotal =
  '\t<cac:TaxTotal>\n\t\t<cbc:TaxAmount currencyID="TRY">313.65</cbc:TaxAmount>';
const headerTaxEnd = "\t</cac:TaxTotal>\n\t<cac:LegalMonetaryTotal>";
/** A line's whole 0015 `TaxTotal` block, as the base fixtures write it. */
const lineTax = (taxable: string, amount: string, percent: number) =>
  [
    "\t\t<cac:TaxTotal>",
    `\t\t\t<cbc:TaxAmount currencyID="TRY">${amount}</cbc:TaxAmount>`,
    "\t\t\t<cac:TaxSubtotal>",
    `\t\t\t\t<cbc:TaxableAmount currencyID="TRY">${taxable}</cbc:TaxableAmount>`,
    `\t\t\t\t<cbc:TaxAmount currencyID="TRY">${amount}</cbc:TaxAmount>`,
    `\t\t\t\t<cbc:Percent>${percent}</cbc:Percent>`,
    "\t\t\t\t<cac:TaxCategory>",
    "\t\t\t\t\t<cac:TaxScheme>",
    "\t\t\t\t\t\t<cbc:Name>KDV</cbc:Name>",
    "\t\t\t\t\t\t<cbc:TaxTypeCode>0015</cbc:TaxTypeCode>",
    "\t\t\t\t\t</cac:TaxScheme>",
    "\t\t\t\t</cac:TaxCategory>",
    "\t\t\t</cac:TaxSubtotal>",
    "\t\t</cac:TaxTotal>\n",
  ].join("\n");
const line2Tax = lineTax("136.50", "13.65", 10);
const dropped = (block: string): Edit => [block, ""];

const partyId = (scheme: string, id: string, tabs: string) =>
  `\n${tabs}<cac:PartyIdentification>\n${tabs}\t<cbc:ID schemeID="${scheme}">${id}</cbc:ID>\n${tabs}</cac:PartyIdentification>`;

const headerSubtotal = (code: string, name: string) =>
  [
    "\t\t<cac:TaxSubtotal>",
    '\t\t\t<cbc:TaxableAmount currencyID="TRY">1500.00</cbc:TaxableAmount>',
    '\t\t\t<cbc:TaxAmount currencyID="TRY">300.00</cbc:TaxAmount>',
    "\t\t\t<cbc:Percent>20</cbc:Percent>",
    "\t\t\t<cac:TaxCategory>",
    "\t\t\t\t<cac:TaxScheme>",
    `\t\t\t\t\t<cbc:Name>${name}</cbc:Name>`,
    `\t\t\t\t\t<cbc:TaxTypeCode>${code}</cbc:TaxTypeCode>`,
    "\t\t\t\t</cac:TaxScheme>",
    "\t\t\t</cac:TaxCategory>",
    "\t\t</cac:TaxSubtotal>\n",
  ].join("\n");

const withholdingSubtotal = (tabs: string, amount: string, percent: number, code: string) =>
  [
    `${tabs}<cac:TaxSubtotal>`,
    `${tabs}\t<cbc:TaxableAmount currencyID="TRY">200.00</cbc:TaxableAmount>`,
    `${tabs}\t<cbc:TaxAmount currencyID="TRY">${amount}</cbc:TaxAmount>`,
    `${tabs}\t<cbc:Percent>${percent}</cbc:Percent>`,
    `${tabs}\t<cac:TaxCategory>`,
    `${tabs}\t\t<cac:TaxScheme>`,
    `${tabs}\t\t\t<cbc:Name>KDV TEVKİFAT</cbc:Name>`,
    `${tabs}\t\t\t<cbc:TaxTypeCode>${code}</cbc:TaxTypeCode>`,
    `${tabs}\t\t</cac:TaxScheme>`,
    `${tabs}\t</cac:TaxCategory>`,
    `${tabs}</cac:TaxSubtotal>\n`,
  ].join("\n");

const charge = (tabs: string, amount: string) =>
  `${tabs}<cac:AllowanceCharge>\n${tabs}\t<cbc:ChargeIndicator>true</cbc:ChargeIndicator>\n${tabs}\t<cbc:AllowanceChargeReason>Nakliye</cbc:AllowanceChargeReason>\n${tabs}\t<cbc:Amount currencyID="TRY">${amount}</cbc:Amount>\n${tabs}</cac:AllowanceCharge>\n`;

const docCharge = (amount: string): Edit[] => [
  [headerTaxTotal, `${charge("\t", amount)}${headerTaxTotal}`],
  [
    '\t\t<cbc:PayableAmount currencyID="TRY">1950.15</cbc:PayableAmount>',
    `\t\t<cbc:ChargeTotalAmount currencyID="TRY">${amount}</cbc:ChargeTotalAmount>\n\t\t<cbc:PayableAmount currencyID="TRY">1950.15</cbc:PayableAmount>`,
  ],
];

const code = (tag: string, from: string, to: string): Edit => [
  `<cbc:${tag}>${from}</cbc:${tag}>`,
  `<cbc:${tag}>${to}</cbc:${tag}>`,
];
const price2 = (to: string): Edit => [
  '<cbc:PriceAmount currencyID="TRY">45.50</cbc:PriceAmount>',
  `<cbc:PriceAmount currencyID="TRY">${to}</cbc:PriceAmount>`,
];
const qty2 = (to: string): Edit => [
  '<cbc:InvoicedQuantity unitCode="C62">3</cbc:InvoicedQuantity>',
  `<cbc:InvoicedQuantity unitCode="C62">${to}</cbc:InvoicedQuantity>`,
];
const supplierName = (to: string): Edit => code("Name", "AAA Anonim Şirketi", to);
const amount = (tag: string, from: string, to: string): Edit => [
  `<cbc:${tag} currencyID="TRY">${from}</cbc:${tag}>`,
  `<cbc:${tag} currencyID="TRY">${to}</cbc:${tag}>`,
];
/** Header net and gross moved together, so net + VAT = gross still holds (M3 line-sum only). */
const headerNet = (net: string, gross: string): Edit[] => [
  amount("TaxExclusiveAmount", "1636.50", net),
  amount("TaxInclusiveAmount", "1950.15", gross),
  amount("PayableAmount", "1950.15", gross),
];

export const VARIANTS: readonly Variant[] = [
  // Allow-lists (AC15.3, AC15.4, AC15.5)
  { name: "earsiv", base: T, edits: [code("ProfileID", "TEMELFATURA", "EARSIVFATURA")] },
  { name: "bilinmeyen-tip", base: T, edits: [code("InvoiceTypeCode", "SATIS", "YENITIP")] },
  {
    name: "stopaj",
    base: T,
    edits: [[headerTaxEnd, `${headerSubtotal("0003", "GV STOPAJI")}${headerTaxEnd}`]],
  },
  {
    name: "para-birimi-uyusmaz",
    base: T,
    edits: [['<cbc:PriceAmount currencyID="TRY">45.50', '<cbc:PriceAmount currencyID="USD">45.50']],
  },
  { name: "satir-vergi-belirsiz", base: T, edits: [dropped(line2Tax)] },
  // P2-4: a line without its 0015 TaxTotal takes the document's single rate (ADR-0010 §7)
  { name: "tevkifat-satir-vergisiz", base: W, edits: [dropped(lineTax("1000.00", "200.00", 20))] },
  {
    name: "belge-iskonto-satir-vergisiz",
    base: D,
    edits: [
      dropped(lineTax("300.00", "60.00", 20)),
      dropped(lineTax("33.33", "6.67", 20)),
      dropped(lineTax("87.50", "17.50", 20)),
    ],
  },
  { name: "tevkifat-kod-disi", base: W, edits: [code("TaxTypeCode", "606", "699")] },
  {
    name: "tevkifat-belirsiz",
    base: W,
    edits: [
      [
        "\t</cac:WithholdingTaxTotal>",
        `${withholdingSubtotal("\t\t", "140.00", 70, "613")}\t</cac:WithholdingTaxTotal>`,
      ],
    ],
  },
  {
    name: "tevkifat-tutarsiz",
    base: W,
    edits: [
      [
        "\t\t<cac:Item>\n\t\t\t<cbc:Name>Temizlik hizmeti",
        `\t\t<cac:WithholdingTaxTotal>\n\t\t\t<cbc:TaxAmount currencyID="TRY">140.00</cbc:TaxAmount>\n${withholdingSubtotal("\t\t\t", "140.00", 70, "613")}\t\t</cac:WithholdingTaxTotal>\n\t\t<cac:Item>\n\t\t\t<cbc:Name>Temizlik hizmeti`,
      ],
    ],
  },
  // Charge (AC15.7)
  { name: "ek-bedel-pozitif", base: T, edits: docCharge("50.00") },
  { name: "ek-bedel-sifir", base: T, edits: docCharge("0.00") },
  {
    name: "ek-bedel-satir",
    base: T,
    edits: [
      [
        '<cbc:LineExtensionAmount currencyID="TRY">1500.00</cbc:LineExtensionAmount>',
        `<cbc:LineExtensionAmount currencyID="TRY">1500.00</cbc:LineExtensionAmount>\n${charge("\t\t", "25.00").trimEnd()}`,
      ],
    ],
  },
  // Precision, rule (ii) (AC15.6)
  { name: "hassasiyet-fiyat", base: T, edits: [price2("45.5012")] },
  { name: "hassasiyet-miktar", base: T, edits: [qty2("3.0005")] },
  { name: "hassasiyet-sinirda", base: T, edits: [qty2("3.000"), price2("45.5000")] },
  {
    name: "hassasiyet-tutar",
    base: T,
    edits: [[">136.50</cbc:LineExtensionAmount>", ">136.505</cbc:LineExtensionAmount>"]],
  },
  // Parties (AC15.10, B5)
  {
    name: "alici-uyusmaz",
    base: T,
    edits: [[recipientId, recipientId.replace("1234567890", "9205121120")]],
  },
  {
    name: "alici-cift",
    base: T,
    edits: [[recipientId, `${recipientId}${partyId("TCKN", "12345678901", "\t\t\t")}`]],
  },
  {
    name: "alici-kimliksiz",
    base: T,
    edits: [[recipientId, recipientId.replace('"VKN">1234567890', '"MERSISNO">0123456789000015')]],
  },
  {
    name: "tedarikci-cift",
    base: T,
    edits: [
      [
        supplierId,
        supplierId.replace(
          "\n\t\t\t<cac:PartyName>",
          `${partyId("TCKN", "12345678901", "\t\t\t")}\n\t\t\t<cac:PartyName>`,
        ),
      ],
    ],
  },
  // Mapping errors (plan rev. 1 d)
  {
    name: "profil-tip-eksik",
    base: T,
    edits: [
      ["\t<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>\n", ""],
      ["\t<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>\n", ""],
    ],
  },
  // P2-2: an empty TaxTypeCode is a missing required field (ADR-0010 §5)
  {
    name: "vergi-kodu-bos",
    base: T,
    edits: [[headerTaxEnd, `${headerSubtotal("", "KDV")}${headerTaxEnd}`]],
  },
  { name: "tevkifat-kodu-bos", base: W, edits: [code("TaxTypeCode", "606", "")] },
  // Untrusted text bounds (E1): codes ≤ 64 characters of [A-Z0-9_], supplier name ≤ 256
  { name: "uzun-tip", base: T, edits: [code("InvoiceTypeCode", "SATIS", "A".repeat(10_240))] },
  { name: "tip-64", base: T, edits: [code("InvoiceTypeCode", "SATIS", "A".repeat(64))] },
  { name: "tip-karakter", base: T, edits: [code("InvoiceTypeCode", "SATIS", "SATİS")] },
  { name: "uzun-profil", base: T, edits: [code("ProfileID", "TEMELFATURA", "T".repeat(65))] },
  {
    name: "uzun-para-birimi",
    base: T,
    edits: [code("DocumentCurrencyCode", "TRY", "T".repeat(65))],
  },
  {
    name: "uzun-vergi-kodu",
    base: T,
    edits: [[headerTaxEnd, `${headerSubtotal("0".repeat(65), "UZUN")}${headerTaxEnd}`]],
  },
  { name: "uzun-tevkifat-kodu", base: W, edits: [code("TaxTypeCode", "606", "6".repeat(65))] },
  { name: "uzun-tedarikci-adi", base: T, edits: [supplierName("Ş".repeat(257))] },
  { name: "tedarikci-adi-256", base: T, edits: [supplierName("Ş".repeat(256))] },
  // AC16.3 (E6, P3): markup in the supplier name is text, never HTML.
  {
    name: "tedarikci-adi-html",
    base: T,
    edits: [supplierName("&lt;img src=x onerror=alert(1)&gt;")],
  },
  // AC16.1 (K16.1): cbc:UUID is the ETTN, mandatory, GUID format (Common:225-227)
  { name: "ettn-eksik", base: T, edits: [[`\t<cbc:UUID>${TEMEL_ETTN}</cbc:UUID>\n`, ""]] },
  { name: "ettn-bos", base: T, edits: [code("UUID", TEMEL_ETTN, "")] },
  {
    name: "ettn-bicim",
    base: T,
    edits: [code("UUID", TEMEL_ETTN, TEMEL_ETTN.replaceAll("-", ""))],
  },
  { name: "ettn-bosluklu", base: T, edits: [code("UUID", TEMEL_ETTN, ` ${TEMEL_ETTN} `)] },
  { name: "ettn-kucuk-harf", base: T, edits: [code("UUID", TEMEL_ETTN, TEMEL_ETTN.toLowerCase())] },
  // AC16.6: Slice 1–2 and Slice 10 gate scenarios written as e-Fatura (one gate, two sources)
  { name: "parite-satir-kdv-1", base: T, edits: [[line2Tax, lineTax("136.50", "13.66", 10)]] },
  { name: "parite-satir-kdv-2", base: T, edits: [[line2Tax, lineTax("136.50", "13.67", 10)]] },
  { name: "parite-net-2", base: T, edits: headerNet("1636.52", "1950.17") },
  { name: "parite-net-3", base: T, edits: headerNet("1636.53", "1950.18") },
  { name: "parite-brut-1", base: T, edits: [amount("TaxInclusiveAmount", "1950.15", "1950.16")] },
  { name: "parite-usd", base: T, edits: [code("DocumentCurrencyCode", "TRY", "USD")] },
  {
    name: "parite-kdv-18",
    base: T,
    edits: [[lineTax("1500.00", "300.00", 20), lineTax("1500.00", "300.00", 18)]],
  },
  { name: "parite-odenecek-1", base: W, edits: [amount("PayableAmount", "1020.00", "1020.01")] },
  {
    name: "parite-iskonto-kdv",
    base: D,
    edits: [
      [
        '\n\t\t<cbc:TaxAmount currencyID="TRY">82.17<',
        '\n\t\t<cbc:TaxAmount currencyID="TRY">82.27<',
      ],
      [
        '\t\t\t<cbc:TaxAmount currencyID="TRY">82.17<',
        '\t\t\t<cbc:TaxAmount currencyID="TRY">82.27<',
      ],
      amount("TaxInclusiveAmount", "493.00", "493.10"),
      amount("PayableAmount", "493.00", "493.10"),
    ],
  },
];

function applyOnce(text: string, [from, to]: Edit, label: string): string {
  const parts = text.split(from);
  if (parts.length !== 2)
    throw new Error(`${label}: edit must match once, matched ${parts.length - 1}`);
  return parts.join(to);
}

/** The variant's XML text: its base fixture with every edit applied once, in order. */
export function variantXml(variant: Variant): string {
  const base = readFileSync(join(EINVOICE_FIXTURES, variant.base), "utf8");
  return variant.edits.reduce((text, edit) => applyOnce(text, edit, variant.name), base);
}

const MIB = 1024 * 1024;
const encoder = new TextEncoder();

/**
 * Byte-level inputs (AC15.8, AC15.9) that cannot be committed as UTF-8 text files: every entry is
 * a 413/415 reject except `depth-32`, the accepted boundary of the depth limit.
 */
export function byteFixtures(): Record<string, Uint8Array> {
  const temel = readFileSync(join(EINVOICE_FIXTURES, T), "utf8");
  const utf16 = new Uint8Array(2 + temel.length * 2);
  utf16.set([0xff, 0xfe]);
  for (let i = 0; i < temel.length; i += 1) {
    utf16[2 + i * 2] = temel.charCodeAt(i) & 0xff;
    utf16[3 + i * 2] = temel.charCodeAt(i) >> 8;
  }
  const badUtf8 = encoder.encode(temel.replace("Ofis sandalyesi", "Ofis sandalyes\u0000"));
  badUtf8[badUtf8.indexOf(0)] = 0xff;
  const nest = (depth: number) =>
    `<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2">${"<a>".repeat(depth - 1)}${"</a>".repeat(depth - 1)}</Invoice>`;
  const oversize = new Uint8Array(5 * MIB + 1).fill(0x20);
  oversize.set(encoder.encode(temel));
  return {
    "utf-16le-bom": utf16,
    "invalid-utf8": badUtf8,
    zip: Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]),
    "depth-32": encoder.encode(nest(32)),
    "depth-33": encoder.encode(nest(33)),
    "size-5mib-plus-1": oversize,
  };
}
