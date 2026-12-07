import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_PREFIXES, isApiPath } from "../src/contracts/api-prefixes";
import { createDb } from "../src/db/client";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { serveUi } from "../src/server/ops";

const MARKER = "<!doctype html><title>SPA-MARKER</title>";

describe("production UI serving with SPA fallback (AC12.1)", () => {
  const conn = createDb();
  let root = "";
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "spendgate-spa-"));
    // A secret next to dist/: a traversal must never reach it.
    writeFileSync(join(root, "package.json"), '{"secret":"OUTSIDE-DIST"}');
    mkdirSync(join(root, "dist", "assets"), { recursive: true });
    writeFileSync(join(root, "dist", "index.html"), MARKER);
    writeFileSync(join(root, "dist", "assets", "app.js"), "console.log(1);");
    app = createApp(conn.db, new FakeLLMAdapter(new Map()), undefined, createBlobStore(root), {
      appOrigin: "http://spendgate.test",
    });
    serveUi(app, join(root, "dist"));
  });
  afterAll(async () => {
    rmSync(root, { recursive: true, force: true });
    await conn.close();
  });

  it("GET /approve/<token> returns the UI's index.html (emailed APPROVER link)", async () => {
    const res = await app.request("/approve/abc_DEF-123");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    expect(await res.text()).toBe(MARKER);
  });

  it("serves the root and built assets from dist/", async () => {
    expect(await (await app.request("/")).text()).toBe(MARKER);
    const asset = await app.request("/assets/app.js");
    expect(asset.status).toBe(200);
    expect(await asset.text()).toBe("console.log(1);");
  });

  it("a missing asset is 404, never index.html", async () => {
    expect((await app.request("/assets/nope.js")).status).toBe(404);
  });

  it("an encoded traversal is 404 and never reads outside dist/", async () => {
    const res = await app.request("/%2e%2e/package.json");
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("OUTSIDE-DIST");
  });

  it("API paths stay API: known routes answer, unknown API paths are 404", async () => {
    expect((await app.request("/auth/me")).status).toBe(401);
    expect((await app.request("/auth/nope")).status).toBe(404);
    expect((await app.request("/admin")).status).not.toBe(200);
  });

  it("prefix matching stops at a path segment boundary", async () => {
    expect(isApiPath("/auth")).toBe(true);
    expect(isApiPath("/auth/me")).toBe(true);
    expect(isApiPath("/authors")).toBe(false);
    const res = await app.request("/authors");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(MARKER);
  });

  it("every API route lives under a shared API prefix (also the Vite dev proxy list)", () => {
    const paths = app.routes.map((r) => r.path).filter((p) => p !== "*" && p !== "/*");
    const outside = paths.filter((p) => !isApiPath(p));
    expect(outside).toEqual([]);
    expect(API_PREFIXES).toContain("/healthz");
  });
});
