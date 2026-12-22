import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BACKUP_FILES, encryptBackup } from "../src/db/offsite";
import { LINKED_BODY, REFUSED, sealedTar } from "./tar-fixture";

// B4, C5 open item: the machine-loss path. A read-only key downloads one version, the bytes are
// checked against the server-written sha256 and against the one OFFSITE-SHA256SUMS line of their
// stamp (the other lines' files are gone with the machine), stock `age -d` decrypts, and the five
// files are verified before restore-drill.sh --from is named. No network but a loopback S3.
const STAMP = "20261217T030000Z";
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

describe("scripts/restore-offsite.sh (B4)", () => {
  let work = "";
  let identityFile = "";
  let shimDir = "";
  let recipient = "";
  let container: Buffer = Buffer.alloc(0);
  let n = 0;
  // Review 3 (D3): two object names live in the bucket; every request path is recorded.
  const KEYS = ["spendgate/backup.tar.age", "livecheck/backup.tar.age"];
  const paths: string[] = [];
  const server = createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0] ?? "";
    paths.push(path);
    if (!KEYS.some((k) => path === `/spendgate-test/${k}`)) {
      res.writeHead(404).end();
      return;
    }
    res
      .writeHead(200, {
        "x-amz-version-id": "ver-9",
        "x-amz-meta-sha256": sha256(container),
        "x-amz-meta-stamp": STAMP,
        "content-length": String(container.length),
        etag: '"e"',
      })
      .end(req.method === "GET" ? container : undefined);
  });
  let endpoint = "";

  beforeAll(async () => {
    work = mkdtempSync(join(tmpdir(), "spendgate-restore-offsite-"));
    const identity = await generateX25519Identity();
    identityFile = join(work, "identity.txt");
    writeFileSync(identityFile, `${identity}\n`, { mode: 0o600 });
    const plain = join(work, "plain");
    mkdirSync(plain);
    for (const f of BACKUP_FILES.filter((x) => x !== "SHA256SUMS")) {
      writeFileSync(join(plain, f), `${f} of ${STAMP}\n`);
    }
    const sums = BACKUP_FILES.filter((f) => f !== "SHA256SUMS").map(
      (f) => `${sha256(readFileSync(join(plain, f)))}  ${f}\n`,
    );
    writeFileSync(join(plain, "SHA256SUMS"), sums.join(""));
    recipient = await identityToRecipient(identity);
    await encryptBackup(plain, recipient, join(work, "c.age"));
    container = readFileSync(join(work, "c.age"));
    // Stock `age` is not on this machine or in CI; a stand-in with the same -d -i -o interface.
    shimDir = join(work, "bin");
    mkdirSync(shimDir);
    const lib = resolve("node_modules/age-encryption/dist/index.js");
    writeFileSync(
      join(shimDir, "age"),
      [
        "#!/usr/bin/env node",
        `import { Decrypter } from ${JSON.stringify(lib)};`,
        'import { readFileSync, writeFileSync } from "node:fs";',
        "const a = process.argv.slice(2);",
        "const at = (f) => a[a.indexOf(f) + 1];",
        'if (a[0] !== "-d") process.exit(2);',
        "const d = new Decrypter();",
        'd.addIdentity(readFileSync(at("-i"), "utf8").trim());',
        'writeFileSync(at("-o"), await d.decrypt(readFileSync(a.at(-1))), { flag: "wx" });',
        "",
      ].join("\n"),
    );
    chmodSync(join(shimDir, "age"), 0o755);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
    rmSync(work, { recursive: true, force: true });
  });

  async function run(
    sumsLines: string[] | null,
    env: Record<string, string> = {},
    args: string[] = [],
  ) {
    const dir = join(work, `case-${++n}`);
    const backups = join(dir, "backups");
    mkdirSync(backups, { recursive: true });
    if (sumsLines) writeFileSync(join(backups, "OFFSITE-SHA256SUMS"), sumsLines.join(""));
    const out = join(dir, "restore-offsite");
    paths.length = 0;
    // Async: a spawnSync would block the loopback S3 server living in this same process.
    const script = ["scripts/restore-offsite.sh", "--identity", identityFile, ...args];
    const child = spawn("bash", script, {
      env: {
        PATH: `${shimDir}:${process.env.PATH}`,
        HOME: process.env.HOME,
        RESTORE_S3_ENDPOINT: endpoint,
        RESTORE_S3_REGION: "eu-central-003",
        RESTORE_S3_BUCKET: "spendgate-test",
        RESTORE_S3_ACCESS_KEY_ID: "placeholder-read-id",
        RESTORE_S3_SECRET_ACCESS_KEY: "placeholder-read-secret",
        RESTORE_OFFSITE_DIR: out,
        RESTORE_OFFSITE_BACKUPS: backups,
        ...env,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d;
    });
    child.stderr.on("data", (d) => {
      stderr += d;
    });
    const [status] = (await once(child, "close")) as [number | null];
    return { res: { status }, out, text: `${stdout}\n${stderr}` };
  }
  const line = (sum: string, stamp: string) => `${sum}  ${stamp}.tar.age\n`;

  it("checks only its own line of a multi-line OFFSITE-SHA256SUMS, decrypts and names the drill", async () => {
    const { res, out, text } = await run([
      line("a".repeat(64), "20261215T030000Z"),
      line(sha256(container), STAMP),
      line("b".repeat(64), "20261216T030000Z"),
    ]);
    expect(res.status, text).toBe(0);
    expect(text).toContain(`${STAMP}.tar.age: OK`);
    expect(readdirSync(join(out, STAMP)).sort()).toEqual([...BACKUP_FILES].sort());
    expect(text).toContain(`bash scripts/restore-drill.sh --from ${join(out, STAMP)}`);
    expect(text).not.toContain("placeholder-read-secret");
  });

  // C9: the owner's shell is UTF-8, where sort ignores case first and SHA256SUMS sorts last. The
  // precondition is asserted, so a machine without this locale fails loudly instead of passing.
  it("passes in a UTF-8 locale whose sort order differs from C (C9, AC22.5)", async () => {
    const UTF8 = "en_US.UTF-8";
    const sorted = (lc: string) =>
      spawnSync("sort", { input: `${BACKUP_FILES.join("\n")}\n`, env: { LC_ALL: lc } })
        .stdout.toString()
        .trim();
    expect(
      sorted(UTF8),
      `precondition: sort under ${UTF8} must order the five names differently from C; is the locale installed?`,
    ).not.toBe(sorted("C"));
    const { res, out, text } = await run([line(sha256(container), STAMP)], {
      LANG: UTF8,
      LC_ALL: UTF8,
    });
    expect(res.status, text).toBe(0);
    expect(text).toContain("4/4 inner SHA256SUMS");
    expect(readdirSync(join(out, STAMP)).sort()).toEqual([...BACKUP_FILES].sort());
  });

  it("runs without a local OFFSITE-SHA256SUMS (the machine is gone) on the metadata check", async () => {
    const { res, out, text } = await run(null);
    expect(res.status, text).toBe(0);
    expect(text).toContain("no local OFFSITE-SHA256SUMS");
    expect(existsSync(join(out, STAMP, "manifest.json"))).toBe(true);
  });

  // AC23C.5 (#130): the same containers as tests/backup-container.test.ts, through the script.
  async function runWith(other: Buffer) {
    const original = container;
    container = other;
    try {
      return await run(null);
    } finally {
      container = original;
    }
  }

  it("opens a container of exactly five plain files (AC23C.5)", async () => {
    const { res, out, text } = await runWith(await sealedTar(recipient));
    expect(res.status, text).toBe(0);
    expect(readdirSync(join(out, STAMP)).sort()).toEqual([...BACKUP_FILES].sort());
  });

  it.each(REFUSED)("refuses %s and unpacks nothing (AC23C.5)", async (_name, message, entries) => {
    const outside = join(work, "outside.txt");
    writeFileSync(outside, LINKED_BODY);
    const { res, out, text } = await runWith(await sealedTar(recipient, entries(outside)));
    expect(res.status, text).toBe(1);
    expect(text).toMatch(message);
    // Only the downloaded ciphertext stays: no output folder and no partial one.
    expect(readdirSync(out)).toEqual([`${STAMP}.tar.age`]);
  });

  it("fails with no plain output when the stamp has no line", async () => {
    const { res, out, text } = await run([line(sha256(container), "20261216T030000Z")]);
    expect(res.status, text).not.toBe(0);
    expect(text).toContain(`no line for ${STAMP}.tar.age`);
    expect(existsSync(join(out, STAMP))).toBe(false);
  });

  it("fails with no plain output when the line's sum differs", async () => {
    const { res, out, text } = await run([line("c".repeat(64), STAMP)]);
    expect(res.status, text).not.toBe(0);
    expect(existsSync(join(out, STAMP))).toBe(false);
  });

  it("names a missing read-key variable without printing any value", async () => {
    const { res, text } = await run(null, { RESTORE_S3_SECRET_ACCESS_KEY: "" });
    expect(res.status).not.toBe(0);
    expect(text).toContain("RESTORE_S3_SECRET_ACCESS_KEY");
    expect(text).not.toContain("placeholder-read-id");
  });

  it("downloads production's object by default and only it", async () => {
    const { res, text } = await run(null);
    expect(res.status, text).toBe(0);
    expect(new Set(paths)).toEqual(new Set(["/spendgate-test/spendgate/backup.tar.age"]));
  });

  it("--key downloads the named object and only it", async () => {
    const { res, out, text } = await run(null, {}, ["--key", "livecheck/backup.tar.age"]);
    expect(res.status, text).toBe(0);
    expect(new Set(paths)).toEqual(new Set(["/spendgate-test/livecheck/backup.tar.age"]));
    expect(existsSync(join(out, STAMP, "manifest.json"))).toBe(true);
  });

  it("refuses an invalid --key before any request", async () => {
    const { res, text } = await run(null, {}, ["--key", "../backup.tar.age"]);
    expect(res.status, text).not.toBe(0);
    expect(text).toContain("RESTORE_S3_OBJECT_KEY");
    expect(paths).toEqual([]);
  });

  // Review 2(a), K1: ops writes OFFSITE-SHA256SUMS into backups/ops/. Checked on the script's text:
  // a run would read this machine's real backups/ops (the script cds to the repository root).
  it("reads the local summary from backups/ops/ by default", () => {
    const script = readFileSync("scripts/restore-offsite.sh", "utf8");
    expect(script).toContain(`BACKUPS="\${RESTORE_OFFSITE_BACKUPS:-backups/ops}"`);
    expect(script).not.toMatch(/RESTORE_OFFSITE_BACKUPS:-backups\}/);
  });
});
