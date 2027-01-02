import { describe, expect, it } from "vitest";
import { persistExtraction } from "../src/server/document-store";
import { expireDueReservations } from "../src/server/sla-store";
import { twoLineInvoice } from "./fixtures";
import { type DocBody, output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const PERIOD = "2026-11";
const DAY = 24 * 60 * 60 * 1000;
const as = (cookie: string) => ({ headers: { cookie } });
const fin = () => as(h.financeCookie);
const op = () => as(h.operatorCookie);

const archive = (id: string) =>
  h.client.admin.departments[":id"].archive.$post({ param: { id } }, fin());
/** What an edit form opened right now would send as `expected` (AC37.1). */
async function opened(id: string) {
  const list = await (await h.client.admin.departments.$get(undefined, fin())).json();
  const row = list.find((d) => d.id === id);
  if (!row) throw new Error(`no department ${id}`);
  const { name, approverEmail, backupApproverEmail } = row;
  return { name, approverEmail, backupApproverEmail };
}
const update = async (
  id: string,
  json: { name: string; approverEmail: string; backupApproverEmail?: string | null },
) =>
  h.client.admin.departments[":id"].$put(
    { param: { id }, json: { ...json, expected: await opened(id) } },
    fin(),
  );
const createDept = (json: { name: string; approverEmail: string }) =>
  h.client.admin.departments.$post({ json }, fin());

/** Fixes the read VAT of line B so the arithmetic gate passes, optionally moving the department. */
function fixed(doc: DocBody, departmentId = doc.fields?.departmentId as string) {
  const fields = structuredClone(doc.fields);
  if (!fields) throw new Error("no fields");
  (fields.lines[1] as { vatMinor: number }).vatMinor = 5_000;
  return { ...fields, departmentId };
}

async function reserved(): Promise<{ id: string; token: string }> {
  const doc = await s.uploadOk(output(twoLineInvoice()));
  return { id: doc.id, token: await s.submitOk(doc.id) };
}

describe("department management", () => {
  it("creates, normalizes, refuses case-variant duplicates and renames", async () => {
    const res = await createDept({ name: "  Logistics  Hub ", approverEmail: "Hub@Test.local" });
    expect(res.status).toBe(201);
    const d = (await res.json()) as { id: string; name: string; approverEmail: string };
    expect(d).toMatchObject({ name: "Logistics Hub", approverEmail: "hub@test.local" });

    for (const name of ["logistics hub", "OPERATIONS"]) {
      const dup = await createDept({ name, approverEmail: "x@test.local" });
      expect(dup.status).toBe(409);
      expect(await dup.json()).toEqual({ error: "DEPARTMENT_ALREADY_EXISTS" });
    }
    const clash = await update(d.id, { name: "facilities", approverEmail: "x@test.local" });
    expect(clash.status).toBe(409);
    const renamed = await update(d.id, { name: "Logistics", approverEmail: "hub@test.local" });
    expect(renamed.status).toBe(200);
    expect(await renamed.json()).toMatchObject({ name: "Logistics", archivedAt: null });

    const list = await h.client.admin.departments.$get(undefined, fin());
    expect((await list.json()).map((r) => r.name)).toContain("Logistics");
  });
});

describe("AC18.8 — the backup approver is a second person", () => {
  type Input = { name: string; approverEmail: string; backupApproverEmail?: string | null };
  const createWith = (json: Input) => h.client.admin.departments.$post({ json }, fin());

  it("saves an optional backup; the same address as the approver (any case) → 422", async () => {
    const res = await createWith({
      name: "Backup Ops",
      approverEmail: "lead@test.local",
      backupApproverEmail: " Second@Test.local ",
    });
    expect(res.status).toBe(201);
    const d = (await res.json()) as { id: string; backupApproverEmail: string | null };
    expect(d.backupApproverEmail).toBe("second@test.local");

    for (const backupApproverEmail of ["lead@test.local", "LEAD@Test.Local"]) {
      const created = await createWith({
        name: `Same ${backupApproverEmail}`,
        approverEmail: "lead@test.local",
        backupApproverEmail,
      });
      expect(created.status).toBe(422);
      expect(await created.json()).toEqual({ error: "BACKUP_SAME_AS_PRIMARY" });

      const updated = await update(d.id, {
        name: "Backup Ops",
        approverEmail: "lead@test.local",
        backupApproverEmail,
      });
      expect(updated.status).toBe(422);
      expect(await updated.json()).toEqual({ error: "BACKUP_SAME_AS_PRIMARY" });
    }

    // Clearing the backup goes back to one approver (v2 behaviour, AC18.7).
    const cleared = await update(d.id, {
      name: "Backup Ops",
      approverEmail: "lead@test.local",
      backupApproverEmail: null,
    });
    expect(cleared.status).toBe(200);
    expect(await cleared.json()).toMatchObject({ backupApproverEmail: null });
  });
});

describe("AC8.4 — an archived department takes no new money; its history stays readable", () => {
  it("runs the whole lifecycle matrix", async () => {
    expect((await s.setEnvelope(100_000_000, PERIOD)).status).toBe(200);

    // Before archiving: one document in every state the matrix needs.
    const mismatch = await s.uploadOk(output(twoLineInvoice(5_002)));
    expect(mismatch.quarantineReason).toBe("ARITHMETIC_MISMATCH");
    const extracted = await s.uploadOk(output(twoLineInvoice()));
    const toApprove = await reserved();
    const toReject = await reserved();
    const toView = await reserved();
    const toPost = await reserved();
    expect((await s.approval().approve.$post({ param: { token: toPost.token } })).status).toBe(200);

    s.setNow(new Date(Date.now() - 4 * DAY));
    const toExpire = await reserved();
    s.setNow(null);
    await expireDueReservations(h.conn.db, new Date());
    expect((await s.detail(toExpire.id)).status).toBe("EXPIRED");

    // A quarantined document in another department, to be moved into the archived one.
    const elsewhere = await s.uploadOk(output(twoLineInvoice(5_002)));
    const fields = elsewhere.fields as NonNullable<DocBody["fields"]>;
    const moved = await s.correct(elsewhere.id, { ...fields, departmentId: h.otherDepartmentId });
    expect(moved.status).toBe(200);

    // The approver address changes while toApprove waits: the decision records who got the link.
    const edit = await update(h.departmentId, {
      name: "Operations",
      approverEmail: "new-approver@test.local",
    });
    expect(edit.status).toBe(200);

    expect((await archive(h.departmentId)).status).toBe(200);
    expect((await archive(h.departmentId)).status).toBe(409);
    const frozen = await update(h.departmentId, { name: "Ops", approverEmail: "x@test.local" });
    expect(frozen.status).toBe(409);
    expect(await frozen.json()).toEqual({ error: "DEPARTMENT_ARCHIVED" });

    // UPLOAD: refused before any AI work.
    const calls = s.extractCalls();
    const up = await s.upload(output(twoLineInvoice()));
    expect(up.status).toBe(409);
    expect(await up.json()).toEqual({ error: "DEPARTMENT_ARCHIVED" });
    expect(s.extractCalls()).toBe(calls);
    const base = {
      departmentId: h.departmentId,
      uploadedBy: h.operatorId,
      fileName: "late.pdf",
      source: "LLM" as const,
    };
    expect(await persistExtraction(h.conn.db, base, { ok: true, raw: twoLineInvoice() })).toEqual({
      ok: false,
      error: "DEPARTMENT_ARCHIVED",
    });

    // CORRECT: the target department is always checked; rescue means moving out.
    const stay = await s.correct(mismatch.id, fixed(mismatch));
    expect(stay.status).toBe(409);
    expect(await stay.json()).toEqual({ error: "DEPARTMENT_ARCHIVED" });
    const intoArchived = await s.correct(elsewhere.id, fixed(elsewhere, h.departmentId));
    expect(intoArchived.status).toBe(409);
    const rescued = await s.correct(mismatch.id, fixed(mismatch, h.otherDepartmentId));
    expect(rescued.status).toBe(200);
    expect(((await rescued.json()) as DocBody).status).toBe("EXTRACTED");

    // SUBMIT (fresh and resubmission) is refused ahead of the envelope check.
    for (const id of [extracted.id, toExpire.id]) {
      const res = await s.submit(id);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "DEPARTMENT_ARCHIVED" });
    }
    const limit = await s.setEnvelope(200_000_000, PERIOD);
    expect(limit.status).toBe(409);
    expect(await limit.json()).toEqual({ error: "DEPARTMENT_ARCHIVED" });

    // Reads stay whole and say the department is archived.
    const view = await s.approval().$get({ param: { token: toView.token } });
    expect(view.status).toBe(200);
    expect(await view.json()).toMatchObject({
      departmentName: "Operations",
      departmentArchived: true,
    });
    const depts = await (await h.client.departments.$get(undefined, op())).json();
    expect(depts.find((d) => d.id === h.departmentId)?.archivedAt).not.toBeNull();
    const desk = await (await h.client.desk.$get(undefined, op())).json();
    expect(desk.find((r) => r.id === extracted.id)).toMatchObject({ departmentArchived: true });
    const envs = await (await h.client.envelopes.$get(undefined, fin())).json();
    expect(envs.find((e) => e.departmentId === h.departmentId)).toMatchObject({
      departmentArchived: true,
    });
    expect((await h.client.budget.ledger.$get(undefined, fin())).status).toBe(200);
    expect((await s.detail(toPost.id)).audit.length).toBeGreaterThan(0);

    // In-flight money finishes: APPROVE, REJECT, EXPIRE and REVERSE all still work.
    expect((await s.approval().approve.$post({ param: { token: toApprove.token } })).status).toBe(
      200,
    );
    const approved = (await s.detail(toApprove.id)).audit.find((e) => e.event === "APPROVED");
    expect(approved?.after).toMatchObject({
      status: "POSTED",
      approver: "approver@spendgate.local",
    });
    expect((await s.approval().reject.$post({ param: { token: toReject.token } })).status).toBe(
      200,
    );
    expect(await expireDueReservations(h.conn.db, new Date(Date.now() + 4 * DAY))).toContain(
      toView.id,
    );
    expect((await s.reverse(toPost.id, "archived department correction")).status).toBe(200);
  });
});
