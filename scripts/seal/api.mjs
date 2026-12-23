// Slice 24 seal drill: the few API calls the RUNBOOK runs need to write records before and after an
// upgrade and to look for them again after a rollback. It can reach the drill's API and Mailpit
// only: both addresses are fixed here.
import { randomBytes } from "node:crypto";

const API = "http://localhost:13200";
const MAILPIT = "http://localhost:18125";

async function call(base, path, { method = "GET", cookie, json, form } = {}) {
  // Mailpit refuses an Origin that is not its own address (403).
  const headers = base === API ? { origin: API } : {};
  if (cookie) headers.cookie = cookie;
  if (json !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: json === undefined ? form : JSON.stringify(json),
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  const data = text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : null;
  return { status: res.status, headers: res.headers, data };
}

async function expectStatus(want, base, path, options) {
  const res = await call(base, path, options);
  const what = `${options?.method ?? "GET"} ${path}`;
  if (res.status !== want) throw new Error(`${what}: ${res.status}, beklenen ${want}`);
  return res;
}

export const healthy = () =>
  call(API, "/healthz").then(
    (res) => res.status === 200,
    () => false,
  );

/** The session cookie. The password is never in a message. */
export async function login({ email, password }) {
  const options = { method: "POST", json: { email, password } };
  const { headers } = await expectStatus(200, API, "/auth/login", options);
  return headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

export async function addDepartment(finance, name) {
  const json = { name, approverEmail: "approver@seal.local" };
  const options = { method: "POST", cookie: finance, json };
  return (await expectStatus(201, API, "/admin/departments", options)).data.id;
}

export async function addOperator(finance) {
  const account = { email: "operator@seal.local", password: randomBytes(18).toString("hex") };
  const options = { method: "POST", cookie: finance, json: { ...account, role: "OPERATOR" } };
  await expectStatus(201, API, "/admin/users", options);
  return account;
}

export async function setEnvelope(finance, departmentId, period) {
  const json = { departmentId, period, limitMinor: 1_000_000_000 };
  await expectStatus(200, API, "/envelopes", { method: "PUT", cookie: finance, json });
}

/** `{ id, status }` of an uploaded e-Fatura. */
export async function uploadXml(cookie, departmentId, bytes) {
  const form = new FormData();
  form.set("departmentId", departmentId);
  form.set("file", new File([bytes], "seal.xml", { type: "application/xml" }));
  const { data } = await expectStatus(201, API, "/documents", { method: "POST", cookie, form });
  return { id: data.id, status: data.status };
}

export async function readDocument(cookie, id) {
  const { data } = await expectStatus(200, API, `/documents/${id}`, { cookie });
  return { id: data.id, status: data.status };
}

/** Department ids by name. */
export async function departments(cookie) {
  const { data } = await expectStatus(200, API, "/departments", { cookie });
  return Object.fromEntries(data.map(({ id, name }) => [name, id]));
}

/** How many e-mails the stack has sent since it started. */
export async function mailCount() {
  return (await expectStatus(200, MAILPIT, "/api/v1/messages")).data.total;
}
