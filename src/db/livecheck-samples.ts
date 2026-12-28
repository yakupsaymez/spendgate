import { count } from "drizzle-orm";
import { newPasswordSchema } from "../contracts/admin";
import type { DocumentFields } from "../contracts/documents";
import { periodOf } from "../domain/budget";
import { createDepartment } from "../server/admin-departments-store";
import { createUser } from "../server/admin-users-store";
import { decideToken } from "../server/approval-store";
import { type BlobStore, createBlobStore } from "../server/blob-store";
import { setLimit, submitDocument } from "../server/budget-store";
import { correctDocument } from "../server/document-correct";
import { persistExtraction } from "../server/document-store";
import type { ExtractionResult } from "../server/llm/extractor";
import { describeError, SafeMessageError } from "../server/log-safe";
import { expireDueReservations, reverseDocument } from "../server/sla-store";
import { inspectUpload } from "../server/upload-intake";
import { createDb, type Db } from "./client";
import { demoPdf, invoicePng } from "./demo-files";
import { departments, documents, users } from "./schema";
import { DEPARTMENTS, type Dept, HOUR, invoice, invoiceDate, TAX_IDS } from "./seed-demo-rows";

/*
 * AC26.7 / ADR-0026 §5: the sample documents of `npm run smoke -- --livecheck up --samples`. The
 * live check has no provider key, so an uploaded PDF is never read there (#61); this step writes
 * documents as if it had been. Everything goes through the same functions the routes call: the
 * domain gate, the duplicate gate, the file store, the budget locks. No stand-in extractor exists
 * here (PRODUCT Q5): what a PDF "says" is handed to `persistExtraction` directly.
 *
 * It never runs in production. The bundle is not in the image (vite.samples.config.ts), only
 * docker-compose.livecheck.yml has the service, and the two checks below refuse any other compose
 * project and any database that is not an empty live check installation.
 */
const PROJECT = "spendgate-livecheck";
const FINANCE = "finance@livecheck.local";
const OPERATOR = "operator@livecheck.local";
const BACKUP_APPROVER = "facilities-backup@livecheck.local";
const LIMIT_MINOR = 20_000_000;
/** Below the Engineering sample's net, so its budget preview is SHORT. */
const TIGHT_LIMIT_MINOR = 900_000;

type Kind = "ok" | "vat" | "usd" | "timeout" | "duplicate";
type Next = "leave" | "submit" | "expire" | "approve" | "reject" | "reverse";
type Sample = {
  name: string;
  dept: Dept;
  kind: Kind;
  fix?: true;
  /** A PNG that prints the invoice, not a PDF that prints its own name. */
  picture?: true;
  next: Next;
  tl: [number, number];
};

const SAMPLES: readonly Sample[] = [
  { name: "ready", dept: "Operations", kind: "ok", next: "leave", tl: [12_400, 860] },
  // Marketing gets no envelope: NO_ENVELOPE.
  { name: "no-envelope", dept: "Marketing", kind: "ok", next: "leave", tl: [4_600, 390] },
  { name: "over-budget", dept: "Engineering", kind: "ok", next: "leave", tl: [11_250, 2_300] },
  { name: "vat-mismatch", dept: "Operations", kind: "vat", next: "leave", tl: [9_600, 1_450] },
  { name: "usd", dept: "Facilities", kind: "usd", next: "leave", tl: [2_000, 180] },
  { name: "unread", dept: "Operations", kind: "timeout", next: "leave", tl: [0, 0] },
  // The approver's zoom works on a picture only (AC27.4).
  {
    name: "waiting",
    dept: "Operations",
    kind: "ok",
    picture: true,
    next: "submit",
    tl: [18_900, 1_700],
  },
  // Facilities has a backup approver: two links.
  { name: "fixed", dept: "Facilities", kind: "vat", fix: true, next: "submit", tl: [6_650, 340] },
  { name: "expired", dept: "Operations", kind: "ok", next: "expire", tl: [5_550, 270] },
  { name: "approved", dept: "Operations", kind: "ok", next: "approve", tl: [21_000, 1_900] },
  { name: "rejected", dept: "Facilities", kind: "ok", next: "reject", tl: [4_400, 150] },
  { name: "reversed", dept: "Operations", kind: "ok", next: "reverse", tl: [6_900, 440] },
  // Reads the approved invoice again, written differently (D1).
  { name: "duplicate", dept: "Operations", kind: "duplicate", next: "leave", tl: [21_000, 1_900] },
];

/** The value of a step that must succeed; its error code is a fixed name, never a value. */
function done<T extends { ok: boolean }>(step: string, outcome: T): Extract<T, { ok: true }> {
  if (outcome.ok) return outcome as Extract<T, { ok: true }>;
  throw new SafeMessageError(`${step}: ${(outcome as { error?: string }).error}`);
}
function ok(step: string, outcome: string): void {
  if (outcome !== "OK") throw new SafeMessageError(`${step}: ${outcome}`);
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new SafeMessageError(`missing env: ${name}`);
  return value;
}

/** The database is called `spendgate` in production too, so what it holds decides, not its name. */
async function emptyInstallation(db: Db): Promise<string> {
  const accounts = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .limit(2);
  const [d] = await db.select({ n: count() }).from(departments);
  const [doc] = await db.select({ n: count() }).from(documents);
  const [finance] = accounts;
  const alone = accounts.length === 1 && finance?.email === FINANCE && finance.role === "FINANCE";
  if (!finance || !alone || d?.n !== 0 || doc?.n !== 0) {
    throw new SafeMessageError("refused: the database is not an empty live check installation");
  }
  return finance.id;
}

