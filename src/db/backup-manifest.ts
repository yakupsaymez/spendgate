import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { type BackupManifest, backupManifestSchema } from "../contracts/backup-manifest";
import {
  compareManifests,
  INCOMPLETE_EXIT_CODE,
  type RestoreProblem,
} from "../domain/backup-manifest";

const IDENT = /^[a-z_][a-z0-9_]*$/;
const KEY = /^[0-9a-f]{2}\/[0-9a-f]{64}$/;
/** Purged by the worker and expiring by design: never a restore criterion. */
const EXCLUDED = new Set(["public.sessions"]);

/** One consistent read-only snapshot of the database's restore criteria (ADR-0007). */
export async function collectManifest(url: string): Promise<BackupManifest> {
  const sql = postgres(url, { onnotice: () => {}, max: 1 });
  try {
    return await sql.begin("ISOLATION LEVEL REPEATABLE READ READ ONLY", async (tx) => {
      const [db] = await tx<{ name: string }[]>`SELECT current_database() AS name`;
      const names = await tx<{ schema: string; table: string }[]>`
        SELECT table_schema AS schema, table_name AS table FROM information_schema.tables
        WHERE table_type = 'BASE TABLE'
          AND (table_schema = 'public'
            OR (table_schema = 'drizzle' AND table_name = '__drizzle_migrations'))
        ORDER BY 1, 2`;
      const tables: Record<string, number> = {};
      for (const { schema, table } of names) {
        const name = `${schema}.${table}`;
        if (EXCLUDED.has(name)) continue;
        if (!IDENT.test(schema) || !IDENT.test(table)) throw new Error(`unexpected table ${name}`);
        const [row] = await tx.unsafe<{ n: number }[]>(
          `SELECT count(*)::int AS n FROM "${schema}"."${table}"`,
        );
        tables[name] = row?.n ?? 0;
      }
      const sums = await tx<{ id: string; net: string }[]>`
        SELECT e.id, COALESCE(SUM(l.amount_minor), 0)::text AS net
        FROM budget_envelopes e LEFT JOIN ledger_entries l ON l.envelope_id = e.id
        GROUP BY e.id ORDER BY e.id`;
      // AC20.7 (ADR-0013 §6): a marked row's file is expected missing; a key still counts while
      // any unmarked row points at it.
      const blobs = await tx<{ key: string; sha256: string }[]>`
        SELECT DISTINCT file_storage_key AS key, file_sha256 AS sha256 FROM documents
        WHERE file_storage_key IS NOT NULL AND file_purged_at IS NULL ORDER BY 1`;
      return backupManifestSchema.parse({
        version: 1,
        database: db?.name ?? "",
        tables,
        envelopes: Object.fromEntries(sums.map((s) => [s.id, s.net])),
        blobs: blobs.map((b) => ({ key: b.key, sha256: b.sha256 })),
        incomplete: [],
      });
    });
  } finally {
    await sql.end();
  }
}

/** Each recorded file exists under `storageRoot` and still hashes to its file_sha256. */
async function checkBlobs(
  manifest: BackupManifest,
  storageRoot: string,
): Promise<RestoreProblem[]> {
  const problems: RestoreProblem[] = [];
  for (const { key, sha256 } of manifest.blobs) {
    if (!KEY.test(key)) throw new Error(`invalid storage key ${key}`);
    const bytes = await readFile(join(storageRoot, key)).catch(() => null);
    if (!bytes) {
      problems.push({ kind: "MISSING_BLOB", detail: key });
      continue;
    }
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (actual !== sha256) {
      problems.push({ kind: "HASH_MISMATCH", detail: `${key}: expected ${sha256}, got ${actual}` });
    }
  }
  return problems;
}

/** AC12.3: the restored database and store against the manifest the backup wrote. */
export async function verifyRestore(
  manifest: BackupManifest,
  url: string,
  storageRoot: string,
): Promise<RestoreProblem[]> {
  return [
    ...compareManifests(manifest, await collectManifest(url)),
    ...(await checkBlobs(manifest, storageRoot)),
  ];
}

async function cli(args: string[]): Promise<number> {
  const [command, ...rest] = args;
  if (command === "write" && rest.length === 2) {
    const [url, storage] = rest as [string, string];
    const manifest = await collectManifest(url);
    // A source store that is already broken still gets its manifest, with the broken keys in it;
    // the distinct exit code marks the backup INCOMPLETE (backup.sh, ADR-0007).
    const broken = await checkBlobs(manifest, storage);
    manifest.incomplete = broken.map((p) => ({
      kind: p.kind as "MISSING_BLOB" | "HASH_MISMATCH",
      detail: p.detail,
    }));
    process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
    for (const p of broken) console.error(`${p.kind} ${p.detail}`);
    return broken.length > 0 ? INCOMPLETE_EXIT_CODE : 0;
  }
  if (command === "verify" && (rest.length === 3 || rest.length === 5)) {
    const [file, url, storage, flag, sourceUrl] = rest as [
      string,
      string,
      string,
      string?,
      string?,
    ];
    if (rest.length === 5 && flag !== "--source-url") return usage();
    const manifest = backupManifestSchema.parse(JSON.parse(await readFile(file, "utf8")));
    const problems = await verifyRestore(manifest, url, storage);
    // Optional extra: the live source too (it may have moved on since the backup).
    if (sourceUrl) {
      const live = compareManifests(manifest, await collectManifest(sourceUrl));
      problems.push(...live.map((p) => ({ ...p, detail: `source: ${p.detail}` })));
    }
    const tables = Object.entries(manifest.tables).map(([t, n]) => `  rows ${t} = ${n}`);
    const sums = Object.entries(manifest.envelopes).map(
      ([e, s]) => `  net_ledger_minor ${e} = ${s}`,
    );
    console.log([...tables, ...sums, `  blobs verified: ${manifest.blobs.length}`].join("\n"));
    for (const p of problems) console.error(`${p.kind} ${p.detail}`);
    console.log(
      problems.length === 0
        ? "restore verify: OK"
        : `restore verify: ${problems.length} problem(s)`,
    );
    return problems.length === 0 ? 0 : 1;
  }
  return usage();
}

function usage(): number {
  console.error(
    "usage: backup-manifest write <db-url> <storage-dir>\n" +
      "       backup-manifest verify <manifest.json> <db-url> <storage-dir> [--source-url <db-url>]",
  );
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await cli(process.argv.slice(2));
}
