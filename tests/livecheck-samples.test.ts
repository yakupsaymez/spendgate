// AC26.7 (ADR-0026 §5): the sample documents of `npm run smoke -- --livecheck up --samples`, and
// what keeps the same step out of every other installation. The compose side is measured in
// tests/compose-livecheck.test.ts, the bundle in tests/server-bundle-entries.test.ts.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { type DeskRow, deskRowSchema } from "../src/contracts/desk";
import { createDb, databaseUrl } from "../src/db/client";
import { demoPdf, invoicePng, type PrintedInvoice } from "../src/db/demo-files";
import { livecheckSamples } from "../src/db/livecheck-samples";
import { runMigrations } from "../src/db/migrate";
import { documents, outboxMessages, users } from "../src/db/schema";
import { seedFirstFinance } from "../src/db/seed-production";
import { createDepartment } from "../src/server/admin-departments-store";
import { createUser } from "../src/server/admin-users-store";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { truncateTestTables } from "./db-guard";

const FINANCE = "finance@livecheck.local";
const OPERATOR = "operator@livecheck.local";
const PASSWORD = "samples-pass-of-this-run";

const scratch: string[] = [];
const tempDir = (name: string) => {
  const dir = mkdtempSync(join(tmpdir(), `spendgate-${name}-`));
  scratch.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

const blobRoot = tempDir("samples-blobs");
/** What docker-compose.livecheck.yml hands the step. */
const env = (over: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  LIVECHECK_PROJECT: "spendgate-livecheck",
  DATABASE_URL: databaseUrl(),
  FILE_STORAGE_DIR: blobRoot,
  SPENDGATE_ADMIN_PASSWORD: PASSWORD,
  ...over,
});

