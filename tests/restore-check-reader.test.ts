import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OBJECT_KEY } from "../src/db/offsite";
import { s3Reader } from "../src/db/offsite-reader";

// AC22.5 (B4): the restore-check CLI and the S3 reader. Split out of restore-check.test.ts
// (350-line cap, D3b); the check's own steps stay there.
const STAMP = "20261217T000030Z";
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

describe("restore-check CLI (C7 part 3, the smoke's entry point)", () => {
  it("names the missing variables only and exits 2 before touching anything", () => {
    const res = spawnSync("npx", ["tsx", "src/db/restore-check.ts"], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DATABASE_URL: "postgres://u:db-secret-value@127.0.0.1:1/x",
        RESTORE_S3_SECRET_ACCESS_KEY: "s3-secret-value",
      },
    });
    expect(res.status).toBe(2);
    for (const name of [
      "RESTORE_S3_ENDPOINT",
      "RESTORE_S3_ACCESS_KEY_ID",
      "RESTORE_AGE_IDENTITY",
    ]) {
      expect(res.stderr).toContain(name);
    }
    expect(`${res.stdout}${res.stderr}`).not.toMatch(/db-secret-value|s3-secret-value/);
  });
});

describe("S3 reader: HEAD and GET of one version on a loopback server (B4)", () => {
  const seen: { method?: string; url?: string }[] = [];
  const body = Buffer.from("age-encryption.org/v1 fake container");
  const server = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url });
    const headers = {
      "x-amz-version-id": "ver-7",
      "x-amz-meta-sha256": sha256(body),
      "x-amz-meta-stamp": STAMP,
      "content-length": String(body.length),
      etag: '"e"',
    };
    res.writeHead(200, headers).end(req.method === "GET" ? body : undefined);
  });
  const cfg = {
    region: "eu-central-003",
    bucket: "spendgate-test",
    accessKeyId: "placeholder-read-id",
    secretAccessKey: "placeholder-read-secret",
  };
  let endpoint = "";
  beforeAll(async () => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("reads versionId, size and the two metadata fields, then downloads that version", async () => {
    const reader = s3Reader({ ...cfg, endpoint });
    expect(await reader.head(OBJECT_KEY, "ver-7")).toEqual({
      versionId: "ver-7",
      size: body.length,
      sha256: sha256(body),
      stamp: STAMP,
    });
    const file = join(mkdtempSync(join(tmpdir(), "spendgate-s3r-")), "c.age");
    await reader.download(OBJECT_KEY, "ver-7", file);
    expect(readFileSync(file).equals(body)).toBe(true);
    for (const s of seen) {
      expect(s.url?.split("?")[0]).toBe(`/${cfg.bucket}/${OBJECT_KEY}`);
      expect(s.url).toContain("versionId=ver-7");
    }
    expect(seen.map((s) => s.method)).toEqual(["HEAD", "GET"]);
  });
});
