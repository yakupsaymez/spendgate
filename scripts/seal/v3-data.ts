// Slice 24 seal drill: what v3's own code says about data that came from the v2.0.0 backup (AC24.1,
// AC24.2). Runs inside the v3 clone, on the drill's copies only; tests/seal-upgrade.test.ts runs the
// same functions on synthetic v2 rows. It proves the code, not the container image (ADR-0021 §1).
//
//   DATABASE_URL=… npx tsx scripts/seal/v3-data.ts carried <v2 manifest.json> <storage>
//   DATABASE_URL=… npx tsx scripts/seal/v3-data.ts approve <storage>
//   DATABASE_URL=… npx tsx scripts/seal/v3-data.ts expire <storage>
//
// It prints JSON facts; an approval token never appears in them.
import { deepStrictEqual } from "node:assert";
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { type BackupManifest, backupManifestSchema } from "../../src/contracts/backup-manifest";
import { checkBlobs, collectManifest } from "../../src/db/backup-manifest";
import { createDb, databaseUrl } from "../../src/db/client";
import { compareManifests, type RestoreProblem } from "../../src/domain/backup-manifest";
import { createApp } from "../../src/server/app";
import { createBlobStore } from "../../src/server/blob-store";

/** Before the backup's RESERVED token expires (2026-12-11 02:49 +03). */
export const BEFORE_EXPIRY = new Date("2026-12-10T12:00:00+03:00");
/** The account tests/restore-drill-fixture.test.ts left in the archived backup. */
const OPERATOR = { email: "operator@test.local", password: "operator-pass-123" };

const APPEND_ONLY = ["public.ledger_entries", "public.audit_events", "public.admin_events"];

/**
 * What the upgrade must carry over unchanged: each envelope's ledger sum, the row counts of the
 * append-only tables (`admin_events` is new in v3, so it must be empty) and every file record.
 */
export function compareCarried(before: BackupManifest, after: BackupManifest): RestoreProblem[] {
  const carried = (m: BackupManifest) => ({
    ...m,
    tables: Object.fromEntries(APPEND_ONLY.map((name) => [name, m.tables[name] ?? 0])),
  });
  return compareManifests(carried(before), carried(after));
}

/** AC24.1 step 3: throws with every difference, a missing or changed file included. */
export async function carried(url: string, manifestFile: string, storage: string) {
  const before = backupManifestSchema.parse(JSON.parse(await readFile(manifestFile, "utf8")));
  const after = await collectManifest(url);
  const problems = [...compareCarried(before, after), ...(await checkBlobs(before, storage))];
  deepStrictEqual(problems, [], "yükseltme veriyi değiştirdi");
  const { envelopes, blobs, tables } = after;
  return { envelopes: Object.values(envelopes).sort(), blobs: blobs.length, tables };
}

type Row = Record<string, unknown>;

/** The app with one clock, on one database; the LLM is never reached. */
async function withApp<T>(
  url: string,
  storage: string,
  now: () => Date,
  run: (
    app: ReturnType<typeof createApp>,
    rows: (q: ReturnType<typeof sql>) => Promise<Row[]>,
  ) => T,
): Promise<Awaited<T>> {
  const { db, close } = createDb(url);
  const extractor = {
    extract: () => Promise.reject(new Error("the seal drill never extracts")),
  };
  try {
    const app = createApp(db, extractor, now, createBlobStore(storage));
    return await run(app, async (query) => [...(await db.execute<Row>(query))]);
  } finally {
    await close();
  }
}

const STATE = sql`SELECT
  (SELECT count(*)::int FROM ledger_entries) AS entries,
  (SELECT coalesce(sum(amount_minor), 0)::int FROM ledger_entries) AS "sumMinor",
  (SELECT count(*)::int FROM documents) AS documents,
  (SELECT count(*)::int FROM documents
    WHERE source = 'LLM' AND signature_status = 'NOT_CHECKED') AS "llmNotChecked"`;
const statusOf = (id: unknown) => sql`SELECT status FROM documents WHERE id = ${id}`;

