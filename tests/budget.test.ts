import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { approvalTokens, outboxMessages, reservations } from "../src/db/schema";
import { netInvoice } from "./fixtures";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const extracted = async (netMinor: number, invoiceDate: string) => {
  const doc = await s.uploadOk(output(netInvoice(netMinor, invoiceDate)));
  expect(doc.status).toBe("EXTRACTED");
  return doc;
};

const outboxOf = (documentId: string) =>
  h.conn.db.select().from(outboxMessages).where(eq(outboxMessages.documentId, documentId));

describe("SUBMIT reserves the envelope (rows 9–10, E1–E4)", () => {
  it("AC4.1 reserves net, leaves 6.000,00 TL available and writes one outbox link", async () => {
    expect((await s.setEnvelope(1_000_000, "2026-01")).status).toBe(200);
    const doc = await extracted(400_000, "2026-01-31");

    const res = await s.submit(doc.id);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { approvalLink: string; document: { status: string } };
    expect(body.document.status).toBe("RESERVED");
    expect(await s.availableIn("2026-01")).toBe(600_000);

    const outbox = await outboxOf(doc.id);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.kind).toBe("APPROVAL_LINK");
    expect(outbox[0]?.body).toContain(body.approvalLink);

    // A1: the token table keeps only the SHA-256 hash of the raw token.
    const raw = body.approvalLink.split("/").pop() as string;
    expect(raw).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const tokens = await h.conn.db.select().from(approvalTokens);
    const hash = createHash("sha256").update(raw).digest("hex");
    expect(tokens.some((t) => t.tokenHash === hash)).toBe(true);
    expect(tokens.some((t) => t.tokenHash === raw)).toBe(false);

    // The link is shown once: document reads never carry it.
    const detail = await s.detail(doc.id);
    expect(detail.status).toBe("RESERVED");
    expect(JSON.stringify(detail)).not.toContain(raw);
  });

  it("AC4.2 one kuruş over available → 409 INSUFFICIENT_BUDGET and the document stays EXTRACTED", async () => {
    await s.setEnvelope(100_000, "2026-02");
    const doc = await extracted(100_001, "2026-02-10");

    const res = await s.submit(doc.id);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "INSUFFICIENT_BUDGET" });
    expect((await s.detail(doc.id)).status).toBe("EXTRACTED");
    expect(await outboxOf(doc.id)).toHaveLength(0);
    const held = await h.conn.db
      .select()
      .from(reservations)
      .where(eq(reservations.documentId, doc.id));
    expect(held).toHaveLength(0);
    expect(await s.availableIn("2026-02")).toBe(100_000);
  });

  it("AC4.3 two concurrent 6.000,00 TL submits on a 10.000,00 TL envelope → exactly one RESERVED", async () => {
    await s.setEnvelope(1_000_000, "2026-03");
    const a = await extracted(600_000, "2026-03-05");
    const b = await extracted(600_000, "2026-03-06");

    const results = await Promise.all([s.submit(a.id), s.submit(b.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const statuses = [(await s.detail(a.id)).status, (await s.detail(b.id)).status].sort();
    expect(statuses).toEqual(["EXTRACTED", "RESERVED"]);
    expect(await s.availableIn("2026-03")).toBe(400_000);
  });

  it("AC4.7 no envelope for the invoice month → 409 ENVELOPE_NOT_FOUND", async () => {
    const doc = await extracted(10_000, "2026-04-01");
    const res = await s.submit(doc.id);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "ENVELOPE_NOT_FOUND" });
    expect((await s.detail(doc.id)).status).toBe("EXTRACTED");
  });

  it("only OPERATOR submits, only EXTRACTED documents, and RESERVED cannot be discarded", async () => {
    await s.setEnvelope(1_000_000, "2026-05");
    const doc = await extracted(10_000, "2026-05-01");
    expect((await s.submit(doc.id, h.financeCookie)).status).toBe(403);

    await s.submitOk(doc.id);
    expect((await s.submit(doc.id)).status).toBe(409);
    expect((await s.discard(doc.id)).status).toBe(409);
    expect((await s.detail(doc.id)).status).toBe("RESERVED");
    expect(await s.availableIn("2026-05")).toBe(990_000);
  });
});

describe("FINANCE envelope limit (E5)", () => {
  it("AC4.8 limit below committed 7.000,00 TL → 409; OPERATOR → 403", async () => {
    await s.setEnvelope(1_000_000, "2026-06");
    // Committed = 4.000,00 TL active reservation + 3.000,00 TL posted ledger.
    await s.submitOk((await extracted(400_000, "2026-06-01")).id);
    const posted = await s.submitOk((await extracted(300_000, "2026-06-02")).id);
    expect((await s.approval().approve.$post({ param: { token: posted } })).status).toBe(200);

    const below = await s.setEnvelope(699_999, "2026-06");
    expect(below.status).toBe(409);
    expect(await below.json()).toEqual({ error: "LIMIT_BELOW_COMMITTED" });
    expect((await s.setEnvelope(699_999, "2026-06", h.operatorCookie)).status).toBe(403);

    expect((await s.setEnvelope(700_000, "2026-06")).status).toBe(200);
    expect(await s.availableIn("2026-06")).toBe(0);
  });

  it("rejects a malformed period with 400 and requires a session", async () => {
    expect((await s.setEnvelope(1, "2026-13")).status).toBe(400);
    expect((await s.setEnvelope(1, "2026-07", "")).status).toBe(401);
  });
});
