import { and, eq, sql } from "drizzle-orm";
import { periodOf } from "../domain/budget";
import { createApp } from "../server/app";
import { createBlobStore, defaultStorageRoot } from "../server/blob-store";
import { FakeLLMAdapter, type FakeScript } from "../server/llm/extractor";
import { createDb, databaseUrl } from "./client";
import { demoPdf } from "./demo-files";
import { budgetEnvelopes, departments } from "./schema";
import { credential } from "./seed-demo";
import { HOUR, invoice, invoiceDate, TAX_IDS } from "./seed-demo-rows";
import { assertDemoDatabase } from "./seed-demo-set";

/**
 * Slice 11 live check (spendgate_dev only): adds ONE new invoice and submits it with a clock 73
 * hours in the past, so its approval token is already overdue. Nothing existing is updated: the
 * department and the current-month envelope must already exist (`npm run db:seed:demo`), and the
 * rows are written through the real routes. The running API's worker then expires it on its own.
 */
const DEPARTMENT = "Operations";
const SUBMITTED_HOURS_AGO = 73;

async function main() {
  assertDemoDatabase(decodeURIComponent(new URL(databaseUrl()).pathname.slice(1)));
  const { db, close } = createDb();
  try {
    const [row] = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
    assertDemoDatabase(row?.name ?? "");

    const now = new Date();
    const date = invoiceDate(now, 0, 0);
    const [dept] = await db
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.name, DEPARTMENT));
    if (!dept) throw new Error(`department ${DEPARTMENT} missing: run npm run db:seed:demo first`);
    const [envelope] = await db
      .select({ id: budgetEnvelopes.id })
      .from(budgetEnvelopes)
      .where(
        and(eq(budgetEnvelopes.departmentId, dept.id), eq(budgetEnvelopes.period, periodOf(date))),
      );
    if (!envelope) {
      throw new Error(`no ${periodOf(date)} envelope for ${DEPARTMENT}: run npm run db:seed:demo`);
    }

    const stamp = now.getTime();
    const fileName = `live-check-expire-${stamp}.pdf`;
    const raw = invoice(`LIVE${stamp}`, TAX_IDS[0] as string, date, 100, 50, "ok");
    const scripts = new Map<string, FakeScript>([[fileName, { kind: "output", raw }]]);
    let clock = now;
    const blobs = createBlobStore(defaultStorageRoot(process.env, databaseUrl()));
    const app = createApp(db, new FakeLLMAdapter(scripts), () => clock, blobs);

    const login = await app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: credential("SEED_OPERATOR_EMAIL", "operator@spendgate.local"),
        password: credential("SEED_OPERATOR_PASSWORD", "change-me-operator"),
      }),
    });
    if (login.status !== 200) throw new Error(`operator login → ${login.status}`);
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

    const form = new FormData();
    form.set("departmentId", dept.id);
    form.set("file", new File([demoPdf(fileName)], fileName, { type: "application/pdf" }));
    const uploaded = await app.request("/documents", {
      method: "POST",
      body: form,
      headers: { cookie },
    });
    const doc = (await uploaded.json()) as { id?: string; status?: string };
    if (uploaded.status !== 201 || doc.status !== "EXTRACTED" || !doc.id) {
      throw new Error(`upload → ${uploaded.status} ${JSON.stringify(doc)}`);
    }

    clock = new Date(now.getTime() - SUBMITTED_HOURS_AGO * HOUR);
    const submitted = await app.request(`/documents/${doc.id}/submit`, {
      method: "POST",
      headers: { cookie },
    });
    if (submitted.status !== 200) {
      throw new Error(`submit → ${submitted.status} ${await submitted.text()}`);
    }
    const { approvalLink } = (await submitted.json()) as { approvalLink: string };

    console.log(`new RESERVED document ${doc.id} (${fileName}, invoice LIVE${stamp})`);
    console.log(`submitted at ${clock.toISOString()}; token expired at +72h, i.e. 1 hour ago`);
    console.log(`overdue link (expect 410 if opened before the worker runs): ${approvalLink}`);
    console.log("the running API's worker expires it within 60 s; its email is never sent");
  } finally {
    await close();
  }
}

await main();
