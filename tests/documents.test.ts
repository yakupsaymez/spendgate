import { eq, sql } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DocumentFields } from "../src/contracts/documents";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { auditEvents, departments, users } from "../src/db/schema";
import { seed } from "../src/db/seed";
import { createApp } from "../src/server/app";
import { FakeLLMAdapter, type FakeScript } from "../src/server/llm/extractor";
import { invoice, line, threeLineInvoice, twoLineInvoice } from "./fixtures";

const OPERATOR = { email: "operator@test.local", password: "operator-pass-123" };
const FINANCE = { email: "finance@test.local", password: "finance-pass-123" };

const scripts = new Map<string, FakeScript>();
let conn: ReturnType<typeof createDb>;
let client: ReturnType<typeof testClient<ReturnType<typeof createApp>>>;
let operatorCookie: string;
let financeCookie: string;
let operatorId: string;
let departmentId: string;
let otherDepartmentId: string;

type DocBody = {
  id: string;
  status: string;
  quarantineReason: string | null;
  manuallyCorrected: boolean;
  fields: DocumentFields | null;
  audit: { event: string; actorId: string | null; before: unknown; after: unknown }[];
};

async function loginCookie(creds: { email: string; password: string }): Promise<string> {
  const res = await client.auth.login.$post({ json: creds });
  return (res.headers.get("set-cookie") ?? "").split(";")[0] as string;
}

beforeAll(async () => {
  await runMigrations();
  conn = createDb();
  await conn.db.execute(sql`TRUNCATE sessions, users, departments, documents CASCADE`);
  await seed(conn.db, { operator: OPERATOR, finance: FINANCE });
  client = testClient(createApp(conn.db, new FakeLLMAdapter(scripts)));
  operatorCookie = await loginCookie(OPERATOR);
  financeCookie = await loginCookie(FINANCE);
  const [op] = await conn.db.select().from(users).where(eq(users.email, OPERATOR.email));
  const [dept] = await conn.db.select().from(departments).where(eq(departments.name, "Operations"));
  const [other] = await conn.db
    .insert(departments)
    .values({ name: "Facilities", approverEmail: "facilities-approver@test.local" })
    .returning();
  operatorId = op?.id as string;
  departmentId = dept?.id as string;
  otherDepartmentId = other?.id as string;
});

afterAll(async () => {
  await conn.close();
});

let seq = 0;
async function upload(script: FakeScript, cookie = operatorCookie) {
  seq += 1;
  const fileName = `invoice-${seq}.pdf`;
  scripts.set(fileName, script);
  const file = new File(["%PDF-fake"], fileName, { type: "application/pdf" });
  return client.documents.$post({ form: { departmentId, file } }, { headers: { cookie } });
}

async function uploadOk(script: FakeScript): Promise<DocBody> {
  const res = await upload(script);
  expect(res.status).toBe(201);
  return (await res.json()) as unknown as DocBody;
}

const output = (raw: unknown): FakeScript => ({ kind: "output", raw });

async function detail(id: string): Promise<DocBody> {
  const res = await client.documents[":id"].$get(
    { param: { id } },
    { headers: { cookie: operatorCookie } },
  );
  expect(res.status).toBe(200);
  return (await res.json()) as unknown as DocBody;
}

const correct = (id: string, json: DocumentFields, cookie = operatorCookie) =>
  client.documents[":id"].correct.$post({ param: { id }, json }, { headers: { cookie } });

const discard = (id: string, cookie = operatorCookie) =>
  client.documents[":id"].discard.$post({ param: { id } }, { headers: { cookie } });

