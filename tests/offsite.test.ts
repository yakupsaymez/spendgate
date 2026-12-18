import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, stat, truncate, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BACKUP_FILES,
  decryptBackup,
  encryptBackup,
  isObjectKey,
  OBJECT_KEY,
  type OffsiteStore,
  s3Client,
  s3Store,
  uploadBackup,
} from "../src/db/offsite";
import { restoreReaderFromEnv } from "../src/db/offsite-reader";

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const MANIFEST_MARKER = '"schemaVersion"';

/** A plain backup directory like `takeBackup` + `build-info.json` + `SHA256SUMS` leave behind. */
async function plainBackup(dumpBytes = 4_096): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "offsite-plain-"));
  const dump = Buffer.concat([Buffer.from("PGDMP"), randomBytes(dumpBytes)]);
  const files: Record<string, Uint8Array | string> = {
    "db.dump": dump,
    "manifest.json": `{\n  ${MANIFEST_MARKER}: 1,\n  "blobs": []\n}\n`,
    "files.tar.gz": randomBytes(512),
    "build-info.json": '{"appVersion":"2.1.0","migration":"0021_x"}\n',
  };
  for (const [name, body] of Object.entries(files)) await writeFile(join(dir, name), body);
  const sums = await Promise.all(
    Object.keys(files).map(async (n) => `${sha256(await readFile(join(dir, n)))}  ${n}\n`),
  );
  await writeFile(join(dir, "SHA256SUMS"), sums.join(""));
  return dir;
}

let identity: string;
let recipient: string;
beforeAll(async () => {
  identity = await generateX25519Identity();
  recipient = await identityToRecipient(identity);
});

async function encrypted(dumpBytes?: number): Promise<{ plain: string; file: string }> {
  const plain = await plainBackup(dumpBytes);
  const file = join(await mkdtemp(join(tmpdir(), "offsite-enc-")), "backup.tar.age");
  await encryptBackup(plain, recipient, file);
  return { plain, file };
}

describe("AC22.2: only ciphertext leaves the machine", () => {
  it("encrypted container starts with age-encryption.org/v1 and carries no plaintext markers", async () => {
    const { file } = await encrypted();
    const bytes = await readFile(file);
    expect(bytes.subarray(0, 21).toString("latin1")).toBe("age-encryption.org/v1");
    expect(bytes.includes(Buffer.from("PGDMP"))).toBe(false);
    expect(bytes.includes(Buffer.from(MANIFEST_MARKER))).toBe(false);
    expect(bytes.includes(Buffer.from("appVersion"))).toBe(false);
  });

  it("round-trips exactly the five data files with the right identity", async () => {
    const { plain, file } = await encrypted();
    const dest = join(await mkdtemp(join(tmpdir(), "offsite-out-")), "restored");
    await decryptBackup(file, identity, dest);
    expect((await readdir(dest)).sort()).toEqual([...BACKUP_FILES].sort());
    for (const name of BACKUP_FILES) {
      expect(await readFile(join(dest, name))).toEqual(await readFile(join(plain, name)));
    }
  });

  it("refuses a plain directory that lacks one of the five files", async () => {
    const plain = await mkdtemp(join(tmpdir(), "offsite-short-"));
    await writeFile(join(plain, "db.dump"), "PGDMP");
    const out = join(await mkdtemp(join(tmpdir(), "offsite-enc-")), "backup.tar.age");
    await expect(encryptBackup(plain, recipient, out)).rejects.toThrow();
  });
});

describe("AC22.3: decryption fails closed and extracts nothing", () => {
  async function expectNothingExtracted(file: string, key: string) {
    const parent = await mkdtemp(join(tmpdir(), "offsite-out-"));
    const dest = join(parent, "restored");
    await expect(decryptBackup(file, key, dest)).rejects.toThrow();
    // Neither the target nor a temporary sibling is left behind.
    expect(await readdir(parent)).toEqual([]);
  }

  it("a wrong identity extracts nothing", async () => {
    const { file } = await encrypted();
    await expectNothingExtracted(file, await generateX25519Identity());
  });

  it("no identity extracts nothing", async () => {
    const { file } = await encrypted();
    await expectNothingExtracted(file, "");
  });

  it("a truncated container extracts nothing, though its first chunks authenticate", async () => {
    // age authenticates 64 KiB chunks one by one: a cut file yields valid plaintext before failing.
    const { file } = await encrypted(400_000);
    const size = (await stat(file)).size;
    await truncate(file, Math.floor(size * 0.7));
    await expectNothingExtracted(file, identity);
  });
});

type Put = { key: string; size: number; sha256: string; stamp: string };
function fakeStore(
  list: (put: Put) => { versionId: string; size: number; isLatest: boolean }[],
  listed: string[] = [],
) {
  const puts: Put[] = [];
  const store: OffsiteStore = {
    async put(key, _file, meta) {
      puts.push({ key, ...meta });
      return { versionId: "v2" };
    },
    async listVersions(key) {
      listed.push(key);
      return list(puts.at(-1) as Put);
    },
  };
  return { store, puts };
}
const upload = (o: Omit<Parameters<typeof uploadBackup>[0], "bucket" | "key">) =>
  uploadBackup({ ...o, bucket: "b", key: OBJECT_KEY });

