/** AC6.4 demo-set rows: departments, the document specs and the invoice builder. */
export const DEPARTMENTS = [
  { name: "Operations", approverEmail: "approver@spendgate.local" },
  { name: "Facilities", approverEmail: "facilities-approver@spendgate.local" },
  { name: "Marketing", approverEmail: "marketing-approver@spendgate.local" },
  { name: "Engineering", approverEmail: "engineering-approver@spendgate.local" },
] as const;
export type Dept = (typeof DEPARTMENTS)[number]["name"];
export const TAX_IDS = [
  "1234567890",
  "4810023391",
  "7300456128",
  "12345678950",
  "9050117734",
  "3381902246",
];
export const PREFIX = "demo-set-";
export const HOUR = 3_600_000;

type Kind = "ok" | "vat" | "gross" | "usd" | "timeout" | "dup";
type Flow =
  | "none"
  | "reserve"
  | "reserveSoon"
  | "expire"
  | "approve"
  | "reject"
  | "reverse"
  | "discard"
  | "fix"
  | "fixApprove"
  | "fixStill";
/** [department, months back, kind, flow, line 1 TL, line 2 TL] */
type Spec = [Dept, 0 | 1 | 2, Kind, Flow, number, number];

// ~40 documents over four departments and three months (DESIGN §9, live review).
export const SET: Spec[] = [
  ["Operations", 0, "ok", "none", 12_400, 860],
  ["Operations", 0, "ok", "none", 3_150, 240],
  ["Facilities", 0, "ok", "none", 7_800, 1_120],
  ["Marketing", 0, "ok", "none", 4_600, 390], // no envelope → NO_ENVELOPE
  ["Engineering", 0, "ok", "none", 11_250, 2_300], // tight envelope → SHORT
  ["Operations", 1, "ok", "none", 2_250, 130],
  ["Operations", 0, "vat", "none", 9_600, 1_450],
  ["Facilities", 0, "vat", "none", 5_100, 720],
  ["Engineering", 1, "gross", "none", 14_700, 900],
  ["Operations", 0, "vat", "fixStill", 6_300, 410],
  ["Operations", 0, "dup", "none", 0, 0],
  ["Facilities", 1, "dup", "none", 0, 0],
  ["Operations", 0, "timeout", "none", 0, 0],
  ["Marketing", 0, "timeout", "none", 0, 0],
  ["Facilities", 0, "usd", "none", 2_000, 180],
  ["Engineering", 0, "usd", "none", 8_800, 600],
  ["Operations", 0, "vat", "fix", 4_350, 520],
  ["Operations", 0, "ok", "reserve", 18_900, 1_700],
  ["Facilities", 0, "ok", "reserve", 6_650, 340],
  ["Operations", 1, "ok", "reserve", 2_950, 210],
  ["Operations", 0, "ok", "reserveSoon", 10_050, 1_080],
  ["Facilities", 1, "ok", "reserve", 13_300, 990],
  ["Operations", 0, "ok", "expire", 5_550, 270],
  ["Marketing", 1, "ok", "expire", 7_200, 660],
  ["Operations", 1, "ok", "approve", 21_000, 1_900],
  ["Operations", 2, "ok", "approve", 8_450, 730],
  ["Facilities", 1, "ok", "approve", 3_700, 520],
  ["Facilities", 2, "ok", "approve", 16_250, 880],
  ["Marketing", 1, "ok", "approve", 9_900, 1_240],
  ["Marketing", 2, "ok", "approve", 5_250, 310],
  ["Engineering", 2, "ok", "approve", 24_500, 2_650],
  ["Operations", 1, "vat", "fixApprove", 7_650, 860],
  ["Engineering", 1, "vat", "fixApprove", 12_100, 1_370],
  ["Operations", 2, "ok", "reject", 4_400, 150],
  ["Engineering", 1, "ok", "reject", 19_750, 1_020],
  ["Facilities", 2, "ok", "reverse", 6_900, 440],
  ["Operations", 1, "ok", "reverse", 11_600, 1_310],
  ["Operations", 0, "ok", "discard", 1_850, 90],
  ["Marketing", 1, "usd", "discard", 3_300, 230],
  ["Engineering", 0, "timeout", "discard", 0, 0],
];

/** `YYYY-MM` of `now` in Europe/Istanbul, moved `back` months; day clamped to today in month 0. */
export function invoiceDate(now: Date, back: number, i: number): string {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" })
    .format(now)
    .split("-")
    .map(Number) as [number, number, number];
  const months = y * 12 + (m - 1) - back;
  const day = back === 0 ? Math.min(d, 1 + (i % 27)) : 1 + ((i * 7) % 28);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(months / 12)}-${pad((months % 12) + 1)}-${pad(day)}`;
}

/** Two lines at quantity 1: 20% VAT on line 1, 10% on line 2, every sum exact (M2–M3). */
export function invoice(
  no: string,
  taxId: string,
  date: string,
  p1Tl: number,
  p2Tl: number,
  kind: Kind,
) {
  const [n1, n2] = [p1Tl * 100, p2Tl * 100];
  const [v1, v2] = [n1 / 5, n2 / 10];
  const line = (description: string, net: number, rate: number, vat: number) => ({
    description,
    quantityMilli: 1_000,
    unitPriceMinor: net,
    discountMinor: 0,
    vatRate: rate,
    netMinor: net,
    vatMinor: vat,
    withholdingTenths: 0,
  });
  return {
    supplierTaxId: taxId,
    invoiceNo: no,
    invoiceDate: date,
    currency: kind === "usd" ? "USD" : "TRY",
    documentDiscountMinor: 0,
    netMinor: n1 + n2,
    vatMinor: v1 + v2,
    grossMinor: n1 + n2 + v1 + v2 + (kind === "gross" ? 100 : 0),
    withheldVatMinor: 0,
    payableMinor: n1 + n2 + v1 + v2 + (kind === "gross" ? 100 : 0),
    lines: [
      line("Hizmet bedeli", n1, 20, v1),
      line("Malzeme", n2, 10, v2 + (kind === "vat" ? 2 : 0)),
    ],
  };
}
