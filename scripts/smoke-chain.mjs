// AC16.7: the end-to-end approval chain inside the smoke network, with an e-Fatura XML.
// FINANCE sets up a department, an OPERATOR and the 2026-11 envelope; the OPERATOR uploads the
// mounted XML and submits; the worker mails the link to Mailpit; the link approves once (POSTED)
// and a second time answers 410. Every link prints one line. Node built-ins only.
import { readFileSync } from "node:fs";

export const CHAIN = {
  xmlPath: "/smoke/einvoice.xml",
  period: "2026-11", // temel-satis.xml IssueDate 2026-11-20
  mailpit: "http://mailpit:8025",
  mailPollMs: 2_000,
  mailDeadlineMs: 150_000, // the worker sweeps the outbox every 60 s
  requestTimeoutMs: 10_000,
};

const TOKEN = /\/approve\/([A-Za-z0-9_-]{43})/;

/** One request with the chain's timeout; the body is read as JSON when there is one. */
async function call(url, { method = "GET", cookie, origin, json, form } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  let body;
  if (json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form) body = form;
  const res = await fetch(url, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(CHAIN.requestTimeoutMs),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text === "" ? null : JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, res };
}

function expectStatus(step, got, want) {
  if (got.status !== want) {
    throw new Error(`${step}: ${got.status} ${JSON.stringify(got.data)} (wanted ${want})`);
  }
}

export async function login(api, origin, email, password) {
  const res = await call(`${api}/auth/login`, {
    method: "POST",
    origin,
    json: { email, password },
  });
  const cookie = res.res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  if (res.status !== 200 || cookie === "") {
    throw new Error(`login: ${res.status}, cookie ${cookie === "" ? "missing" : "set"}`);
  }
  return cookie;
}

/** The approval link the worker mailed for this invoice, polled from Mailpit's API. */
async function mailedToken(invoiceNo, recipient) {
  const started = Date.now();
  for (;;) {
    const list = await call(`${CHAIN.mailpit}/api/v1/messages`);
    expectStatus("Mailpit list", list, 200);
    for (const m of list.data.messages ?? []) {
      if (!(m.To ?? []).some((t) => t.Address === recipient)) continue;
      const one = await call(`${CHAIN.mailpit}/api/v1/message/${m.ID}`);
      expectStatus("Mailpit message", one, 200);
      const text = String(one.data.Text ?? "");
      const token = text.includes(invoiceNo) ? TOKEN.exec(text)?.[1] : undefined;
      if (token) return { token, ms: Date.now() - started };
    }
    if (Date.now() - started > CHAIN.mailDeadlineMs) {
      throw new Error(`no approval e-mail in Mailpit within ${CHAIN.mailDeadlineMs / 1000} s`);
    }
    await new Promise((r) => setTimeout(r, CHAIN.mailPollMs));
  }
}

/**
 * ADR-0016 §9, PRODUCT X16: smoke pins the test root and carries no subject tag, so the monitor's
 * first tour mails `signature_test_root` to the smoke operator mailbox.
 */
export async function signatureAlertMailed() {
  const subject = "SpendGate alert: signature_test_root";
  const started = Date.now();
  for (;;) {
    const list = await call(`${CHAIN.mailpit}/api/v1/messages`);
    expectStatus("Mailpit list", list, 200);
    const hit = (list.data.messages ?? []).find(
      (m) => m.Subject === subject && (m.To ?? []).some((t) => t.Address === "ops@smoke.local"),
    );
    if (hit) return Date.now() - started;
    if (Date.now() - started > CHAIN.mailDeadlineMs) {
      throw new Error(`no "${subject}" e-mail in Mailpit within ${CHAIN.mailDeadlineMs / 1000} s`);
    }
    await new Promise((r) => setTimeout(r, CHAIN.mailPollMs));
  }
}

export async function approvalChain(api, origin, financeCookie) {
  const approver = "approver@smoke.local";
  const dept = await call(`${api}/admin/departments`, {
    method: "POST",
    cookie: financeCookie,
    origin,
    json: { name: "Smoke Operations", approverEmail: approver },
  });
  expectStatus("POST /admin/departments", dept, 201);
  console.log("smoke: POST /admin/departments 201");

  const operator = { email: "operator@smoke.local", password: "smoke-operator-pass" };
  const user = await call(`${api}/admin/users`, {
    method: "POST",
    cookie: financeCookie,
    origin,
    json: { ...operator, role: "OPERATOR" },
  });
  expectStatus("POST /admin/users", user, 201);
  console.log("smoke: POST /admin/users 201 (OPERATOR)");

  const envelope = await call(`${api}/envelopes`, {
    method: "PUT",
    cookie: financeCookie,
    origin,
    json: { departmentId: dept.data.id, period: CHAIN.period, limitMinor: 1_000_000 },
  });
  expectStatus("PUT /envelopes", envelope, 200);
  console.log(`smoke: PUT /envelopes 200 (${CHAIN.period})`);

  const cookie = await login(api, origin, operator.email, operator.password);
  const form = new FormData();
  form.set("departmentId", dept.data.id);
  const xml = readFileSync(CHAIN.xmlPath);
  form.set("file", new File([xml], "einvoice.xml", { type: "application/xml" }));
  const up = await call(`${api}/documents`, { method: "POST", cookie, origin, form });
  expectStatus("POST /documents", up, 201);
  const doc = up.data;
  if (doc.status !== "EXTRACTED" || doc.source !== "EINVOICE_XML") {
    throw new Error(`upload: ${doc.status} source=${doc.source} (wanted EXTRACTED EINVOICE_XML)`);
  }
  console.log(`smoke: POST /documents 201 ${doc.status} source=${doc.source}`);

  const submit = await call(`${api}/documents/${doc.id}/submit`, {
    method: "POST",
    cookie,
    origin,
  });
  expectStatus("POST /documents/:id/submit", submit, 200);
  if (submit.data.document.status !== "RESERVED") {
    throw new Error(`submit: ${submit.data.document.status} (wanted RESERVED)`);
  }
  console.log("smoke: SUBMIT 200 RESERVED");

  const invoiceNo = doc.fields?.invoiceNo ?? doc.invoiceNo;
  const mail = await mailedToken(invoiceNo, approver);
  console.log(`smoke: approval e-mail in Mailpit after ${mail.ms} ms`);

  // As the approval page posts it: same-origin, Origin = APP_ORIGIN (H1 is not bypassed).
  const approveUrl = `${api}/approvals/${mail.token}/approve`;
  const approve = await call(approveUrl, { method: "POST", origin });
  expectStatus("APPROVE", approve, 200);
  if (approve.data.status !== "POSTED") throw new Error(`approve: ${approve.data.status}`);
  console.log("smoke: APPROVE 200 POSTED");

  const again = await call(approveUrl, { method: "POST", origin });
  expectStatus("second APPROVE", again, 410);
  console.log("smoke: second APPROVE 410");
  return doc.id;
}
