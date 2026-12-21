import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { testClient } from "hono/testing";
import { afterAll, beforeAll, expect } from "vitest";
import type { DocumentFields } from "../src/contracts/documents";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { departments, users } from "../src/db/schema";
import { seed } from "../src/db/seed";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { safeParseXml } from "../src/server/einvoice/safe-parse";
import { buildTrustStore } from "../src/server/einvoice/signature/roots";
import {
  type ExtractionRequest,
  FakeLLMAdapter,
  type FakeScript,
  type LLMExtractorPort,
} from "../src/server/llm/extractor";
import { fileNameOf, REPLAY_FILE_PREFIX, replayAdapter, scriptReply } from "./anthropic-replay";
import { truncateTestTables } from "./db-guard";
import { type SignOptions, signInPlace, TEST_ROOT_FILE } from "./fixtures/einvoice/signing/sign";

export const OPERATOR = { email: "operator@test.local", password: "operator-pass-123" };
const FINANCE = { email: "finance@test.local", password: "finance-pass-123" };
/** R1/AC11.4: the only origin the suite's app trusts for state-changing requests. */
export const TEST_ORIGIN = "http://spendgate.test";
/** G15.3 (N2): the recipient of every derived e-Fatura fixture. */
const COMPANY_TAX_ID = "1234567890";

export type DocBody = {
  id: string;
  status: string;
  quarantineReason: string | null;
  manuallyCorrected: boolean;
  fields: DocumentFields | null;
  audit: { event: string; actorId: string | null; before: unknown; after: unknown }[];
};

type Client = ReturnType<typeof testClient<ReturnType<typeof createApp>>>;

/** Shared state of a documents integration suite; populated in `beforeAll`. */
type Harness = {
  conn: ReturnType<typeof createDb>;
  app: ReturnType<typeof createApp>;
  client: Client;
  /** Slice 9: a per-suite temporary file store; never the dev or E2E store. */
  blobRoot: string;
  operatorCookie: string;
  financeCookie: string;
  operatorId: string;
  departmentId: string;
  otherDepartmentId: string;
};

export const output = (raw: unknown): FakeScript => ({ kind: "output", raw });

/** Signer options plus one text replacement applied after signing (a tampered byte). */
type UploadSigning = SignOptions & { tamper?: readonly [string, string] };

/** ADR-0016 §9: the store every suite verifies against, the pinned list plus the test root. */
const testTrustStore = () => buildTrustStore({ testRootFile: TEST_ROOT_FILE });

async function signedUpload(file: File, opts: UploadSigning): Promise<File> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!safeParseXml(bytes).ok) return file;
  const xml = new TextDecoder().decode(bytes);
  if (!xml.includes("<ext:ExtensionContent>")) return file;
  const { tamper, ...signing } = opts;
  const signed = signInPlace(xml, signing);
  const text = tamper ? signed.replace(tamper[0], tamper[1]) : signed;
  return new File([text], file.name, { type: file.type });
}

type ExtractorMode = "fake" | "anthropic-replay";

const defaultMode = (): ExtractorMode =>
  process.env.SPENDGATE_TEST_EXTRACTOR === "anthropic-replay" ? "anthropic-replay" : "fake";

/**
 * Registers setup/teardown against a truncated real PostgreSQL and returns the upload/correct helpers.
 * `anthropic-replay` wires the real Anthropic adapter over a stubbed HTTP layer (AC3.4).
 */
