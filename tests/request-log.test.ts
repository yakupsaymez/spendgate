import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { serveUi } from "../src/server/ops";
import { OPERATOR, setupDocumentsSuite, TEST_ORIGIN } from "./harness";
import { captureOutput, jsonLines } from "./log-capture";

// AC21.5 (ADR-0014): every request writes one JSON line {time, level, msg: "request", requestId,
// method, path, status, durationMs[, userId]}. `path` is the matched route template, never the
// URL: a token in the path (/approve/<t>, /approvals/<t>) or the query (?approval=<t>) never
// reaches the log. The request id is minted by the server; a client's X-Request-Id is ignored.
const s = setupDocumentsSuite();
const { h } = s;
const TOKEN = `SECRETtok${"q".repeat(34)}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const BASE_KEYS = ["durationMs", "level", "method", "msg", "path", "requestId", "status", "time"];

let dist = "";
// Its own app with the UI mounted (production shape): the suite's app has already routed, and
// Hono adds no route after its matcher is built. Same database, so the suite's cookies work.
let app: ReturnType<typeof createApp>;
beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), "spendgate-reqlog-"));
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), "<!doctype html><title>SPA</title>");
  app = createApp(h.conn.db, new FakeLLMAdapter(new Map()), undefined, createBlobStore(dist), {
    appOrigin: TEST_ORIGIN,
    trustProxy: true,
  });
  serveUi(app, dist);
});
afterAll(() => rmSync(dist, { recursive: true, force: true }));

type Line = Record<string, unknown>;

/** Runs one request and returns its response, the parsed log lines and the raw text. */
async function logged(run: () => Response | Promise<Response>) {
  const { result: res, text } = await captureOutput(async () => run());
  const lines = text
    .split("\n")
    .filter((l) => l.trim() !== "")
    .map((l) => JSON.parse(l) as Line);
  const requests = lines.filter((l) => l.msg === "request");
  expect(requests, text).toHaveLength(1);
  const line = requests[0] as Line;
  expect(line.requestId).toMatch(UUID);
  expect(res.headers.get("x-request-id")).toBe(line.requestId);
  expect(new Date(line.time as string).toISOString()).toBe(line.time);
  expect(typeof line.durationMs).toBe("number");
  expect(line.status).toBe(res.status);
  return { res, line, lines, text };
}

const keys = (line: Line) => Object.keys(line).sort();

describe("request log (AC21.5)", () => {
  it("a session request logs the route, status and user id, never the e-mail", async () => {
    const { line, text } = await logged(() =>
      app.request("/auth/me", { headers: { cookie: h.operatorCookie } }),
    );
    expect(line).toMatchObject({ level: "info", method: "GET", path: "/auth/me", status: 200 });
    expect(line.userId).toBe(h.operatorId);
    expect(keys(line)).toEqual([...BASE_KEYS, "userId"].sort());
    expect(text).not.toContain(OPERATOR.email);
  });

  it("token-carrying paths and queries log only the route template", async () => {
    const cases: [string, RequestInit, string][] = [
      // The SPA fallback (`serveUi`'s `app.get("*")`) and the global middleware log as `/*`.
      [`/approve/${TOKEN}`, {}, "/*"],
      [`/approvals/${TOKEN}`, {}, "/approvals/:token"],
      [`/approvals/${TOKEN}/approve`, { method: "POST" }, "/approvals/:token/approve"],
      [
        `/documents/00000000-0000-4000-8000-000000000000/file?approval=${TOKEN}`,
        {},
        "/documents/:id/file",
      ],
    ];
    for (const [url, init, template] of cases) {
      const { line, text } = await logged(() => app.request(url, init));
      expect(line.path, url).toBe(template);
      expect(keys(line), url).toEqual(BASE_KEYS);
      expect(text, url).not.toContain(TOKEN);
      expect(text, url).not.toContain("approval=");
    }
  });

  it("not found, origin refusal, validation and rate limit are logged with a template", async () => {
    const asset = await logged(() => app.request("/assets/missing.js?x=1"));
    expect(asset.line).toMatchObject({ status: 404, path: "/*" });
    const api = await logged(() => app.request("/admin/nothing-here"));
    expect(api.line.path).not.toContain("nothing-here");
    expect(api.text).not.toContain("nothing-here");

    const refused = await logged(() =>
      app.request("/auth/logout", { method: "POST", headers: { origin: "https://evil.test" } }),
    );
    expect(refused.line).toMatchObject({ status: 403, path: "/*" });

    const invalid = await logged(() =>
      app.request("/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "not-an-email" }),
      }),
    );
    expect(invalid.line).toMatchObject({ status: 400, path: "/auth/login" });

    const login = (password: string) =>
      app.request("/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.21.5.1" },
        body: JSON.stringify({ email: "ratelimit@test.local", password }),
      });
    for (let i = 0; i < 5; i += 1) await login("wrong-password-1");
    const limited = await logged(() => login("wrong-password-1"));
    expect(limited.line).toMatchObject({ status: 429, path: "/auth/login" });
    expect(limited.text).not.toContain("ratelimit@test.local");
  });

  it("a client X-Request-Id is ignored: the server mints its own", async () => {
    const { line } = await logged(() =>
      app.request("/healthz", { headers: { "x-request-id": "attacker-chosen-id" } }),
    );
    expect(line.requestId).not.toBe("attacker-chosen-id");
    expect(line.path).toBe("/healthz");
  });

  it("a 500 carries the same request id in its header, its request line and its error line", async () => {
    const broken = new Proxy({} as Db, {
      get: () => () => {
        throw new Error("boom");
      },
    });
    const brokenApp = createApp(
      broken,
      new FakeLLMAdapter(new Map()),
      undefined,
      createBlobStore(dist),
      { appOrigin: TEST_ORIGIN },
    );
    const { res, line, lines } = await logged(() =>
      brokenApp.request("/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "x@test.local", password: "some-password-1" }),
      }),
    );
    expect(res.status).toBe(500);
    expect(line).toMatchObject({ level: "error", status: 500, path: "/auth/login" });
    const error = lines.find((l) => l.msg === "request.failed");
    expect(error).toMatchObject({ level: "error", requestId: line.requestId, err: "Error" });
  });

  it("a thrown non-Error value (which escapes onError) is still logged as 500", async () => {
    const odd = new Proxy({} as Db, {
      get: () => () => {
        throw { odd: true };
      },
    });
    const oddApp = createApp(odd, new FakeLLMAdapter(new Map()), undefined, createBlobStore(dist), {
      appOrigin: TEST_ORIGIN,
    });
    const { text } = await captureOutput(async () =>
      Promise.resolve(
        oddApp.request("/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: "x@test.local", password: "some-password-1" }),
        }),
      ).catch(() => null),
    );
    const requests = jsonLines(text).filter((l) => l.msg === "request");
    expect(requests).toEqual([expect.objectContaining({ level: "error", status: 500 })]);
  });
});