type Raw = ReturnType<typeof invoice>;

/** The invoice as an operator corrects it: the misread VAT of line 2 put right. */
const corrected = ({ currency: _, ...raw }: Raw, departmentId: string): DocumentFields => ({
  ...raw,
  departmentId,
  lines: raw.lines.map((l, i) => (i === 1 ? { ...l, vatMinor: l.netMinor / 10 } : l)),
});

async function writeSamples(db: Db, blobs: BlobStore, financeId: string, password: string) {
  const account = { email: OPERATOR, role: "OPERATOR" as const, password };
  const operator = done("operator", await createUser(db, financeId, account)).user.id;
  const today = new Date();
  const period = periodOf(invoiceDate(today, 0, 0));
  const ids = new Map<Dept, string>();
  for (const { name, approverEmail } of DEPARTMENTS) {
    const backupApproverEmail = name === "Facilities" ? BACKUP_APPROVER : null;
    const input = { name, approverEmail, backupApproverEmail };
    const { department } = done(name, await createDepartment(db, financeId, input));
    ids.set(name, department.id);
    if (name === "Marketing") continue;
    const limitMinor = name === "Engineering" ? TIGHT_LIMIT_MINOR : LIMIT_MINOR;
    ok(name, await setLimit(db, { departmentId: department.id, period, limitMinor }));
  }

  const approvedAt = SAMPLES.findIndex((s) => s.name === "approved");
  for (const [i, sample] of SAMPLES.entries()) {
    const { name, dept, kind, tl } = sample;
    const departmentId = ids.get(dept) as string;
    const copied = kind === "duplicate";
    const n = copied ? approvedAt : i;
    const no = `${copied ? "smp-" : "SMP"}${period.replace("-", "")}${String(n + 1).padStart(4, "0")}`;
    const taxId = TAX_IDS[n % TAX_IDS.length] as string;
    const reading = kind === "duplicate" || kind === "timeout" ? "ok" : kind;
    const raw = invoice(no, taxId, invoiceDate(today, 0, n), tl[0], tl[1], reading);
    const fileName = `sample-${String(i + 1).padStart(2, "0")}-${name}.${sample.picture ? "png" : "pdf"}`;
    const bytes = sample.picture ? invoicePng(raw) : demoPdf(fileName);
    // K3: the bytes go to the store the way an upload's do, so the file opens in the browser.
    const upload = done(name, await inspectUpload(new File([bytes], fileName)));
    const base = {
      ...{ departmentId, uploadedBy: operator, fileName, source: "LLM" as const },
      file: upload.file,
      storeFile: () => blobs.put(upload.file.sha256, upload.bytes),
    };
    const result: ExtractionResult =
      kind === "timeout" ? { ok: false, reason: "TIMEOUT" } : { ok: true, raw };
    const { id } = done(name, await persistExtraction(db, base, result));
    if (sample.fix) ok(name, await correctDocument(db, id, corrected(raw, departmentId), operator));
    await follow(db, id, sample, { operator, financeId });
  }
}

/** What happens to a sample after the gate, in the order a user would do it. */
async function follow(
  db: Db,
  id: string,
  { name, next }: Sample,
  { operator, financeId }: { operator: string; financeId: string },
) {
  if (next === "leave") return;
  // A1: 72 hours. Only the expired sample was submitted in the past.
  const at = new Date(Date.now() - (next === "expire" ? 73 * HOUR : 0));
  const { approvalLink } = done(name, await submitDocument(db, id, operator, at));
  if (next === "submit") return;
  if (next === "expire") {
    await expireDueReservations(db, new Date());
    return;
  }
  const token = approvalLink.split("/").at(-1) as string;
  const decision = next === "reject" ? "REJECT" : "APPROVE";
  const decided = await decideToken(db, token, decision, new Date());
  if (typeof decided === "string") throw new SafeMessageError(`${name}: ${decided}`);
  if (next === "reverse") {
    ok(name, await reverseDocument(db, id, financeId, "Yanlış dönem; yeniden kesilecek"));
  }
}

/** Writes the samples once, into an empty live check installation only; returns how many. */
export async function livecheckSamples(env: NodeJS.ProcessEnv): Promise<number> {
  if (env.LIVECHECK_PROJECT !== PROJECT) {
    throw new SafeMessageError(
      `refused: samples are written only in the compose project ${PROJECT}`,
    );
  }
  // Named one by one: the usual defaults would point at spendgate_dev.
  const url = required(env, "DATABASE_URL");
  const blobs = createBlobStore(required(env, "FILE_STORAGE_DIR"));
  const password = newPasswordSchema.safeParse(required(env, "SPENDGATE_ADMIN_PASSWORD"));
  if (!password.success) throw new SafeMessageError("SPENDGATE_ADMIN_PASSWORD: 12–256 characters");
  const { db, close } = createDb(url);
  try {
    await writeSamples(db, blobs, await emptyInstallation(db), password.data);
    return SAMPLES.length;
  } finally {
    await close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const n = await livecheckSamples(process.env);
    console.log(`livecheck: ${n} sample documents; OPERATOR ${OPERATOR}, the FINANCE password`);
  } catch (err) {
    console.error(`livecheck samples: ${describeError(err)}`);
    process.exitCode = 1;
  }
}