export function setupDocumentsSuite(mode: ExtractorMode = defaultMode()) {
  const scripts = new Map<string, FakeScript>();
  const h = {} as Harness;
  // Request-time clock; `null` means the real clock. Lets SLA tests pin T in the past.
  let pinnedNow: Date | null = null;
  const setNow = (at: Date | null) => {
    pinnedNow = at;
  };
  const inner: LLMExtractorPort =
    mode === "fake"
      ? new FakeLLMAdapter(scripts)
      : replayAdapter((body) => scriptReply(scripts.get(fileNameOf(body) ?? ""))).adapter;
  // Counts extractor calls so a suite can prove a refusal happened before any AI work (AC8.4, AC9.2).
  let calls = 0;
  let delayMs = 0;
  const requests: ExtractionRequest[] = [];
  const extractor: LLMExtractorPort = {
    extract: async (request) => {
      calls += 1;
      requests.push(request);
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      return inner.extract(request);
    },
  };

  const loginCookie = async (creds: { email: string; password: string }) => {
    const res = await h.client.auth.login.$post({ json: creds });
    return (res.headers.get("set-cookie") ?? "").split(";")[0] as string;
  };

  beforeAll(async () => {
    await runMigrations();
    h.conn = createDb();
    await truncateTestTables(h.conn.db, ["sessions", "users", "departments", "documents"]);
    await seed(h.conn.db, { operator: OPERATOR, finance: FINANCE });
    h.blobRoot = mkdtempSync(join(tmpdir(), "spendgate-blobs-"));
    const blobs = createBlobStore(h.blobRoot);
    // trustProxy: suites pick their client IP with X-Forwarded-For (AC11.3).
    h.app = createApp(
      h.conn.db,
      extractor,
      () => pinnedNow ?? new Date(),
      blobs,
      { appOrigin: TEST_ORIGIN, trustProxy: true },
      { companyTaxId: COMPANY_TAX_ID, trustStore: testTrustStore() },
    );
    h.client = testClient(h.app);
    h.operatorCookie = await loginCookie(OPERATOR);
    h.financeCookie = await loginCookie(FINANCE);
    const [op] = await h.conn.db.select().from(users).where(eq(users.email, OPERATOR.email));
    const [dept] = await h.conn.db
      .select()
      .from(departments)
      .where(eq(departments.name, "Operations"));
    const [other] = await h.conn.db
      .insert(departments)
      .values({ name: "Facilities", approverEmail: "facilities-approver@test.local" })
      .returning();
    h.operatorId = op?.id as string;
    h.departmentId = dept?.id as string;
    h.otherDepartmentId = other?.id as string;
  });

  afterAll(async () => {
    await h.conn.close();
    rmSync(h.blobRoot, { recursive: true, force: true });
  });

  let seq = 0;
  const upload = (script: FakeScript, cookie = h.operatorCookie) => {
    seq += 1;
    const fileName = `invoice-${seq}.pdf`;
    scripts.set(fileName, script);
    const file = new File([`${REPLAY_FILE_PREFIX}${fileName}`], fileName, {
      type: "application/pdf",
    });
    return h.client.documents.$post(
      { form: { departmentId: h.departmentId, file } },
      { headers: { cookie } },
    );
  };

  /**
   * Uploads exact bytes; the fake extractor still answers by file name. ADR-0016 §9: a UBL Invoice
   * the safe parser accepts is signed in place with the test root first (`sign: false` uploads it
   * as it is); other bytes are never touched.
   */
  const uploadFile = async (
    file: File,
    script?: FakeScript,
    cookie = h.operatorCookie,
    sign: UploadSigning | false = {},
  ) => {
    if (script) scripts.set(file.name, script);
    const body = sign === false ? file : await signedUpload(file, sign);
    return h.client.documents.$post(
      { form: { departmentId: h.departmentId, file: body } },
      { headers: { cookie } },
    );
  };

  const uploadOk = async (script: FakeScript): Promise<DocBody> => {
    const res = await upload(script);
    expect(res.status).toBe(201);
    return (await res.json()) as unknown as DocBody;
  };

  const detail = async (id: string): Promise<DocBody> => {
    const res = await h.client.documents[":id"].$get(
      { param: { id } },
      { headers: { cookie: h.operatorCookie } },
    );
    expect(res.status).toBe(200);
    return (await res.json()) as unknown as DocBody;
  };

  const correct = (id: string, json: DocumentFields, cookie = h.operatorCookie) =>
    h.client.documents[":id"].correct.$post({ param: { id }, json }, { headers: { cookie } });

  const discard = (id: string, cookie = h.operatorCookie) =>
    h.client.documents[":id"].discard.$post({ param: { id } }, { headers: { cookie } });

  const setEnvelope = (limitMinor: number, period: string, cookie = h.financeCookie) =>
    h.client.envelopes.$put(
      { json: { departmentId: h.departmentId, period, limitMinor } },
      { headers: { cookie } },
    );

  const availableIn = async (period: string): Promise<number | undefined> => {
    const res = await h.client.envelopes.$get({}, { headers: { cookie: h.financeCookie } });
    expect(res.status).toBe(200);
    const rows = await res.json();
    return rows.find((r) => r.departmentId === h.departmentId && r.period === period)
      ?.availableMinor;
  };

  const submit = (id: string, cookie = h.operatorCookie) =>
    h.client.documents[":id"].submit.$post({ param: { id } }, { headers: { cookie } });

  /** Submits an EXTRACTED document and returns the raw token from the one-time link. */
  const submitOk = async (id: string): Promise<string> => {
    const res = await submit(id);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { approvalLink: string };
    return body.approvalLink.split("/").pop() as string;
  };

  const reverse = (id: string, reason: string, cookie = h.financeCookie) =>
    h.client.documents[":id"].reverse.$post(
      { param: { id }, json: { reason } },
      { headers: { cookie } },
    );

  // Lazy: the client only exists after beforeAll. No cookie: the token is the credential.
  const approval = () => h.client.approvals[":token"];

  return {
    h,
    upload,
    uploadFile,
    uploadOk,
    detail,
    correct,
    discard,
    setEnvelope,
    availableIn,
    submit,
    submitOk,
    approval,
    reverse,
    setNow,
    extractCalls: () => calls,
    extractRequests: () => requests,
    setExtractDelay: (ms: number) => {
      delayMs = ms;
    },
  };
}
