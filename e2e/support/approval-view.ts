// The approver's page without a server behind it: the documents of the Onaycı boards as the answer
// of GET /approvals/:token. For the states a real document reaches slowly or never (a cut network,
// 71 hours, a KamuSM seal); the real path is in approval, approver-invoice and einvoice-* specs.
import type { ApprovalView } from "../../src/client/api";
import type { Page, Route } from "./test";

export const NO_ANSWER = "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin.";
export const TOO_MANY =
  "Kısa sürede çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin.";
export const EXPIRED = "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin.";

export const LINK = `/approve/${"x".repeat(43)}`;
/** The opening request itself, for a test that answers it by hand. */
export const VIEW_REQUEST = "**/approvals/*";
/** Both decisions: `POST /approvals/:token/approve` and `…/reject`. */
export const DECISION_REQUEST = /\/approvals\/[^/]+\/(?:approve|reject)$/;

/** The boards' moment, 17.12.2026 16:41 in Istanbul: the short dates must not depend on the year. */
export const NOW = new Date("2026-12-17T13:41:00.000Z");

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

export const region = (page: Page, lang: "tr" | "en" = "tr") =>
  page.getByRole("region", { name: lang === "tr" ? "Fatura onayı" : "Invoice approval" });
export const button = (page: Page, name: string) =>
  region(page).getByRole("button", { name, exact: true });
export const heading = (page: Page, name: string) =>
  region(page).getByRole("heading", { level: 1, name });
/** The question asked in place of the buttons. */
export const confirm = (page: Page) => page.getByRole("alertdialog");
export const says = (page: Page, text: string) =>
  region(page).getByRole("alert").filter({ hasText: text });

/** A request held until the test lets it go. */
export function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** A decision the server recorded at 16:47 in Istanbul; the browser's clock says 16:41 (NOW). */
export const recorded = (status: "POSTED" | "REJECTED") => (route: Route) =>
  route.fulfill({ json: { status, decidedAt: "2026-12-17T13:47:00.000Z" } });
export const refused = (status: number, error: string) => (route: Route) =>
  route.fulfill({ status, json: { error } });

/**
 * Answers the page's opening request with `view` at `NOW`; a later call replaces the answer. A test
 * that lets the time pass installs the clock itself and says so: a fixed time would not move.
 * Returns once the document is on the page: `goto` alone ends before the opening request is sent,
 * and a route the test adds next would answer it.
 */
export async function openStub(page: Page, view: ApprovalView, clock: "fixed" | "own" = "fixed") {
  if (clock === "fixed") await page.clock.setFixedTime(NOW);
  await page.unroute(VIEW_REQUEST);
  await page.route(VIEW_REQUEST, (route) => route.fulfill({ json: view }));
  await page.goto(LINK);
  await page.locator(".sv-ap-top h1").waitFor();
}
