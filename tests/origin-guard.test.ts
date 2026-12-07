import { describe, expect, it } from "vitest";
import { netInvoice } from "./fixtures";
import { OPERATOR, output, setupDocumentsSuite, TEST_ORIGIN } from "./harness";

const s = setupDocumentsSuite();
const { h } = s;

const EVIL = "https://evil.example";
const PERIOD = "2031-01";

async function extracted() {
  await s.setEnvelope(10_000_000, PERIOD);
  return s.uploadOk(output(netInvoice(10_000, `${PERIOD}-10`)));
}

const submitWith = (id: string, headers: Record<string, string>) =>
  h.client.documents[":id"].submit.$post(
    { param: { id } },
    { headers: { cookie: h.operatorCookie, ...headers } },
  );

async function expectForbiddenOrigin(res: Response) {
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ error: "FORBIDDEN_ORIGIN" });
}

describe("Origin / CSRF guard (AC11.4)", () => {
  it("AC11.4 a session POST with a foreign Origin is refused and changes nothing", async () => {
    const doc = await extracted();
    await expectForbiddenOrigin(await submitWith(doc.id, { origin: EVIL }));
    expect((await s.detail(doc.id)).status).toBe("EXTRACTED");
  });

  it("AC11.4 a FINANCE PUT with a foreign Origin is refused", async () => {
    const res = await h.client.envelopes.$put(
      { json: { departmentId: h.departmentId, period: PERIOD, limitMinor: 1 } },
      { headers: { cookie: h.financeCookie, origin: EVIL } },
    );
    await expectForbiddenOrigin(res);
  });

  it("AC11.4 login with a foreign Origin is refused (no login CSRF)", async () => {
    const res = await h.client.auth.login.$post({ json: OPERATOR }, { headers: { origin: EVIL } });
    await expectForbiddenOrigin(res);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("AC11.4 Sec-Fetch-Site: cross-site without Origin is refused", async () => {
    const doc = await extracted();
    await expectForbiddenOrigin(await submitWith(doc.id, { "sec-fetch-site": "cross-site" }));
  });

  it("an Origin of the same host on another port or scheme is foreign", async () => {
    const doc = await extracted();
    await expectForbiddenOrigin(await submitWith(doc.id, { origin: `${TEST_ORIGIN}:8080` }));
    await expectForbiddenOrigin(
      await submitWith(doc.id, { origin: TEST_ORIGIN.replace("http:", "https:") }),
    );
  });

  it("reads stay open with a foreign Origin", async () => {
    const res = await h.client.auth.me.$get(
      {},
      { headers: { cookie: h.operatorCookie, origin: EVIL } },
    );
    expect(res.status).toBe(200);
  });

  it("AC11.4 the emailed APPROVER flow works end to end from APP_ORIGIN", async () => {
    const doc = await extracted();
    const submitted = await submitWith(doc.id, {
      origin: TEST_ORIGIN,
      "sec-fetch-site": "same-origin",
    });
    expect(submitted.status).toBe(200);
    const { approvalLink } = (await submitted.json()) as { approvalLink: string };
    const token = approvalLink.split("/").pop() as string;

    // The emailed link opens the SPA (a GET), which then reads and decides same-origin.
    expect((await s.approval().$get({ param: { token } })).status).toBe(200);
    const decided = await s
      .approval()
      .approve.$post(
        { param: { token } },
        { headers: { origin: TEST_ORIGIN, "sec-fetch-site": "same-origin" } },
      );
    expect(decided.status).toBe(200);
    expect((await s.detail(doc.id)).status).toBe("POSTED");
  });

  it("an APPROVER POST from a foreign Origin is refused", async () => {
    const doc = await extracted();
    const token = await s.submitOk(doc.id);
    const res = await s
      .approval()
      .reject.$post({ param: { token } }, { headers: { origin: EVIL } });
    await expectForbiddenOrigin(res);
    expect((await s.detail(doc.id)).status).toBe("RESERVED");
  });
});
