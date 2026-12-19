import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decryptBackup, type OffsiteStore } from "../src/db/offsite";
import { acquireOpsLock } from "../src/db/ops-lock";
import { opsMain, runOnce, tick } from "../src/db/ops-run";
import type { LogField } from "../src/server/log";
import { netInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite } from "./harness";

// ADR-0015 §3–§4, §8 (C5): one scheduled run of the ops service against spendgate_test.
const URL_ = process.env.DATABASE_URL as string;
type Line = { level: string; msg: string; fields: Record<string, LogField> };

function capture() {
  const lines: Line[] = [];
  const log = (
    level: "info" | "warn" | "error",
    msg: string,
    fields: Record<string, LogField> = {},
  ) => void lines.push({ level, msg, fields });
  const steps = () => lines.filter((l) => l.msg === "ops.step").map((l) => l.fields.step);
  return { lines, log, steps };
}

function store(opts: { failPut?: boolean } = {}) {
  const puts: { file: string; bytes: Buffer }[] = [];
  let size = 0;
  let seenState: unknown = null;
  let stateDir = "";
  const s: OffsiteStore = {
    async put(_key, file, meta) {
      seenState = JSON.parse(readFileSync(join(stateDir, "run.json"), "utf8"));
      if (opts.failPut) throw new Error("depot unreachable");
      puts.push({ file, bytes: readFileSync(file) });
      size = meta.size;
      return { versionId: `v${puts.length}` };
    },
    async listVersions() {
      return [{ versionId: `v${puts.length}`, size, isLatest: true }];
    },
  };
  return { s, puts, running: () => seenState, setStateDir: (d: string) => (stateDir = d) };
}

const readState = (dir: string) => JSON.parse(readFileSync(join(dir, "run.json"), "utf8"));
const STEPS = ["backup", "build-info", "verify", "encrypt", "upload", "prune", "mark", "clean"];