describe("Slice 1 — ingestion + arithmetic gate", () => {
  it("AC1.1 consistent 2-line invoice becomes EXTRACTED with header net as the base amount", async () => {
    const doc = await uploadOk(output(twoLineInvoice()));
    expect(doc.status).toBe("EXTRACTED");
    expect(doc.quarantineReason).toBeNull();
    expect(doc.manuallyCorrected).toBe(false);
    // Line nets sum to 350 000; the header's 350 001 is authoritative.
    expect(doc.fields?.netMinor).toBe(350_001);
    expect(doc.audit.map((a) => a.event)).toEqual(["EXTRACTED"]);
    expect(doc.audit[0]?.actorId).toBeNull();
  });

  it("AC1.2 line VAT read 1 kuruş off is EXTRACTED", async () => {
    expect((await uploadOk(output(twoLineInvoice(5_001)))).status).toBe("EXTRACTED");
  });

  it("AC1.3 line VAT read 2 kuruş off is QUARANTINED (ARITHMETIC_MISMATCH)", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    expect(doc).toMatchObject({ status: "QUARANTINED", quarantineReason: "ARITHMETIC_MISMATCH" });
    expect(doc.audit.map((a) => a.event)).toEqual(["QUARANTINED"]);
  });

  it("AC1.4 3-line sum vs header net: 3 kuruş passes, 4 kuruş is ARITHMETIC_MISMATCH", async () => {
    expect((await uploadOk(output(threeLineInvoice(3)))).status).toBe("EXTRACTED");
    expect(await uploadOk(output(threeLineInvoice(4)))).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "ARITHMETIC_MISMATCH",
    });
  });

  it("AC1.5 header net + VAT off from gross by 1 kuruş is ARITHMETIC_MISMATCH", async () => {
    const inv = twoLineInvoice();
    expect(await uploadOk(output({ ...inv, grossMinor: inv.grossMinor + 1 }))).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "ARITHMETIC_MISMATCH",
    });
  });

  it("AC1.6 timeout and schema-invalid output are QUARANTINED (PARSE_FAILED)", async () => {
    const timeout = await uploadOk({ kind: "fail", reason: "TIMEOUT" });
    expect(timeout).toMatchObject({ status: "QUARANTINED", quarantineReason: "PARSE_FAILED" });
    expect(timeout.fields).toBeNull();

    const { lines: _lines, ...noLines } = twoLineInvoice();
    // Values Zod could accept but PostgreSQL rejects must still end in PARSE_FAILED, never UPLOADED.
    const pgHostile = [
      { ...twoLineInvoice(), invoiceDate: "0000-01-01" },
      { ...twoLineInvoice(), invoiceNo: "A\u0000B" },
    ];
    for (const raw of [noLines, { ...twoLineInvoice(), netMinor: 1.5 }, "x", null, ...pgHostile]) {
      expect(await uploadOk(output(raw))).toMatchObject({
        status: "QUARANTINED",
        quarantineReason: "PARSE_FAILED",
      });
    }
  });

  it("AC1.7 USD currency or a withholding line is QUARANTINED (UNSUPPORTED_CONTENT)", async () => {
    expect(await uploadOk(output({ ...twoLineInvoice(), currency: "USD" }))).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "UNSUPPORTED_CONTENT",
    });
    const withholding = invoice([line({ withholding: true })], {
      netMinor: 100_000,
      vatMinor: 20_000,
      grossMinor: 120_000,
    });
    expect(await uploadOk(output(withholding))).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "UNSUPPORTED_CONTENT",
    });
  });

  it("AC1.8 OPERATOR correction is audited per field, revalidated and marks manually_corrected", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    const fields = doc.fields as DocumentFields;
    const fixed = {
      ...fields,
      lines: fields.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: 5_000 } : l)),
    };

    const res = await correct(doc.id, fixed);
    expect(res.status).toBe(200);
    const after = (await res.json()) as unknown as DocBody;
    expect(after).toMatchObject({
      status: "EXTRACTED",
      quarantineReason: null,
      manuallyCorrected: true,
    });
    const corrections = after.audit.filter((a) => a.event === "FIELD_CORRECTED");
    expect(corrections).toMatchObject([
      {
        event: "FIELD_CORRECTED",
        actorId: operatorId,
        before: { field: "lines.1.vatMinor", value: 5_002 },
        after: { field: "lines.1.vatMinor", value: 5_000 },
      },
    ]);
    expect(after.audit.map((a) => a.event)).toEqual([
      "QUARANTINED",
      "FIELD_CORRECTED",
      "EXTRACTED",
    ]);
    expect((await detail(doc.id)).status).toBe("EXTRACTED");
  });

  it("correction that still fails arithmetic stays QUARANTINED with audit and no manual flag", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    const fields = doc.fields as DocumentFields;
    const res = await correct(doc.id, { ...fields, grossMinor: fields.grossMinor + 1 });
    expect(res.status).toBe(200);
    const after = (await res.json()) as unknown as DocBody;
    expect(after).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "ARITHMETIC_MISMATCH",
      manuallyCorrected: false,
    });
    expect(after.audit.map((a) => a.event)).toEqual([
      "QUARANTINED",
      "FIELD_CORRECTED",
      "QUARANTINED",
    ]);
  });

  it("correction with an unsupported VAT rate is rejected with 400", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    const fields = doc.fields as DocumentFields;
    const bad = { ...fields, lines: fields.lines.map((l) => ({ ...l, vatRate: 18 })) };
    expect((await correct(doc.id, bad)).status).toBe(400);
  });

  it("AC1.9 PARSE_FAILED / UNSUPPORTED_CONTENT cannot be corrected (409) but can be DISCARDED", async () => {
    const parseFailed = await uploadOk({ kind: "fail", reason: "TIMEOUT" });
    const unsupported = await uploadOk(output({ ...twoLineInvoice(), currency: "USD" }));
    const anyFields = { ...twoLineInvoice(), departmentId } as unknown as DocumentFields;

    expect((await correct(parseFailed.id, anyFields)).status).toBe(409);
    expect((await correct(unsupported.id, anyFields)).status).toBe(409);

    for (const doc of [parseFailed, unsupported]) {
      const res = await discard(doc.id);
      expect(res.status).toBe(200);
      const after = (await res.json()) as unknown as DocBody;
      expect(after.status).toBe("DISCARDED");
      expect(after.audit.at(-1)).toMatchObject({ event: "DISCARDED", actorId: operatorId });
    }
    expect((await discard(parseFailed.id)).status).toBe(409);
  });

  it("AC1.7 unsupported VAT rate (18%) or document-level discount is UNSUPPORTED_CONTENT, not PARSE_FAILED", async () => {
    const rate18 = invoice([line({ vatRate: 18, vatMinor: 18_000 })], {
      netMinor: 100_000,
      vatMinor: 18_000,
      grossMinor: 118_000,
    });
    const docDiscount = { ...twoLineInvoice(), documentDiscountMinor: 1_000 };
    for (const raw of [rate18, docDiscount]) {
      expect(await uploadOk(output(raw))).toMatchObject({
        status: "QUARANTINED",
        quarantineReason: "UNSUPPORTED_CONTENT",
      });
    }
  });

  it("E1 correction can change department and line fields, each audited separately", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    const fields = doc.fields as DocumentFields;
    const res = await correct(doc.id, {
      ...fields,
      departmentId: otherDepartmentId,
      lines: fields.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: 5_000 } : l)),
    });
    expect(res.status).toBe(200);
    const after = (await res.json()) as unknown as DocBody;
    expect(after.status).toBe("EXTRACTED");
    expect(after.fields?.departmentId).toBe(otherDepartmentId);
    const changed = after.audit
      .filter((a) => a.event === "FIELD_CORRECTED")
      .map((a) => [a.before, a.after]);
    expect(changed).toEqual([
      [
        { field: "departmentId", value: departmentId },
        { field: "departmentId", value: otherDepartmentId },
      ],
      [
        { field: "lines.1.vatMinor", value: 5_002 },
        { field: "lines.1.vatMinor", value: 5_000 },
      ],
    ]);
  });

  it("correction to an unknown department is 422 and writes nothing", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    const fields = doc.fields as DocumentFields;
    const res = await correct(doc.id, { ...fields, departmentId: crypto.randomUUID() });
    expect(res.status).toBe(422);
    expect((await detail(doc.id)).audit.map((a) => a.event)).toEqual(["QUARANTINED"]);
  });

  it("no-op correction revalidates without FIELD_CORRECTED and keeps the state", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    const res = await correct(doc.id, doc.fields as DocumentFields);
    expect(res.status).toBe(200);
    const after = (await res.json()) as unknown as DocBody;
    expect(after).toMatchObject({
      status: "QUARANTINED",
      quarantineReason: "ARITHMETIC_MISMATCH",
      manuallyCorrected: false,
    });
    expect(after.audit.map((a) => a.event)).toEqual(["QUARANTINED", "QUARANTINED"]);
  });

  it("DB rejects an EXTRACTED document without header amounts (CHECK)", async () => {
    const doc = await uploadOk(output(twoLineInvoice()));
    await expect(
      conn.db.execute(sql`UPDATE documents SET net_minor = NULL WHERE id = ${doc.id}`),
    ).rejects.toThrow();
  });

  it("AC1.10 EXTRACTED document fields are frozen (409)", async () => {
    const doc = await uploadOk(output(twoLineInvoice()));
    expect((await correct(doc.id, doc.fields as DocumentFields)).status).toBe(409);
  });

  it("AC1.11 FINANCE cannot upload (403) and unauthenticated upload is 401", async () => {
    expect((await upload(output(twoLineInvoice()), financeCookie)).status).toBe(403);
    expect((await upload(output(twoLineInvoice()), "")).status).toBe(401);
  });

  it("FINANCE cannot correct or discard (403)", async () => {
    const doc = await uploadOk(output(twoLineInvoice(5_002)));
    const c = await correct(doc.id, doc.fields as DocumentFields, financeCookie);
    const d = await discard(doc.id, financeCookie);
    expect([c.status, d.status]).toEqual([403, 403]);
  });

  it("audit_events is append-only at the DB level", async () => {
    await uploadOk(output(twoLineInvoice()));
    await expect(conn.db.update(auditEvents).set({ event: "DISCARDED" })).rejects.toThrow();
    await expect(conn.db.delete(auditEvents)).rejects.toThrow();
  });

  it("documents are listed newest first", async () => {
    const doc = await uploadOk(output(twoLineInvoice()));
    const res = await client.documents.$get(undefined, { headers: { cookie: financeCookie } });
    expect(res.status).toBe(200);
    const list = (await res.json()) as unknown as { id: string }[];
    expect(list[0]?.id).toBe(doc.id);
  });
});
