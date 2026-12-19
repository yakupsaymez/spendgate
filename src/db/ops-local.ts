import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { backupManifestSchema } from "../contracts/backup-manifest";
import { selectLocalPrune } from "../domain/backup-policy";
import type { log as defaultLog } from "../server/log";
import { describeError } from "../server/log-safe";
import { readJournal } from "./migration-gate";
import { BACKUP_FILES } from "./offsite";

/** ADR-0015 §3, AC22.9: the local plain backup of one ops run (build info, sums, verify, prune). */
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** Written whole and renamed, so a reader never sees half a file. */
export async function writeJson(dir: string, name: string, value: unknown): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `.${name}.tmp`), `${JSON.stringify(value, null, 2)}\n`);
  await rename(join(dir, `.${name}.tmp`), join(dir, name));
}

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
/** Review 2(b): the run's own record of one local backup, beside it as `<stamp>.result.json`. */
type RunResult = { status: "ok" | "failed"; offsite: "configured" | "disabled" };
const resultFile = (stamp: string) => `${stamp}.result.json`;
/** Review 7: the records that go with a stamp; pruning removes them before the directory. */
const SIDECARS = [".result.json", ".offsite.json"];

/**
 * Review 2(b), 7: after every run, its record goes beside its directory (when one was written),
 * then pruning keeps the newest BACKUP_LOCAL_KEEP copies and the newest success, whatever happened.
 */
export async function finishLocal(o: {
  outRoot: string;
  keep: number;
  stamp: string;
  result: RunResult;
  log: typeof defaultLog;
}): Promise<void> {
  try {
    if (await stat(join(o.outRoot, o.stamp)).then(Boolean, () => false)) {
      await writeJson(o.outRoot, resultFile(o.stamp), o.result);
    }
  } catch (err) {
    o.log("error", "ops.result_failed", { err: describeError(err) });
  }
  const pruned = await pruneLocal(o.outRoot, o.keep).catch((err) => {
    o.log("error", "ops.prune_failed", { err: describeError(err) });
    return [];
  });
  if (pruned.length > 0) o.log("info", "ops.pruned", { stamps: pruned.join(",") });
}

async function succeeded(outRoot: string, stamp: string): Promise<boolean> {
  try {
    const raw = JSON.parse(await readFile(join(outRoot, resultFile(stamp)), "utf8")) as RunResult;
    return raw.status === "ok";
  } catch {
    return false;
  }
}

/**
 * AC22.9, review 2(b): a local backup counts as successful only when its run recorded `ok`
 * (complete, verified and, unless offsite is off, uploaded). A directory without a record counts
 * towards `keep` and may be pruned. The newest `keep` copies and the newest success always stay.
 */
async function pruneLocal(outRoot: string, keep: number): Promise<string[]> {
  const entries = (await readdir(outRoot, { withFileTypes: true })).filter(
    (e) => e.isDirectory() && STAMP.test(e.name),
  );
  const list = await Promise.all(
    entries.map(async (e) => ({ stamp: e.name, ok: await succeeded(outRoot, e.name) })),
  );
  const doomed = selectLocalPrune(list, keep);
  for (const s of doomed) {
    for (const ext of SIDECARS) await rm(join(outRoot, `${s}${ext}`), { force: true });
    await rm(join(outRoot, s), { recursive: true, force: true });
  }
  return doomed;
}

const PARTIAL_CIPHER = /^\.\d{8}T\d{6}Z\.tar\.age$/;
/** Review 7: at start no run is in flight, so every `.<stamp>.tar.age` is a leftover. */
export async function removePartialCiphers(outRoot: string): Promise<string[]> {
  const names = await readdir(outRoot).catch(() => [] as string[]);
  const partial = names.filter((f) => PARTIAL_CIPHER.test(f));
  for (const f of partial) await rm(join(outRoot, f), { force: true });
  return partial;
}