describe("ops run (ADR-0015 §3, §4, §8)", () => {
  const s = setupDocumentsSuite("fake");
  const { h } = s;
  let work = "";
  let identity = "";
  let n = 0;
  const NOW = new Date("2026-12-17T00:00:30Z");

  const env = (extra: Record<string, string> = {}) => {
    const dir = join(work, `case-${++n}`);
    mkdirSync(dir);
    return {
      dir,
      env: {
        DATABASE_URL: URL_,
        FILE_STORAGE_DIR: h.blobRoot,
        BACKUP_OUT_DIR: join(dir, "backups"),
        OPS_STATE_DIR: join(dir, "state"),
        BACKUP_LOCK_WAIT_SEC: "0",
        BACKUP_S3_ENDPOINT: "https://s3.example.invalid",
        BACKUP_S3_REGION: "eu-central-003",
        BACKUP_S3_BUCKET: "spendgate-test",
        BACKUP_S3_ACCESS_KEY_ID: "placeholder-id",
        BACKUP_S3_SECRET_ACCESS_KEY: "placeholder-secret",
        BACKUP_AGE_RECIPIENT: "",
        ...extra,
      } as Record<string, string | undefined>,
    };
  };

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-ops-"));
    identity = await generateX25519Identity();
    const res = await s.uploadFile(
      asFile(demoPdf("OPS-1"), "OPS-1.pdf"),
      output({ ...netInvoice(10_000, "2031-07-15"), invoiceNo: "OPS-1" }),
    );
    expect(res.status).toBe(201);
  });
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  const withRecipient = async (extra: Record<string, string> = {}) =>
    env({ BACKUP_AGE_RECIPIENT: await identityToRecipient(identity), ...extra });

  it("runs the steps in order, uploads the encrypted backup and records success", async () => {
    const { dir, env: e } = await withRecipient();
    const st = store();
    st.setStateDir(join(dir, "state"));
    const cap = capture();
    const state = await runOnce(e, { store: st.s, now: () => NOW, log: cap.log });
    expect(cap.steps()).toEqual(STEPS);
    expect(state).toMatchObject({ status: "ok", stamp: "20261217T000030Z", versionId: "v1" });
    expect(readState(join(dir, "state"))).toEqual(state);
    // B6: the running record is on disk while the run is in progress.
    expect(st.running()).toMatchObject({ status: "running", stamp: "20261217T000030Z" });
    // The plain backup stays local with build-info.json in SHA256SUMS; the ciphertext does not.
    const out = join(dir, "backups", "20261217T000030Z");
    const sums = spawnSync("shasum", ["-a", "256", "-c", "SHA256SUMS"], {
      cwd: out,
      encoding: "utf8",
    });
    expect(sums.status, sums.stderr).toBe(0);
    expect(sums.stdout).toContain("build-info.json: OK");
    const info = JSON.parse(readFileSync(join(out, "build-info.json"), "utf8"));
    expect(info).toEqual({
      appVersion: expect.any(String),
      migration: expect.stringMatching(/^\d{4}_/),
    });
    expect(readdirSync(join(dir, "backups")).sort()).toEqual([
      "20261217T000030Z",
      "20261217T000030Z.offsite.json",
      "20261217T000030Z.result.json",
      "OFFSITE-SHA256SUMS",
    ]);
    // What went to the depot decrypts to the same five files.
    const enc = join(dir, "uploaded.tar.age");
    writeFileSync(enc, st.puts[0]?.bytes ?? Buffer.alloc(0));
    expect(st.puts[0]?.bytes.subarray(0, 21).toString()).toBe("age-encryption.org/v1");
    await decryptBackup(enc, identity, join(dir, "restored"));
    expect(readFileSync(join(dir, "restored", "manifest.json"))).toEqual(
      readFileSync(join(out, "manifest.json")),
    );
    // Dry clean counts go to one JSON line only (owner decision 1). The certificate is the
    // tour's job, not the run's (review 5, tests/ops-cert.test.ts).
    expect(cap.lines.filter((l) => l.msg === "ops.retention")).toHaveLength(1);
    expect(existsSync(join(dir, "state", "cert.json"))).toBe(false);
  }, 60_000);

  it("a failed upload fails the run and retention:mark does not run", async () => {
    const { dir, env: e } = await withRecipient();
    const st = store({ failPut: true });
    st.setStateDir(join(dir, "state"));
    const cap = capture();
    const state = await runOnce(e, { store: st.s, now: () => NOW, log: cap.log });
    expect(state).toMatchObject({ status: "failed", reason: "upload_failed", lastSuccessAt: null });
    expect(cap.steps()).not.toContain("mark");
    // Review 2(b): pruning runs after a failed run too (tests/ops-prune.test.ts).
    expect(cap.steps()).toContain("prune");
    expect(existsSync(join(dir, "backups", "OFFSITE-SHA256SUMS"))).toBe(false);
    // The local plain backup is kept with its failed record; no ciphertext is left behind.
    expect(readdirSync(join(dir, "backups")).sort()).toEqual([
      "20261217T000030Z",
      "20261217T000030Z.result.json",
    ]);
  }, 60_000);

  it("an INCOMPLETE backup (3) is not uploaded and the run fails", async () => {
    const broken = join(work, "broken-store");
    spawnSync("cp", ["-R", h.blobRoot, broken]);
    const victim = readdirSync(broken).find((d) => /^[0-9a-f]{2}$/.test(d)) as string;
    unlinkSync(join(broken, victim, readdirSync(join(broken, victim))[0] as string));
    const { dir, env: e } = await withRecipient({ FILE_STORAGE_DIR: broken });
    const st = store();
    st.setStateDir(join(dir, "state"));
    const state = await runOnce(e, { store: st.s, now: () => NOW, log: capture().log });
    expect(state).toMatchObject({ status: "failed", reason: "incomplete" });
    expect(st.puts).toEqual([]);
  }, 60_000);

  it("a lock timeout (5) is not uploaded and the run fails", async () => {
    const { dir, env: e } = await withRecipient();
    const st = store();
    st.setStateDir(join(dir, "state"));
    const lock = await acquireOpsLock(URL_, { waitMs: 0 });
    try {
      const state = await runOnce(e, { store: st.s, now: () => NOW, log: capture().log });
      expect(state).toMatchObject({ status: "failed", reason: "lock_timeout" });
    } finally {
      await lock?.release();
    }
    expect(st.puts).toEqual([]);
  }, 60_000);

  it("BACKUP_OFFSITE=disabled takes a local backup only", async () => {
    const { dir, env: e } = env({
      BACKUP_OFFSITE: "disabled",
      BACKUP_S3_ENDPOINT: "",
      BACKUP_S3_SECRET_ACCESS_KEY: "",
    });
    const cap = capture();
    const state = await runOnce(e, { now: () => NOW, log: cap.log });
    expect(state).toMatchObject({ status: "ok", offsite: "disabled" });
    expect(cap.steps()).toEqual(STEPS.filter((x) => x !== "encrypt" && x !== "upload"));
    expect(existsSync(join(dir, "backups", "OFFSITE-SHA256SUMS"))).toBe(false);
  }, 60_000);

  it("AC22.9: local pruning keeps BACKUP_LOCAL_KEEP and never the newest success", async () => {
    const { dir, env: e } = env({ BACKUP_OFFSITE: "disabled", BACKUP_LOCAL_KEEP: "1" });
    const old = join(dir, "backups", "20261210T000000Z");
    mkdirSync(old, { recursive: true });
    await runOnce(e, { now: () => NOW, log: capture().log });
    expect(readdirSync(join(dir, "backups")).sort()).toEqual([
      "20261217T000030Z",
      "20261217T000030Z.result.json",
    ]);
  }, 60_000);

  it("the scheduler tour runs once per daily slot", async () => {
    const { dir, env: e } = env({ BACKUP_OFFSITE: "disabled", BACKUP_DAILY_AT: "03:00" });
    const cap = capture();
    expect(await tick(e, { now: () => NOW, log: cap.log })).toMatchObject({ status: "ok" });
    const later = new Date("2026-12-17T00:05:00Z");
    expect(await tick(e, { now: () => later, log: cap.log })).toBeNull();
    expect(readdirSync(join(dir, "backups")).filter((f) => !f.endsWith(".json"))).toEqual([
      "20261217T000030Z",
    ]);
  }, 60_000);
});

