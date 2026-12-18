import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OffsiteStore } from "../src/db/offsite";
import { acquireOpsLock } from "../src/db/ops-lock";
import { opsMain, runOnce } from "../src/db/ops-run";
import { netInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// Review 2(b), 7 (ADR-0015 §4, AC22.9): the run's own record decides "successful"; pruning runs
// after every run, keeps the newest BACKUP_LOCAL_KEEP copies and the newest success, and takes the
// pruned stamp's records along. Half-written ciphertexts are removed when ops starts.
const URL_ = process.env.DATABASE_URL as string;
const quiet = () => {};
const T = (h: number) => new Date(`2026-12-17T0${h}:00:30Z`);
const stamp = (h: number) => `20261217T0${h}0030Z`;

function store(failPut: boolean, keys: string[] = []): OffsiteStore {
  let size = 0;
  return {
    async put(key, _file, meta) {
      keys.push(key);
      if (failPut) throw new Error("depot unreachable");
      size = meta.size;
      return { versionId: "v1" };
    },
    async listVersions() {
      return [{ versionId: "v1", size, isLatest: true }];
    },
  };
}

describe("ops local pruning (review 2(b), 7)", () => {
  const s = setupDocumentsSuite("fake");
  const { h } = s;
  let work = "";
  let recipient = "";
  let n = 0;

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-ops-prune-"));
    recipient = await identityToRecipient(await generateX25519Identity());
    const res = await s.uploadFile(
      asFile(demoPdf("PRUNE-1"), "PRUNE-1.pdf"),
      output({ ...netInvoice(10_000, "2031-07-15"), invoiceNo: "PRUNE-1" }),
    );
    expect(res.status).toBe(201);
  });
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  const env = (extra: Record<string, string> = {}) => {
    const dir = join(work, `case-${++n}`);
    mkdirSync(dir);
    const backups = join(dir, "backups");
    return {
      backups,
      env: {
        DATABASE_URL: URL_,
        FILE_STORAGE_DIR: h.blobRoot,
        BACKUP_OUT_DIR: backups,
        OPS_STATE_DIR: join(dir, "state"),
        BACKUP_LOCK_WAIT_SEC: "0",
        BACKUP_LOCAL_KEEP: "1",
        BACKUP_S3_ENDPOINT: "https://s3.example.invalid",
        BACKUP_S3_REGION: "eu-central-003",
        BACKUP_S3_BUCKET: "spendgate-test",
        BACKUP_S3_ACCESS_KEY_ID: "placeholder-id",
        BACKUP_S3_SECRET_ACCESS_KEY: "placeholder-secret",
        BACKUP_AGE_RECIPIENT: recipient,
        ...extra,
      } as Record<string, string | undefined>,
    };
  };
  const run = (e: Record<string, string | undefined>, hour: number, failPut: boolean) =>
    runOnce(e, { now: () => T(hour), log: quiet, store: store(failPut) });

  it("failed uploads are pruned to BACKUP_LOCAL_KEEP; the newest success always stays", async () => {
    const { backups, env: e } = env();
    expect(await run(e, 1, false)).toMatchObject({ status: "ok" });
    expect(await run(e, 2, true)).toMatchObject({ status: "failed", reason: "upload_failed" });
    expect(await run(e, 3, true)).toMatchObject({ status: "failed", reason: "upload_failed" });
    const left = readdirSync(backups).filter((f) => f !== "OFFSITE-SHA256SUMS");
    expect(left.sort()).toEqual([
      stamp(1),
      `${stamp(1)}.offsite.json`,
      `${stamp(1)}.result.json`,
      stamp(3),
      `${stamp(3)}.result.json`,
    ]);
    const result = (h: number) =>
      JSON.parse(readFileSync(join(backups, `${stamp(h)}.result.json`), "utf8"));
    expect(result(1)).toEqual({ status: "ok", offsite: "configured" });
    expect(result(3)).toEqual({ status: "failed", offsite: "configured" });
    // A new success frees T1: it goes with its .offsite.json and .result.json (review 7).
    expect(await run(e, 4, false)).toMatchObject({ status: "ok" });
    expect(readdirSync(backups).sort()).toEqual([
      stamp(4),
      `${stamp(4)}.offsite.json`,
      `${stamp(4)}.result.json`,
      "OFFSITE-SHA256SUMS",
    ]);
  }, 120_000);

  it("a directory without the run's record is not a success, even with SHA256SUMS", async () => {
    const { backups, env: e } = env();
    expect(await run(e, 1, false)).toMatchObject({ status: "ok" });
    // A newer copy that looks complete by its files only (the old criterion), no record.
    mkdirSync(join(backups, stamp(2)));
    writeFileSync(join(backups, stamp(2), "SHA256SUMS"), "");
    // A lock timeout writes no directory, but pruning runs: T2 is the newest copy (keep 1),
    // T1 the newest success; both stay.
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    try {
      expect(await run(e, 3, false)).toMatchObject({ status: "failed", reason: "lock_timeout" });
    } finally {
      await lock?.release();
    }
    const dirs = readdirSync(backups).filter((f) => /Z$/.test(f));
    expect(dirs.sort()).toEqual([stamp(1), stamp(2)]);
  }, 60_000);

  it("ops removes half-written .<stamp>.tar.age files when it starts, nothing else", async () => {
    const { backups, env: e } = env({ BACKUP_OFFSITE: "disabled" });
    mkdirSync(backups, { recursive: true });
    writeFileSync(join(backups, ".20261210T000000Z.tar.age"), "half");
    writeFileSync(join(backups, "note.txt"), "keep");
    // Today's run already happened: the tour below is not due.
    mkdirSync(e.OPS_STATE_DIR as string, { recursive: true });
    const at = T(1).toISOString();
    writeFileSync(
      join(e.OPS_STATE_DIR as string, "run.json"),
      JSON.stringify({ status: "ok", lastSuccessAt: at, lastAttemptAt: at }),
    );
    const ctl = new AbortController();
    await opsMain(e, {
      now: () => T(2),
      log: quiet,
      signal: ctl.signal,
      sleep: async () => ctl.abort(),
    });
    expect(existsSync(join(backups, ".20261210T000000Z.tar.age"))).toBe(false);
    expect(readdirSync(backups)).toEqual(["note.txt"]);
  });

  // Review 3 (D3): the live check writes its own object; production's name is the default.
  it.each([
    ["unset", {}, "spendgate/backup.tar.age"],
    ["empty", { BACKUP_S3_OBJECT_KEY: "" }, "spendgate/backup.tar.age"],
    [
      "the live check's",
      { BACKUP_S3_OBJECT_KEY: "livecheck/backup.tar.age" },
      "livecheck/backup.tar.age",
    ],
  ])(
    "uploads under BACKUP_S3_OBJECT_KEY (%s)",
    async (_name, extra, expected) => {
      const keys: string[] = [];
      const { env: e } = env(extra);
      const st = await runOnce(e, { now: () => T(1), log: quiet, store: store(false, keys) });
      expect(st).toMatchObject({ status: "ok" });
      expect(keys).toEqual([expected]);
    },
    60_000,
  );

  it("an invalid BACKUP_S3_OBJECT_KEY is a configuration error by name", async () => {
    const { env: e } = env({ BACKUP_S3_OBJECT_KEY: "/spendgate/backup.tar.age" });
    await expect(runOnce(e, { now: () => T(1), log: quiet })).rejects.toThrow(
      /invalid configuration: BACKUP_S3_OBJECT_KEY$/,
    );
  });
});
