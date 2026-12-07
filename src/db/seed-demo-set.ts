import { inArray, like } from "drizzle-orm";
import type { DocumentFields } from "../contracts/documents";
import { createApp } from "../server/app";
import type { BlobStore } from "../server/blob-store";
import { FakeLLMAdapter, type FakeScript } from "../server/llm/extractor";
import { expireDueReservations } from "../server/sla-store";
import type { Db } from "./client";
import { demoPdf } from "./demo-files";
import { departments, documents } from "./schema";
import type { SeedCredentials } from "./seed";

/** AC6.4: the rich set is for live review on spendgate_dev only, never test or production. */
export function assertDemoDatabase(name: string): void {
  if (name !== "spendgate_dev") throw new Error(`demo set only runs on spendgate_dev, not ${name}`);
}

const DEPARTMENTS = [
  { name: "Operations", approverEmail: "approver@spendgate.local" },
  { name: "Facilities", approverEmail: "facilities-approver@spendgate.local" },
  { name: "Marketing", approverEmail: "marketing-approver@spendgate.local" },
  { name: "Engineering", approverEmail: "engineering-approver@spendgate.local" },
] as const;
type Dept = (typeof DEPARTMENTS)[number]["name"];
const TAX_IDS = [
  "1234567890",
  "4810023391",
  "7300456128",
  "12345678950",
  "9050117734",
  "3381902246",
];
const PREFIX = "demo-set-";
const HOUR = 3_600_000;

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
const SET: Spec[] = [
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
function invoiceDate(now: Date, back: number, i: number): string {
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
function invoice(no: string, taxId: string, date: string, p1Tl: number, p2Tl: number, kind: Kind) {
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
    withholding: false,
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
    lines: [
      line("Hizmet bedeli", n1, 20, v1),
      line("Malzeme", n2, 10, v2 + (kind === "vat" ? 2 : 0)),
    ],
  };
}

type Raw = ReturnType<typeof invoice>;

/**
 * AC6.4 / A7: about forty documents in every state, driven through the real HTTP routes with a
 * fake extractor and an injected clock, so each one passed the same gate and stores as in use.
 * Idempotent: once any demo-set document exists, the run adds nothing.
 */
export async function runDemoSeed(
  db: Db,
  creds: SeedCredentials,
  now: Date,
  blobs: BlobStore,
): Promise<void> {
  const [already] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(like(documents.fileName, `${PREFIX}%`))
    .limit(1);
  if (already) return;
  await db
    .insert(departments)
    .values([...DEPARTMENTS])
    .onConflictDoNothing({
      target: departments.name,
    });
  const depts = new Map(
    (
      await db
        .select({ id: departments.id, name: departments.name })
        .from(departments)
        .where(
          inArray(
            departments.name,
            DEPARTMENTS.map((d) => d.name),
          ),
        )
    ).map((d) => [d.name, d.id]),
  );

  // Every invoice the fake extractor will "read", keyed by file name.
  const raws = new Map<string, Raw>();
  const scripts = new Map<string, FakeScript>();
  const files = SET.map(([dept, back, kind, , p1, p2], i) => {
    const file = `${PREFIX}${String(i + 1).padStart(2, "0")}-${dept.toLowerCase()}.pdf`;
    const date = invoiceDate(now, back, i);
    const no = `SG${date.slice(0, 7).replace("-", "")}${String(i + 1).padStart(4, "0")}`;
    if (kind === "timeout") {
      scripts.set(file, { kind: "fail", reason: "TIMEOUT" });
    } else {
      const raw = invoice(no, TAX_IDS[i % TAX_IDS.length] as string, date, p1, p2, kind);
      raws.set(file, raw);
      scripts.set(file, { kind: "output", raw });
    }
    return file;
  });
  // A duplicate re-reads an approved (live) invoice with different formatting (D1).
  const holders = [...SET.keys()].filter((i) => SET[i]?.[3] === "approve");
  for (const [n, i] of [...SET.keys()].filter((i) => SET[i]?.[2] === "dup").entries()) {
    const holder = raws.get(files[holders[n] ?? -1] ?? "");
    if (!holder) throw new Error("every duplicate needs an approved holder");
    const raw = { ...holder, invoiceNo: holder.invoiceNo.toLowerCase().replace(/^sg/, "sg-") };
    raws.set(files[i] as string, raw);
    scripts.set(files[i] as string, { kind: "output", raw });
  }

  let clock = now;
  const app = createApp(db, new FakeLLMAdapter(scripts), () => clock, blobs);
  const request = async (path: string, init: RequestInit & { cookie?: string }) => {
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set("cookie", init.cookie);
    const res = await app.request(path, { ...init, headers });
    if (!res.ok) throw new Error(`${init.method} ${path} → ${res.status} ${await res.text()}`);
    return res;
  };
  const json = (
    method: string,
    cookie: string | undefined,
    body: unknown,
  ): RequestInit & { cookie?: string } => ({
    method,
    cookie,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const login = async (c: { email: string; password: string }) =>
    (
      (await request("/auth/login", json("POST", undefined, c))).headers.get("set-cookie") ?? ""
    ).split(";")[0];
  const operator = await login(creds.operator);
  const finance = await login(creds.finance);

  // Envelopes: three months for everyone, except Marketing now (none) and Engineering now (tight).
  for (const back of [2, 1, 0] as const) {
    const period = invoiceDate(now, back, 0).slice(0, 7);
    for (const d of DEPARTMENTS) {
      if (back === 0 && d.name === "Marketing") continue;
      const limitMinor =
        back === 0 && d.name === "Engineering"
          ? 900_000
          : [20_000_000, 25_000_000, 30_000_000][back];
      await request(
        "/envelopes",
        json("PUT", finance, { departmentId: depts.get(d.name), period, limitMinor }),
      );
    }
  }

  const ids: string[] = [];
  const upload = async (i: number) => {
    const form = new FormData();
    form.set("departmentId", depts.get(SET[i]?.[0] as Dept) as string);
    form.set(
      "file",
      // Slice 9: each demo invoice is its own real PDF, so no two share a stored file.
      new File([demoPdf(files[i] as string)], files[i] as string, { type: "application/pdf" }),
    );
    const doc = (await (
      await request("/documents", { method: "POST", body: form, cookie: operator })
    ).json()) as {
      id: string;
    };
    ids[i] = doc.id;
  };
  // Holders first, so every duplicate finds its live key.
  for (const i of SET.keys()) if (SET[i]?.[2] !== "dup") await upload(i);

  const fields = (i: number, vatFix: number): DocumentFields => {
    const r = raws.get(files[i] as string) as Raw;
    return {
      departmentId: depts.get(SET[i]?.[0] as Dept) as string,
      supplierTaxId: r.supplierTaxId,
      invoiceNo: r.invoiceNo,
      invoiceDate: r.invoiceDate,
      netMinor: r.netMinor,
      vatMinor: r.vatMinor,
      grossMinor: r.grossMinor,
      lines: r.lines.map(({ withholding: _, ...l }, n) =>
        n === 1 ? { ...l, vatMinor: l.vatMinor - vatFix } : l,
      ),
    };
  };
  const submit = async (i: number, hoursAgo: number) => {
    clock = new Date(now.getTime() - hoursAgo * HOUR);
    const res = await request(`/documents/${ids[i]}/submit`, { method: "POST", cookie: operator });
    return ((await res.json()) as { approvalLink: string }).approvalLink;
  };
  const decide = async (link: string, decision: "approve" | "reject", hoursAgo: number) => {
    clock = new Date(now.getTime() - hoursAgo * HOUR);
    await request(`/approvals/${link.split("/").at(-1)}/${decision}`, { method: "POST" });
  };

  for (const [i, [, , , flow]] of SET.entries()) {
    if (flow === "fix" || flow === "fixApprove") {
      await request(`/documents/${ids[i]}/correct`, json("POST", operator, fields(i, 2)));
    }
    if (flow === "fixStill") {
      await request(`/documents/${ids[i]}/correct`, json("POST", operator, fields(i, -1)));
    }
    if (flow === "reserve") await submit(i, 2 + (i % 30));
    if (flow === "reserveSoon") await submit(i, 68);
    if (flow === "expire") await submit(i, 80);
    if (flow === "approve" || flow === "fixApprove")
      await decide(await submit(i, 40), "approve", 39);
    if (flow === "reject") await decide(await submit(i, 30), "reject", 29);
    if (flow === "reverse") {
      await decide(await submit(i, 60), "approve", 59);
      await request(
        `/documents/${ids[i]}/reverse`,
        json("POST", finance, { reason: "Yanlış dönem; yeniden kesilecek" }),
      );
    }
    if (flow === "discard")
      await request(`/documents/${ids[i]}/discard`, { method: "POST", cookie: operator });
  }
  for (const i of SET.keys()) if (SET[i]?.[2] === "dup") await upload(i);
  clock = now;
  await expireDueReservations(db, now);
}
