// Plan answer 9 (Slice 22, C7 part 4): write load for the live check while ops takes a backup.
//   LOAD_PASSWORD=<FINANCE password> node scripts/load-xml.mjs --origin <APP_ORIGIN>
//     [--email finance@livecheck.local] [--count 60] [--per-minute 25]
// With --tls, run it with NODE_EXTRA_CA_CERTS=var/livecheck/root.crt.
// FINANCE makes a department, an OPERATOR and the 2026-11 envelope, all named for this run. The
// OPERATOR then uploads the AC16.7 e-Fatura with a fresh ETTN and invoice number each time and
// submits it (RESERVED), through the same session routes as the browser. Each submit mails one
// approval link, so the pace stays under 30 a minute (#110, one bucket). The password is read
// from the environment only and never printed; the OPERATOR's is random and never printed.
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { signInPlace } from "../tests/fixtures/einvoice/signing/sign.ts";
import { login } from "./smoke-chain.mjs";

const TEMPLATE = new URL("../tests/fixtures/einvoice/temel-satis.xml", import.meta.url);
const TEMPLATE_ID = "<cbc:ID>SGF2026000000101</cbc:ID>";
const TEMPLATE_UUID = "<cbc:UUID>3B1F6E2A-9C4D-4E7B-8A15-2D6C0F9E7A41</cbc:UUID>";
const PERIOD = "2026-11"; // the template's IssueDate 2026-11-20
const MAX_PER_MINUTE = 29;

class UsageError extends Error {}

function options(argv) {
  const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
  const whole = (name, fallback, min, max) => {
    const value = Number(opt(name, fallback));
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new UsageError(`${name} must be a whole number from ${min} to ${max}`);
    }
    return value;
  };
  const origin = opt("--origin");
  if (!origin) throw new UsageError("--origin <APP_ORIGIN> is required");
  const perMinute = whole("--per-minute", "25", 1, MAX_PER_MINUTE);
  const count = whole("--count", "60", 1, 10_000);
  const password = process.env.LOAD_PASSWORD;
  if (!password) throw new UsageError("LOAD_PASSWORD (the FINANCE password) is not set");
  return { origin, email: opt("--email", "finance@livecheck.local"), count, perMinute, password };
}

async function call(origin, path, { method = "GET", cookie, json, form } = {}) {
  const headers = { origin };
  if (cookie) headers.cookie = cookie;
  let body = form;
  if (json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(json);
  }
  const res = await fetch(`${origin}${path}`, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

function expectStatus(step, res, want) {
  if (res.status !== want) throw new Error(`${step}: ${res.status} (wanted ${want})`);
}

/**
 * The template with this upload's own invoice number (3 letters, year, 9 digits) and ETTN, signed
 * with the repository test root (ADR-0016 §9): the stack must run with SIGNATURE_TEST_ROOT_FILE.
 */
function invoiceXml(template, prefix, i) {
  const id = `${prefix}2026${String(i).padStart(9, "0")}`;
  const keyed = template
    .replace(TEMPLATE_ID, `<cbc:ID>${id}</cbc:ID>`)
    .replace(TEMPLATE_UUID, `<cbc:UUID>${randomUUID().toUpperCase()}</cbc:UUID>`);
  return signInPlace(keyed);
}

async function main() {
  const { origin, email, count, perMinute, password } = options(process.argv.slice(2));
  const template = readFileSync(TEMPLATE, "utf8");
  if (!template.includes(TEMPLATE_ID) || !template.includes(TEMPLATE_UUID)) {
    throw new Error("the template's invoice number or ETTN changed; update load-xml.mjs");
  }
  const run = Date.now().toString(36);
  const prefix = Array.from(randomBytes(3), (b) => String.fromCharCode(65 + (b % 26))).join("");
  const finance = await login(origin, origin, email, password);
  const dept = await call(origin, "/admin/departments", {
    method: "POST",
    cookie: finance,
    json: { name: `Load ${run}`, approverEmail: `load-approver-${run}@livecheck.local` },
  });
  expectStatus("POST /admin/departments", dept, 201);
  const operator = {
    email: `load-operator-${run}@livecheck.local`,
    password: randomBytes(18).toString("base64url"),
  };
  const user = await call(origin, "/admin/users", {
    method: "POST",
    cookie: finance,
    json: { ...operator, role: "OPERATOR" },
  });
  expectStatus("POST /admin/users", user, 201);
  const envelope = await call(origin, "/envelopes", {
    method: "PUT",
    cookie: finance,
    json: { departmentId: dept.data.id, period: PERIOD, limitMinor: Number.MAX_SAFE_INTEGER },
  });
  expectStatus("PUT /envelopes", envelope, 200);
  const cookie = await login(origin, origin, operator.email, operator.password);
  console.log(`load: department "Load ${run}", ${count} uploads at ${perMinute}/min`);

  const gapMs = Math.ceil(60_000 / perMinute);
  const started = Date.now();
  for (let i = 1; i <= count; i += 1) {
    const wait = started + (i - 1) * gapMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const form = new FormData();
    form.set("departmentId", dept.data.id);
    const xml = invoiceXml(template, prefix, i);
    form.set("file", new File([xml], `load-${i}.xml`, { type: "application/xml" }));
    const up = await call(origin, "/documents", { method: "POST", cookie, form });
    expectStatus(`upload ${i}`, up, 201);
    if (up.data.status !== "EXTRACTED") throw new Error(`upload ${i}: ${up.data.status}`);
    const submit = await call(origin, `/documents/${up.data.id}/submit`, {
      method: "POST",
      cookie,
    });
    expectStatus(`submit ${i}`, submit, 200);
    console.log(`load: ${i}/${count} ${submit.data.document.status}`);
  }
}

main().catch((err) => {
  console.error(`load: ${err.message}`);
  process.exitCode = err instanceof UsageError ? 2 : 1;
});
