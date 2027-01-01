// The documents of the Onaycı boards, as the answer of GET /approvals/:token.
import type { ApprovalView } from "../../src/client/api";

const line = (
  description: string,
  quantity: number,
  unitPriceMinor: number,
  more: Partial<ApprovalView["lines"][number]> = {},
): ApprovalView["lines"][number] => {
  const netMinor = quantity * unitPriceMinor - (more.discountMinor ?? 0);
  return {
    description,
    quantityMilli: quantity * 1000,
    unitPriceMinor,
    discountMinor: 0,
    vatRate: 20,
    withholdingTenths: 0,
    netMinor,
    vatMinor: Number(BigInt(netMinor) / 5n),
    ...more,
  };
};

/** Onayci: a commercial e-Fatura with a KamuSM seal, under 12 hours left, long supplier name. */
export const KIT: ApprovalView = {
  documentId: "00000000-0000-4000-8000-000000000027",
  file: { mime: "application/xml", sizeBytes: 9_100, sha256: "0".repeat(64), purged: false },
  fileName: "KIT2026000000039.xml",
  departmentName: "Tesis ve İdari İşler",
  departmentArchived: false,
  supplierTaxId: "5230917468",
  invoiceNo: "KIT2026000000039",
  invoiceDate: "2026-12-14",
  netMinor: 14_356_045,
  vatMinor: 2_871_209,
  grossMinor: 17_227_254,
  documentDiscountMinor: 0,
  withheldVatMinor: 0,
  payableMinor: 17_227_254,
  manuallyCorrected: false,
  source: "EINVOICE_XML",
  einvoiceProfile: "TICARIFATURA",
  einvoiceType: "SATIS",
  supplierName:
    "Karadeniz İnşaat Taahhüt Mühendislik Müşavirlik Sanayi ve Dış Ticaret Limited Şirketi",
  ettn: "7c1e5a90-4b2d-4f38-9a67-d2b81f03c6e4",
  signature: {
    status: "VALID",
    trust: "PRODUCTION",
    signerName: "Karadeniz İnşaat Taahhüt Mühendislik Müşavirlik San. ve Dış Tic. Ltd. Şti.",
    signerId: "5230917468",
  },
  approverRole: "PRIMARY",
  period: "2026-12",
  submittedAt: "2026-12-14T18:53:00.000Z",
  gatePassedAt: "2026-12-14T18:47:00.000Z",
  expiresAt: "2026-12-17T18:53:00.000Z",
  lines: [
    line("Çatı su yalıtımı yenileme, B blok", 1240, 9_500),
    line("İskele kurulum ve söküm", 1, 2_150_000),
    line("Moloz nakli ve bertaraf", 3, 142_015),
  ],
  corrections: [],
};

type Correction = ApprovalView["corrections"][number];
const correction = (
  id: number,
  field: string,
  before: Correction["before"],
  after: Correction["after"],
  department: Correction["department"] = null,
): Correction => ({
  id,
  field,
  before,
  after,
  department,
  actorRole: "OPERATOR",
  at: "2026-12-16T06:31:00.000Z",
});

const PDF: Partial<ApprovalView> = {
  source: "LLM",
  einvoiceProfile: null,
  einvoiceType: null,
  ettn: null,
  signature: null,
  // The reader takes no supplier name from a PDF today: the heading is the invoice number.
  supplierName: null,
};