describe("E3: a configuration error never exits and never backs up", () => {
  it("logs the missing names once, writes config_error and waits", async () => {
    const dir = mkdtempSync(join(tmpdir(), "spendgate-ops-cfg-"));
    try {
      const cap = capture();
      const ctl = new AbortController();
      let sleeps = 0;
      const sleep = async () => {
        if (++sleeps === 3) ctl.abort();
      };
      await opsMain(
        {
          DATABASE_URL: URL_,
          OPS_STATE_DIR: join(dir, "state"),
          BACKUP_OUT_DIR: join(dir, "backups"),
          BACKUP_S3_BUCKET: "b",
          BACKUP_S3_SECRET_ACCESS_KEY: "do-not-log-me",
        },
        { now: () => new Date("2026-12-17T00:00:30Z"), log: cap.log, sleep, signal: ctl.signal },
      );
      expect(sleeps).toBe(3);
      const errors = cap.lines.filter((l) => l.msg === "ops.config_error");
      expect(errors).toHaveLength(1);
      expect(String(errors[0]?.fields.missing).split(",").sort()).toEqual([
        "BACKUP_AGE_RECIPIENT",
        "BACKUP_S3_ACCESS_KEY_ID",
        "BACKUP_S3_ENDPOINT",
        "BACKUP_S3_REGION",
        "FILE_STORAGE_DIR",
      ]);
      expect(JSON.stringify(cap.lines)).not.toContain("do-not-log-me");
      expect(readState(join(dir, "state"))).toMatchObject({ status: "config_error" });
      expect(existsSync(join(dir, "backups"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