/** The one RESERVED document with its old link, exactly as v2 left them. */
async function reserved(rows: (q: ReturnType<typeof sql>) => Promise<Row[]>) {
  const found = await rows(sql`SELECT d.id, o.body, r.amount_minor::int AS "amountMinor"
    FROM documents d
    JOIN reservations r ON r.document_id = d.id AND r.released_at IS NULL
    JOIN outbox_messages o ON o.document_id = d.id
    WHERE d.status = 'RESERVED'`);
  deepStrictEqual(found.length, 1, "tek token'lı tek RESERVED belge beklenir");
  const [doc] = found as [Row];
  const token = /\/approve\/([\w-]+)/.exec(String(doc.body))?.[1];
  if (!token) throw new Error("eski link outbox gövdesinde yok");
  return { id: doc.id, amountMinor: Number(doc.amountMinor), link: `/approvals/${token}` };
}

/** AC24.2: with the clock before the deadline the old link still approves the old document. */
export function approveOldLink(url: string, storage: string, now = BEFORE_EXPIRY) {
  return withApp(
    url,
    storage,
    () => now,
    async (app, rows) => {
      const [before] = await rows(STATE);
      deepStrictEqual(before?.llmNotChecked, before?.documents, "her belge LLM ve NOT_CHECKED");
      const doc = await reserved(rows);
      const view = await app.request(doc.link);
      const { source } = (await view.json()) as { source?: string };
      const approve = await app.request(`${doc.link}/approve`, { method: "POST" });
      const [status] = await rows(statusOf(doc.id));
      const [after] = await rows(STATE);
      const facts = {
        documents: before?.documents,
        view: view.status,
        source,
        approve: approve.status,
        status: status?.status,
        addedEntries: Number(after?.entries) - Number(before?.entries),
        addedMinor: Number(after?.sumMinor) - Number(before?.sumMinor),
      };
      deepStrictEqual(facts, {
        ...{ documents: before?.documents, view: 200, source: "LLM", approve: 200 },
        ...{ status: "POSTED", addedEntries: 1, addedMinor: doc.amountMinor },
      });
      return facts;
    },
  );
}

/** AC24.2: with the real clock the same link is gone, and the old EXPIRED document goes out again. */
export function expireAndResubmit(url: string, storage: string, operator = OPERATOR) {
  return withApp(
    url,
    storage,
    () => new Date(),
    async (app, rows) => {
      const [before] = await rows(STATE);
      const old = await rows(sql`SELECT id FROM documents WHERE status = 'EXPIRED'`);
      deepStrictEqual(old.length, 1, "yedekte tek EXPIRED belge beklenir");
      const doc = await reserved(rows);
      const view = await app.request(doc.link);
      const approve = await app.request(`${doc.link}/approve`, { method: "POST" });
      const [status] = await rows(statusOf(doc.id));

      const login = await app.request("/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(operator),
      });
      const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
      const submit = await app.request(`/documents/${old[0]?.id}/submit`, {
        method: "POST",
        headers: { cookie },
      });
      const [resubmitted] = await rows(statusOf(old[0]?.id));
      const [after] = await rows(STATE);
      const facts = {
        view: view.status,
        approve: approve.status,
        status: status?.status,
        submit: submit.status,
        resubmitted: resubmitted?.status,
        addedEntries: Number(after?.entries) - Number(before?.entries),
      };
      deepStrictEqual(facts, {
        ...{ view: 410, approve: 410, status: "EXPIRED" },
        ...{ submit: 200, resubmitted: "RESERVED", addedEntries: 0 },
      });
      return facts;
    },
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [command, ...args] = process.argv.slice(2) as [string, string, string];
  const url = databaseUrl();
  const commands: Record<string, () => Promise<unknown>> = {
    carried: () => carried(url, ...(args as unknown as [string, string])),
    approve: () => approveOldLink(url, args[0] as string),
    expire: () => expireAndResubmit(url, args[0] as string),
  };
  const run = commands[command];
  if (!run) throw new Error("usage: v3-data.ts carried|approve|expire");
  console.log(`v3-data ${command}: ${JSON.stringify(await run())}`);
}