describe("the sample documents of the live check (AC26.7)", () => {
  const conn = createDb();
  const { db } = conn;
  const install = (email = FINANCE) => seedFirstFinance(db, { email, password: PASSWORD });
  beforeEach(async () => {
    await runMigrations();
    await truncateTestTables(db, ["sessions", "users", "departments", "documents"]);
  });
  afterAll(() => conn.close());

  const counts = async () =>
    (
      await db.execute<Record<string, number>>(sql`SELECT
        (SELECT count(*)::int FROM users) AS users,
        (SELECT count(*)::int FROM departments) AS departments,
        (SELECT count(*)::int FROM budget_envelopes) AS envelopes,
        (SELECT count(*)::int FROM documents) AS documents,
        (SELECT count(*)::int FROM audit_events) AS audit`)
    )[0];

  it("puts read PDFs and every PDF quarantine on the desk; each file opens (K3)", async () => {
    await install();
    await livecheckSamples(env());

    const never = { extract: () => Promise.reject(new Error("the live check reads no document")) };
    const app = createApp(db, never, () => new Date(), createBlobStore(blobRoot));
    const login = await app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: OPERATOR, password: PASSWORD }),
    });
    expect(login.status).toBe(200);
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] as string;
    const get = (path: string) => app.request(path, { headers: { cookie } });
    const rows: DeskRow[] = deskRowSchema.array().parse(await (await get("/desk")).json());

    expect(new Set(rows.map((r) => r.source))).toEqual(new Set(["LLM"]));
    // DISCARDED is the one state the product owner makes by hand in the live check.
    expect(new Set(rows.map((r) => r.status))).toEqual(
      new Set([
        ...["EXTRACTED", "QUARANTINED", "RESERVED", "EXPIRED"],
        ...["POSTED", "REJECTED", "REVERSED"],
      ]),
    );
    expect(new Set(rows.map((r) => r.quarantineReason).filter(Boolean))).toEqual(
      new Set(["PARSE_FAILED", "UNSUPPORTED_CONTENT", "ARITHMETIC_MISMATCH", "DUPLICATE_CONFLICT"]),
    );
    const read = rows.filter((r) => r.status === "EXTRACTED");
    for (const r of read) expect(r.netMinor, r.fileName).toBeGreaterThan(0);
    expect(new Set(read.map((r) => r.precheck?.kind))).toEqual(
      new Set(["OK", "NO_ENVELOPE", "SHORT"]),
    );
    const duplicate = rows.find((r) => r.quarantineReason === "DUPLICATE_CONFLICT");
    expect(duplicate?.registeredDocument).toMatchObject({ status: "POSTED", key: "D1" });
    const waiting = rows.filter((r) => r.status === "RESERVED");
    expect(waiting.map((r) => r.resendTargets.length).sort()).toEqual([1, 2]);
    expect(waiting.some((r) => r.manuallyCorrected)).toBe(true);

    // One of the waiting ones is a picture, so the approver's zoom has a file to work on; what it
    // prints is what the document holds.
    const pictures = rows.filter((r) => r.fileName.endsWith(".png"));
    expect(pictures.map((r) => [r.fileName, r.status])).toEqual([
      ["sample-07-waiting.png", "RESERVED"],
    ]);
    const { invoiceNo, invoiceDate, netMinor, vatMinor, grossMinor } = documents;
    const [printed] = await db
      .select({ invoiceNo, invoiceDate, netMinor, vatMinor, grossMinor })
      .from(documents)
      .where(eq(documents.id, pictures[0]?.id as string));
    for (const r of rows) {
      const file = await get(`/documents/${r.id}/file`);
      expect(file.status, r.fileName).toBe(200);
      const picture = r.fileName.endsWith(".png");
      expect(file.headers.get("content-type"), r.fileName).toBe(
        picture ? "image/png" : "application/pdf",
      );
      expect(new Uint8Array(await file.arrayBuffer()), r.fileName).toEqual(
        picture ? invoicePng(printed as PrintedInvoice) : demoPdf(r.fileName),
      );
    }
    // The approver's page opens the same file with the link alone.
    const [mail] = await db
      .select({ body: outboxMessages.body, id: outboxMessages.documentId })
      .from(outboxMessages)
      .where(eq(outboxMessages.documentId, waiting[0]?.id as string));
    const token = /\/approve\/([\w-]+)/.exec(mail?.body ?? "")?.[1];
    expect((await app.request(`/approvals/${token}`)).status).toBe(200);
    expect((await app.request(`/documents/${mail?.id}/file?approval=${token}`)).status).toBe(200);
  });

  it.each([
    ["production's project", "spendgate"],
    ["the smoke's project", "spendgate-smoke"],
    ["no project", undefined],
  ])("%s: stops before it connects to any database", async (_name, project) => {
    const nowhere = "postgres://nobody@127.0.0.1:1/none";
    await expect(
      livecheckSamples(env({ LIVECHECK_PROJECT: project, DATABASE_URL: nowhere })),
    ).rejects.toThrow(/only in the compose project spendgate-livecheck/);
  });

  it.each(["DATABASE_URL", "FILE_STORAGE_DIR", "SPENDGATE_ADMIN_PASSWORD"])(
    "a missing %s is named; no default (spendgate_dev) stands in for it",
    async (name) => {
      await expect(livecheckSamples(env({ [name]: undefined }))).rejects.toThrow(name);
    },
  );

  // Production's database has the live check's name (`spendgate`), so its content decides.
  it.each<[string, () => Promise<unknown>]>([
    ["a FINANCE account with another address", () => install("owner@example.com")],
    ["no account", async () => {}],
    [
      "a second account",
      async () => {
        await install();
        const [finance] = await db.select({ id: users.id }).from(users);
        const operator = { email: "someone@example.com", role: "OPERATOR" as const };
        await createUser(db, finance?.id as string, { ...operator, password: PASSWORD });
      },
    ],
    [
      "a department",
      async () => {
        await install();
        const [finance] = await db.select({ id: users.id }).from(users);
        const operations = { name: "Operations", approverEmail: "approver@example.com" };
        await createDepartment(db, finance?.id as string, {
          ...operations,
          backupApproverEmail: null,
        });
      },
    ],
    [
      "samples from an earlier run",
      async () => {
        await install();
        await livecheckSamples(env());
      },
    ],
  ])("a database with %s is refused and left as it was", async (_name, prepare) => {
    await prepare();
    const before = await counts();
    await expect(livecheckSamples(env())).rejects.toThrow(/not an empty live check installation/);
    expect(await counts()).toEqual(before);
  });

  it("CLI: a refusal exits 1 with its reason and never prints the password", () => {
    const run = spawnSync("node_modules/.bin/tsx", ["src/db/livecheck-samples.ts"], {
      env: { PATH: process.env.PATH, ...env({ LIVECHECK_PROJECT: "spendgate" }) },
      encoding: "utf8",
      timeout: 30_000,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("only in the compose project spendgate-livecheck");
    expect(run.stdout + run.stderr).not.toContain(PASSWORD);
  });
});

