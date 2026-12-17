import { createHash } from "node:crypto";
import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { backupManifestSchema } from "../contracts/backup-manifest";
import { selectLocalPrune } from "../domain/backup-policy";
import { readJournal } from "./migration-gate";
import { BACKUP_FILES } from "./offsite";

/** ADR-0015 §3, AC22.9: the local plain backup of one ops run (build info, sums, verify, prune). */
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** build-info.json, then SHA256SUMS over the five data files (`shasum -a 256 -c` compatible). */
export async function addBuildInfo(dir: string): Promise<void> {
  const pkg = JSON.parse(await readFile("package.json", "utf8")) as { version: string };
  const migration = (await readJournal()).at(-1)?.tag ?? null;
  await writeFile(
    join(dir, "build-info.json"),
    `${JSON.stringify({ appVersion: pkg.version, migration })}\n`,
  );
  const lines = await Promise.all(
    BACKUP_FILES.filter((f) => f !== "SHA256SUMS").map(
      async (f) => `${sha256(await readFile(join(dir, f)))}  ${f}\n`,
    ),
  );
  await writeFile(join(dir, "SHA256SUMS"), lines.join(""), { flag: "wx" });
}

/** Re-reads every file against SHA256SUMS and parses the manifest before anything leaves. */
export async function verifyBackup(dir: string): Promise<void> {
  const lines = (await readFile(join(dir, "SHA256SUMS"), "utf8")).split("\n").filter(Boolean);
  for (const line of lines) {
    const [sum, name] = line.split("  ") as [string, string];
    if (sha256(await readFile(join(dir, name))) !== sum) throw new Error(`verify: ${name} changed`);
  }
  backupManifestSchema.parse(JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")));
}

const STAMP = /^\d{8}T\d{6}Z$/;
/** AC22.9: a local backup counts as successful when it has SHA256SUMS and no INCOMPLETE. */
export async function pruneLocal(outRoot: string, keep: number): Promise<string[]> {
  const entries = (await readdir(outRoot, { withFileTypes: true })).filter(
    (e) => e.isDirectory() && STAMP.test(e.name),
  );
  const has = (d: string, f: string) => stat(join(outRoot, d, f)).then(Boolean, () => false);
  const list = await Promise.all(
    entries.map(async (e) => ({
      stamp: e.name,
      ok: (await has(e.name, "SHA256SUMS")) && !(await has(e.name, "INCOMPLETE")),
    })),
  );
  const doomed = selectLocalPrune(list, keep);
  for (const s of doomed) await rm(join(outRoot, s), { recursive: true, force: true });
  return doomed;
}