/** OnayciDuzeltmeGenis: a PDF with three corrected fields. */
export const TGS: ApprovalView = {
  ...KIT,
  ...PDF,
  file: { mime: "application/pdf", sizeBytes: 245_760, sha256: "1".repeat(64), purged: false },
  fileName: "TGS2026000000618.pdf",
  departmentName: "Pazarlama",
  supplierTaxId: "8520419763",
  invoiceNo: "TGS2026000000618",
  invoiceDate: "2026-12-15",
  netMinor: 6_712_000,
  vatMinor: 1_342_400,
  grossMinor: 8_054_400,
  payableMinor: 8_054_400,
  manuallyCorrected: true,
  submittedAt: "2026-12-16T06:33:00.000Z",
  gatePassedAt: "2026-12-16T06:31:00.000Z",
  expiresAt: "2026-12-19T06:33:00.000Z",
  lines: [
    line("Güvenlik kamerası, iç mekân", 12, 346_000),
    line("Montaj ve devreye alma", 16, 160_000),
  ],
  corrections: [
    correction(1, "invoiceDate", "2026-11-15", "2026-12-15"),
    correction(2, "departmentId", null, null, {
      before: { name: "İnsan Kaynakları", archived: false },
      after: { name: "Pazarlama", archived: false },
    }),
    correction(3, "lines.1.vatMinor", 521_000, 512_000),
  ],
};

/** OnayciTevkifat: an archived department, a document discount and a withheld line. */
export const PKT: ApprovalView = {
  ...TGS,
  file: { mime: "application/pdf", sizeBytes: 190_464, sha256: "2".repeat(64), purged: false },
  fileName: "PKT2026000000274.pdf",
  departmentName: "Satın Alma",
  departmentArchived: true,
  supplierTaxId: "7140396285",
  invoiceNo: "PKT2026000000274",
  netMinor: 9_500_000,
  vatMinor: 1_900_000,
  grossMinor: 11_400_000,
  documentDiscountMinor: 500_000,
  withheldVatMinor: 1_368_000,
  payableMinor: 10_032_000,
  manuallyCorrected: false,
  submittedAt: "2026-12-16T12:20:00.000Z",
  gatePassedAt: "2026-12-16T12:12:00.000Z",
  expiresAt: "2026-12-19T12:20:00.000Z",
  lines: [
    line("Temizlik hizmeti", 1, 8_000_000, { withholdingTenths: 9 }),
    line("Sarf malzemesi", 200, 10_000),
  ],
  corrections: [],
};

/** BHY 14: a PDF from a person: no supplier name, a masked TCKN. */
export const SRB: ApprovalView = {
  ...PKT,
  file: { mime: "application/pdf", sizeBytes: 98_304, sha256: "3".repeat(64), purged: false },
  fileName: "SRB2026000000057.pdf",
  departmentName: "Bilgi Teknolojileri",
  departmentArchived: false,
  supplierTaxId: "274******18",
  invoiceNo: "SRB2026000000057",
  netMinor: 3_400_000,
  vatMinor: 680_000,
  grossMinor: 4_080_000,
  documentDiscountMinor: 0,
  withheldVatMinor: 0,
  payableMinor: 4_080_000,
  submittedAt: "2026-12-16T07:12:00.000Z",
  gatePassedAt: "2026-12-16T07:04:00.000Z",
  expiresAt: "2026-12-19T07:12:00.000Z",
  lines: [line("Yazılım danışmanlığı", 5, 680_000)],
};

/** BHY 12: a document from before file storage; it has a name and items, but no file. */
export const GAD: ApprovalView = {
  ...SRB,
  file: null,
  fileName: "GAD2026000017935.pdf",
  departmentName: "Operasyon",
  supplierName: "Güneydoğu Akaryakıt Dağıtım ve Pazarlama Anonim Şirketi",
  supplierTaxId: "4210695873",
  invoiceNo: "GAD2026000017935",
  invoiceDate: "2026-12-14",
  netMinor: 18_694_000,
  vatMinor: 3_738_800,
  grossMinor: 22_432_800,
  payableMinor: 22_432_800,
  submittedAt: "2026-12-15T13:08:00.000Z",
  gatePassedAt: "2026-12-15T13:02:00.000Z",
  expiresAt: "2026-12-18T13:08:00.000Z",
  lines: [line("Motorin", 4000, 4_250), line("Dağıtım ve nakliye", 1, 1_694_000)],
};

/** The same invoice as TGS, but photographed. */
export const PNG: ApprovalView = {
  ...TGS,
  file: { mime: "image/png", sizeBytes: 1_572_864, sha256: "4".repeat(64), purged: false },
  fileName: "TGS2026000000618.png",
};