describe("npm run smoke -- --livecheck up --samples", () => {
  const SMOKE = resolve("scripts/smoke.mjs");
  const TLS = ["--tls", "--host", "livecheck.example"];

  /** Runs the script with a docker and an npm that only record their arguments, in order. */
  function up(args: string[], fail = "") {
    const dir = tempDir("livecheck-samples");
    const bin = join(dir, "bin");
    const mark = join(dir, "calls");
    mkdirSync(bin);
    const config = { services: { api: { environment: { APP_ORIGIN: "http://localhost:1" } } } };
    writeFileSync(join(dir, "config.json"), JSON.stringify(config));
    for (const tool of ["docker", "npm"]) {
      const lines = [
        "#!/bin/sh",
        `echo "${tool} $*" >> '${mark}'`,
        `case " $* " in *" cp "*) for last; do :; done; : > "$last" ;; esac`,
        `case " $* " in *" config "*) cat '${join(dir, "config.json")}' ;; esac`,
        fail ? `case "${tool} $*" in *"${fail}") exit 1 ;; esac` : "",
        `case " $* " in *" samples "*) echo "password-set:\${SPENDGATE_ADMIN_PASSWORD:+yes}" >> '${mark}' ;; esac`,
        "exit 0",
        "",
      ];
      writeFileSync(join(bin, tool), lines.join("\n"));
      chmodSync(join(bin, tool), 0o755);
    }
    const res = spawnSync(process.execPath, [SMOKE, "--livecheck", "up", ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { PATH: `${bin}:${process.env.PATH}`, HOME: dir },
      timeout: 30_000,
    });
    const calls = existsSync(mark) ? readFileSync(mark, "utf8").trim().split("\n") : [];
    const at = (end: RegExp) => calls.findIndex((c) => end.test(c));
    return {
      output: `${res.stdout}${res.stderr}`,
      calls,
      build: at(/^npm run build:samples$/),
      start: at(/ up --build -d/),
      seed: at(/ run --rm seed$/),
      samples: at(/ run --rm samples$/),
    };
  }

  it.each([
    ["plain", [] as string[]],
    ["TLS", TLS],
  ])("%s: builds the step, starts the stack, seeds FINANCE, then writes", (_name, args) => {
    const run = up([...args, "--samples"]);
    expect(run.build, run.output).toBeGreaterThan(-1);
    expect(run.start, run.output).toBeGreaterThan(run.build);
    expect(run.seed, run.output).toBeGreaterThan(run.start);
    expect(run.samples, run.output).toBeGreaterThan(run.seed);
    expect(run.calls[run.samples]).toContain("-p spendgate-livecheck ");
    // The password travels in the environment only: no argument carries it.
    expect(run.calls[run.samples + 1]).toBe("password-set:yes");
    expect(run.calls[run.samples]).not.toMatch(/password|-e /i);
  });

  it("does neither without the flag", () => {
    const run = up([]);
    expect(run.start, run.output).toBeGreaterThan(-1);
    expect([run.build, run.samples]).toEqual([-1, -1]);
  });

  it("starts nothing when the step does not build", () => {
    const run = up(["--samples"], "npm run build:samples");
    expect(run.build, run.output).toBeGreaterThan(-1);
    expect(run.start, run.output).toBe(-1);
  });

  it("TLS: writes nothing when the seed made no account (its password is not this run's)", () => {
    const run = up([...TLS, "--samples"], " run --rm seed");
    expect(run.seed, run.output).toBeGreaterThan(-1);
    expect(run.samples, run.output).toBe(-1);
  });
});