describe("AC22.4: upload, then prove it from the listing", () => {
  const STAMP = "20261217T000000Z";

  it("sends stamp and sha256, checks size and versionId, then records the local summary", async () => {
    const { file } = await encrypted();
    const backups = await mkdtemp(join(tmpdir(), "offsite-backups-"));
    const bytes = await readFile(file);
    const listed: string[] = [];
    const { store, puts } = fakeStore(
      (p) => [
        { versionId: "v2", size: p.size, isLatest: true },
        { versionId: "v1", size: 10, isLatest: false },
      ],
      listed,
    );
    const rec = await upload({ store, file, stamp: STAMP, backupsDir: backups });
    expect(puts).toEqual([
      { key: OBJECT_KEY, size: bytes.length, sha256: sha256(bytes), stamp: STAMP },
    ]);
    expect(listed).toEqual([OBJECT_KEY]);
    expect(rec).toEqual({
      bucket: "b",
      key: OBJECT_KEY,
      versionId: "v2",
      size: bytes.length,
      sha256: sha256(bytes),
    });
    expect(await readFile(join(backups, "OFFSITE-SHA256SUMS"), "utf8")).toBe(
      `${sha256(bytes)}  ${STAMP}.tar.age\n`,
    );
    expect(JSON.parse(await readFile(join(backups, `${STAMP}.offsite.json`), "utf8"))).toEqual(rec);
  });

  it("appends one summary line per upload", async () => {
    const backups = await mkdtemp(join(tmpdir(), "offsite-backups-"));
    for (const stamp of ["20261216T000000Z", "20261217T000000Z"]) {
      const { file } = await encrypted();
      const { store } = fakeStore((p) => [{ versionId: "v2", size: p.size, isLatest: true }]);
      await upload({ store, file, stamp, backupsDir: backups });
    }
    const lines = (await readFile(join(backups, "OFFSITE-SHA256SUMS"), "utf8")).split("\n");
    expect(lines.filter(Boolean).map((l) => l.split("  ")[1])).toEqual([
      "20261216T000000Z.tar.age",
      "20261217T000000Z.tar.age",
    ]);
  });

  it.each([
    ["a size mismatch", (p: Put) => [{ versionId: "v2", size: p.size - 1, isLatest: true }]],
    ["a missing version", () => [{ versionId: "v1", size: 1, isLatest: true }]],
    [
      "a version that is not current",
      (p: Put) => [{ versionId: "v2", size: p.size, isLatest: false }],
    ],
  ])("fails on %s and writes no summary", async (_name, list) => {
    const { file } = await encrypted();
    const backups = await mkdtemp(join(tmpdir(), "offsite-backups-"));
    const { store } = fakeStore(list);
    await expect(upload({ store, file, stamp: STAMP, backupsDir: backups })).rejects.toThrow();
    expect(await readdir(backups)).toEqual([]);
  });

  // Review 3 (D3): the live check's object; production's name is only the default.
  it("puts, lists and records under the given object key", async () => {
    const { file } = await encrypted();
    const backups = await mkdtemp(join(tmpdir(), "offsite-backups-"));
    const listed: string[] = [];
    const { store, puts } = fakeStore(
      (p) => [{ versionId: "v2", size: p.size, isLatest: true }],
      listed,
    );
    const key = "livecheck/backup.tar.age";
    const rec = await uploadBackup({
      store,
      file,
      stamp: STAMP,
      backupsDir: backups,
      bucket: "b",
      key,
    });
    expect(puts.map((p) => p.key)).toEqual([key]);
    expect(listed).toEqual([key]);
    expect(rec.key).toBe(key);
  });
});

describe("Review 3 (D3): the object key", () => {
  it.each([
    ["spendgate/backup.tar.age", true],
    ["livecheck/backup.tar.age", true],
    ["backup.tar.age", true],
    ["", false],
    ["/spendgate/backup.tar.age", false],
    ["spendgate//backup.tar.age", false],
    ["spendgate/../backup.tar.age", false],
    [".hidden/backup.tar.age", false],
    ["spendgate/backup tar", false],
  ])("isObjectKey(%j) is %s", (key, ok) => {
    expect(isObjectKey(key)).toBe(ok);
  });

  const READ = {
    RESTORE_S3_ENDPOINT: "https://s3.example.invalid",
    RESTORE_S3_REGION: "eu-central-003",
    RESTORE_S3_BUCKET: "b",
    RESTORE_S3_ACCESS_KEY_ID: "id",
    RESTORE_S3_SECRET_ACCESS_KEY: "secret",
  };

  it("the restore side reads RESTORE_S3_OBJECT_KEY, production's name when unset", () => {
    expect(restoreReaderFromEnv(READ)).toMatchObject({ key: OBJECT_KEY, missing: [] });
    expect(restoreReaderFromEnv({ ...READ, RESTORE_S3_OBJECT_KEY: "" })).toMatchObject({
      key: OBJECT_KEY,
    });
    const lc = restoreReaderFromEnv({ ...READ, RESTORE_S3_OBJECT_KEY: "livecheck/backup.tar.age" });
    expect(lc).toMatchObject({ key: "livecheck/backup.tar.age", missing: [] });
  });

  it("an invalid RESTORE_S3_OBJECT_KEY is named, never used", () => {
    const r = restoreReaderFromEnv({ ...READ, RESTORE_S3_OBJECT_KEY: "../x" });
    expect(r).toMatchObject({ reader: null, missing: ["RESTORE_S3_OBJECT_KEY"] });
  });
});

