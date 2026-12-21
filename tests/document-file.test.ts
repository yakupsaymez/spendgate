import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { users } from "../src/db/schema";
import { hashPassword } from "../src/server/password";
import { netInvoice } from "./fixtures";
import { signInPlace } from "./fixtures/einvoice/signing/sign";
import { EINVOICE_FIXTURES } from "./fixtures/einvoice/synthetic";
import { asFile, demoPdf, demoPng } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;
const T = new Date("2020-01-01T09:00:00Z");

afterEach(() => s.setNow(null));

const PDF_CSP =
  "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const IMAGE_CSP =
  "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox";

let seq = 0;
/** A reserved document with its stored file bytes and raw approval token. */
async function reserved(period: string, make = demoPdf, ext = "pdf") {
  seq += 1;
  const name = `ac95-${process.pid}-${seq}.${ext}`;
  const bytes = make(name);
  await s.setEnvelope(1_000_000, period);
  const res = await s.uploadFile(asFile(bytes, name), output(netInvoice(10_000, `${period}-15`)));
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  const token = await s.submitOk(id);
  return { id, bytes, token };
}

const get = (id: string, opts: { cookie?: string; approval?: string } = {}) => {
  const q = opts.approval === undefined ? "" : `?approval=${encodeURIComponent(opts.approval)}`;
  const headers: Record<string, string> = opts.cookie ? { cookie: opts.cookie } : {};
  return h.app.request(`/documents/${id}/file${q}`, { headers });
};

describe("AC9.5 raw document file: who may read it", () => {
  it("staff sessions read the exact bytes with locked-down headers", async () => {
    const { id, bytes } = await reserved("2030-01");
    for (const cookie of [h.operatorCookie, h.financeCookie]) {
      const res = await get(id, { cookie });
      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
      expect(Object.fromEntries(res.headers)).toMatchObject({
        "content-type": "application/pdf",
        "content-length": String(bytes.length),
        "x-content-type-options": "nosniff",
        "content-disposition": `inline; filename="${id}.pdf"`,
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "cross-origin-resource-policy": "same-origin",
        "x-frame-options": "SAMEORIGIN",
        "content-security-policy": PDF_CSP,
      });
    }
  });

  it("images are served sandboxed under their sniffed type", async () => {
    const { id, token } = await reserved("2030-02", demoPng, "png");
    const res = await get(id, { approval: token });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-security-policy")).toBe(IMAGE_CSP);
    expect(res.headers.get("content-disposition")).toBe(`inline; filename="${id}.png"`);
  });

  it("no session and no token → 401; a disabled account's session → 401", async () => {
    const { id } = await reserved("2030-03");
    expect((await get(id)).status).toBe(401);

    const email = `ac95-disabled-${process.pid}@test.local`;
    await h.conn.db
      .insert(users)
      .values({ email, passwordHash: await hashPassword("ac95-pass-1234"), role: "OPERATOR" });
    const login = await h.client.auth.login.$post({ json: { email, password: "ac95-pass-1234" } });
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] as string;
    expect((await get(id, { cookie })).status).toBe(200);
    await h.conn.db.update(users).set({ disabledAt: new Date() }).where(eq(users.email, email));
    expect((await get(id, { cookie })).status).toBe(401);
  });

  it("the approver's own live token → 200 without any session", async () => {
    const { id, bytes, token } = await reserved("2030-04");
    const res = await get(id, { approval: token });
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
  });

  it("empty, malformed or unknown token → 401, even next to a valid staff session", async () => {
    const { id } = await reserved("2030-05");
    for (const approval of ["", "short", "A".repeat(43)]) {
      expect((await get(id, { approval })).status).toBe(401);
      expect((await get(id, { approval, cookie: h.operatorCookie })).status).toBe(401);
    }
  });

  it("another document's token → 403, even next to a valid staff session", async () => {
    const a = await reserved("2030-06");
    const b = await reserved("2030-06");
    expect((await get(a.id, { approval: b.token })).status).toBe(403);
    expect((await get(a.id, { approval: b.token, cookie: h.operatorCookie })).status).toBe(403);
  });

  it("a consumed token → 410, even next to a valid staff session", async () => {
    const { id, token } = await reserved("2030-07");
    expect((await s.approval().approve.$post({ param: { token } })).status).toBe(200);
    expect((await get(id, { approval: token })).status).toBe(410);
    expect((await get(id, { approval: token, cookie: h.operatorCookie })).status).toBe(410);
  });

  it("an expired token → 410 and the GET changes nothing", async () => {
    await s.setEnvelope(1_000_000, "2030-08");
    const name = `ac95-expired-${process.pid}.pdf`;
    const up = await s.uploadFile(
      asFile(demoPdf(name), name),
      output(netInvoice(10_000, "2030-08-15")),
    );
    const { id } = (await up.json()) as { id: string };
    s.setNow(T);
    const token = await s.submitOk(id);
    s.setNow(null);
    expect((await get(id, { approval: token, cookie: h.operatorCookie })).status).toBe(410);
    expect((await s.detail(id)).status).toBe("RESERVED");
  });

  it("an id that is not a UUID → 404; a document without a stored file → 404", async () => {
    expect((await get("not-a-uuid", { cookie: h.operatorCookie })).status).toBe(404);
    const [legacy] = await h.conn.db.execute<{ id: string }>(sql`INSERT INTO documents (status,
        quarantine_reason, department_id, uploaded_by, file_name, source)
      VALUES ('QUARANTINED', 'PARSE_FAILED', ${h.departmentId}, ${h.operatorId}, 'legacy.pdf', 'LLM')
      RETURNING id`);
    expect((await get(legacy?.id as string, { cookie: h.operatorCookie })).status).toBe(404);
  });
});

describe("ADR-0010 §13 (B3): raw e-Fatura XML is only ever an attachment", () => {
  const XML_HEADERS = {
    "content-type": "application/octet-stream",
    "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox; default-src 'none'",
  };
  it("both credentials get octet-stream, attachment, nosniff and a sandbox CSP", async () => {
    // ADR-0016 §9: signed here, so the download is compared with the bytes actually uploaded.
    const xml = signInPlace(readFileSync(join(EINVOICE_FIXTURES, "xml-stylesheet.xml"), "utf8"));
    await s.setEnvelope(1_000_000, "2026-11");
    const file = new File([xml], "fatura.xml", { type: "application/xml" });
    const res = await s.uploadFile(file, undefined, undefined, false);
    expect(res.status).toBe(201);
    const { id, status } = (await res.json()) as { id: string; status: string };
    expect(status).toBe("EXTRACTED");
    const token = await s.submitOk(id);
    for (const opts of [{ cookie: h.operatorCookie }, { approval: token }]) {
      const file = await get(id, opts);
      expect(file.status).toBe(200);
      expect(await file.text()).toBe(xml);
      expect(Object.fromEntries(file.headers)).toMatchObject({
        ...XML_HEADERS,
        "content-disposition": `attachment; filename="${id}.xml"`,
      });
    }
  });
});
