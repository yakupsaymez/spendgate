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
import {
  DEPARTMENTS,
  type Dept,
  HOUR,
  invoice,
  invoiceDate,
  PREFIX,
  SET,
  TAX_IDS,
} from "./seed-demo-rows";

/** AC6.4: the rich set is for live review on spendgate_dev only, never test or production. */
export function assertDemoDatabase(name: string): void {
  if (name !== "spendgate_dev") throw new Error(`demo set only runs on spendgate_dev, not ${name}`);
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
      documentDiscountMinor: r.documentDiscountMinor,
      netMinor: r.netMinor,
      vatMinor: r.vatMinor,
      grossMinor: r.grossMinor,
      withheldVatMinor: r.withheldVatMinor,
      payableMinor: r.payableMinor,
      lines: r.lines.map((l, n) => (n === 1 ? { ...l, vatMinor: l.vatMinor - vatFix } : l)),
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