const CFG = {
  endpoint: "https://s3.eu-central-003.backblazeb2.com",
  region: "eu-central-003",
  bucket: "spendgate-test",
  accessKeyId: "placeholder-key-id",
  secretAccessKey: "placeholder-secret",
};

describe("S3 adapter: configuration only from config", () => {
  it("uses path style, the configured endpoint and region, and no default checksum", async () => {
    const client = s3Client(CFG);
    expect(client.config.forcePathStyle).toBe(true);
    expect(await client.config.region()).toBe("eu-central-003");
    expect((await client.config.endpoint?.())?.hostname).toBe("s3.eu-central-003.backblazeb2.com");
    expect(await client.config.requestChecksumCalculation()).toBe("WHEN_REQUIRED");
  });
});

describe("S3 adapter: the PUT and the version listing on a loopback server", () => {
  const seen: {
    method?: string;
    url?: string;
    headers: IncomingMessage["headers"];
    body: Buffer;
  }[] = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    seen.push({
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: Buffer.concat(chunks),
    });
    if (req.method === "PUT") {
      res.writeHead(200, { "x-amz-version-id": "ver-1", etag: '"e"' }).end();
      return;
    }
    res
      .writeHead(200, { "content-type": "application/xml" })
      .end(
        `<?xml version="1.0" encoding="UTF-8"?><ListVersionsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>${CFG.bucket}</Name><IsTruncated>false</IsTruncated><Version><Key>${OBJECT_KEY}</Key><VersionId>ver-1</VersionId><IsLatest>true</IsLatest><Size>1234</Size></Version><Version><Key>${OBJECT_KEY}.other</Key><VersionId>x</VersionId><IsLatest>true</IsLatest><Size>1</Size></Version></ListVersionsResult>`,
      );
  });
  let endpoint: string;
  beforeAll(async () => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  // C5b: B2 refuses a PUT into a bucket with default retention unless Content-MD5 or an
  // x-amz-checksum-* header is sent. The body's SHA-256 goes as a plain header, never as a trailer.
  it("PUTs path-style with the signed body hash, metadata and x-amz-checksum-sha256, and no lock header or trailer", async () => {
    const { file } = await encrypted();
    const bytes = await readFile(file);
    const store = s3Store({ ...CFG, endpoint });
    const meta = { size: bytes.length, sha256: sha256(bytes), stamp: "20261217T000000Z" };
    expect(await store.put(OBJECT_KEY, file, meta)).toEqual({ versionId: "ver-1" });
    const put = seen.find((s) => s.method === "PUT");
    expect(put?.url?.split("?")[0]).toBe(`/${CFG.bucket}/${OBJECT_KEY}`);
    expect(put?.body.equals(bytes)).toBe(true);
    expect(put?.headers["x-amz-content-sha256"]).toBe(sha256(bytes));
    expect(put?.headers["x-amz-meta-sha256"]).toBe(sha256(bytes));
    expect(put?.headers["x-amz-meta-stamp"]).toBe("20261217T000000Z");
    const sha256Base64 = createHash("sha256").update(bytes).digest("base64");
    expect(put?.headers["x-amz-checksum-sha256"]).toBe(sha256Base64);
    const extra = Object.keys(put?.headers ?? {}).filter(
      (h) =>
        h.startsWith("x-amz-object-lock") ||
        (h.startsWith("x-amz-checksum") && h !== "x-amz-checksum-sha256") ||
        h === "content-md5" ||
        h === "x-amz-sdk-checksum-algorithm" ||
        h === "x-amz-trailer" ||
        h === "x-amz-decoded-content-length",
    );
    expect(extra).toEqual([]);
    expect(put?.headers["content-encoding"] ?? "").not.toContain("aws-chunked");
  });

  it("lists only versions of the one object key", async () => {
    const store = s3Store({ ...CFG, endpoint });
    expect(await store.listVersions(OBJECT_KEY)).toEqual([
      { versionId: "ver-1", size: 1234, isLatest: true },
    ]);
  });
});
