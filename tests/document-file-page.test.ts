import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import type { Db } from "../src/db/client";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { netInvoice, twoLineInvoice } from "./fixtures";
import { asFile, demoPdf } from "./fixtures/files";
import { output, setupDocumentsSuite, TEST_ORIGIN } from "./harness";
import { captureOutput, jsonLines } from "./log-capture";

// AC28.1, AC28.2, AC28.8: a file that cannot be opened in a tab of its own shows a plain page; the
// same address asked for as data answers as before; no response lets the token leave in a referrer.
const s = setupDocumentsSuite();
const { h } = s;

const UNKNOWN = "00000000-0000-4000-8000-000000000000";
const TOKEN = `SECRETtok${"q".repeat(34)}`;

const NAVIGATIONS: Record<string, string>[] = [
  { "sec-fetch-dest": "document", accept: "*/*" },
  { accept: "text/html,application/xhtml+xml" },
];
const DATA_REQUESTS: Record<string, string>[] = [
  { "sec-fetch-dest": "object", accept: "text/html" },
  { "sec-fetch-dest": "image", accept: "image/avif,*/*" },
  { "sec-fetch-dest": "empty", accept: "*/*" },
  { accept: "*/*" },
  {},
];

// The words are spelled out on purpose (FaturaTelefonHaller:460), not read from the server.
const OPERATOR_WORDS = {
  tr: {
    failed: ["Fatura alınamadı.", "Yine olmazsa bu sekmeyi kapatıp Savak'a dönün."],
    session: ["Oturumunuz kapandı.", "Bu sekmeyi kapatın; Savak'ta yeniden giriş yapın."],
    removed: ["Saklama süresi dolduğu için dosya kaldırıldı.", "Bu sekmeyi kapatıp Savak'a dönün."],
  },
  en: {
    failed: [
      "The invoice could not be loaded.",
      "If it fails again, close this tab and go back to Savak.",
    ],
    session: ["Your session has ended.", "Close this tab and sign in to Savak again."],
    removed: [
      "The file was removed because its retention period ended.",
      "Close this tab and go back to Savak.",
    ],
  },
};
const APPROVER_RETRY = {
  tr: "Yine olmazsa bu sekmeyi kapatıp karar sayfasına dönün.",
  en: "If it fails again, close this tab and go back to the approval page.",
};
const RETRY = { tr: "Yeniden dene", en: "Try again" };
const LANGS = ["tr", "en"] as const;

let seq = 0;
async function reserved(period: string) {
  seq += 1;
  const name = `ac281-${process.pid}-${seq}.pdf`;
  await s.setEnvelope(1_000_000, period);
  const res = await s.uploadFile(
    asFile(demoPdf(name), name),
    output(netInvoice(10_000, `${period}-15`)),
  );
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  const token = await s.submitOk(id);
  return { id, token };
}

type Ask = { approval?: string; lang?: string; cookie?: string };
function get(id: string, headers: Record<string, string>, ask: Ask = {}) {
  const query = new URLSearchParams();
  if (ask.approval !== undefined) query.set("approval", ask.approval);
  if (ask.lang !== undefined) query.set("lang", ask.lang);
  const suffix = query.size ? `?${query}` : "";
  return h.app.request(`/documents/${id}/file${suffix}`, {
    headers: ask.cookie ? { ...headers, cookie: ask.cookie } : headers,
  });
}

const unescapeHtml = (html: string) => html.replaceAll("&#39;", "'").replaceAll("&amp;", "&");
const texts = (html: string, tag: "h1" | "p" | "a") =>
  [...unescapeHtml(html).matchAll(new RegExp(`<${tag}\\b[^>]*>([^<]*)</${tag}>`, "g"))]
    .map((m) => m[1])
    .filter((t) => t !== "");

const sha = (content: string) =>
  `'sha256-${createHash("sha256").update(content).digest("base64")}'`;

/** The page's own promises, whatever it says. */
async function page(res: Response, status: number, secrets: string[] = []) {
  expect(res.status).toBe(status);
  expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  const html = await res.text();
  const csp = res.headers.get("content-security-policy") ?? "";
  for (const part of ["default-src 'none'", "base-uri 'none'", "form-action 'none'"])
    expect(csp).toContain(part);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("unsafe");
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
  expect(style).not.toBe("");
  expect(csp).toContain(`style-src ${sha(style)}`);
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (script) expect(csp).toContain(`script-src ${sha(script)}`);
  else expect(csp).not.toContain("script-src");
  for (const secret of [...secrets, "/documents", "approval="]) expect(html).not.toContain(secret);
  return html;
}

const expectWords = (html: string, [title, hint]: string[], retry: string | null) => {
  expect(texts(html, "h1")).toEqual([title]);
  expect(texts(html, "p")).toEqual([hint]);
  expect(texts(html, "a")).toEqual(retry ? [retry] : []);
};

/** A data request keeps today's status and body, and gains only the referrer policy. */
async function unchanged(id: string, ask: Ask, status: number, body: string) {
  for (const headers of DATA_REQUESTS) {
    const res = await get(id, headers, ask);
    expect(res.status, JSON.stringify(headers)).toBe(status);
    expect(await res.text(), JSON.stringify(headers)).toBe(body);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  }
}

describe("AC28.1 the operator's own tab", () => {
  it("401: the session sentence, no retry, TR and EN", async () => {
    await unchanged(UNKNOWN, {}, 401, '{"error":"UNAUTHENTICATED"}');
    for (const headers of NAVIGATIONS)
      for (const lang of LANGS) {
        const html = await page(await get(UNKNOWN, headers, { lang }), 401, [UNKNOWN]);
        expectWords(html, OPERATOR_WORDS[lang].session, null);
        expect(html).toContain(`<html lang="${lang}">`);
      }
  });

  it("404: the retry page", async () => {
    const ask = { cookie: h.operatorCookie };
    await unchanged(UNKNOWN, ask, 404, '{"error":"NOT_FOUND"}');
    for (const headers of NAVIGATIONS)
      for (const lang of LANGS) {
        const res = await get(UNKNOWN, headers, { ...ask, lang });
        const html = await page(res, 404, [UNKNOWN]);
        expectWords(html, OPERATOR_WORDS[lang].failed, RETRY[lang]);
        expect(html).toContain('href=""');
        expect(html).toContain(DICTIONARIES[lang].approval.loading);
      }
  });

  it("410 FILE_PURGED: the retention sentence", async () => {
    // Only a discarded or unparsed document may be purged: a quarantined one, thrown away.
    const name = `ac281-purged-${process.pid}.pdf`;
    const up = await s.uploadFile(asFile(demoPdf(name), name), output(twoLineInvoice(5_002)));
    const { id, status } = (await up.json()) as { id: string; status: string };
    expect(status).toBe("QUARANTINED");
    expect((await s.discard(id)).status).toBe(200);
    await h.conn.db.execute(sql`UPDATE documents SET file_purged_at = now() WHERE id = ${id}`);
    const ask = { cookie: h.operatorCookie };
    await unchanged(id, ask, 410, '{"error":"FILE_PURGED"}');
    for (const lang of LANGS) {
      const res = await get(id, NAVIGATIONS[0] ?? {}, { ...ask, lang });
      expectWords(await page(res, 410, [id]), OPERATOR_WORDS[lang].removed, null);
    }
  });

  it("500 for a missing blob: the retry page; data keeps the empty body", async () => {
    const { id } = await reserved("2032-02");
    const [row] = await h.conn.db.execute<{ key: string }>(
      sql`SELECT file_storage_key AS key FROM documents WHERE id = ${id}`,
    );
    rmSync(join(h.blobRoot, row?.key ?? "missing"));
    const ask = { cookie: h.operatorCookie };
    await captureOutput(async () => {
      await unchanged(id, ask, 500, "");
      const html = await page(await get(id, NAVIGATIONS[0] ?? {}, ask), 500, [id]);
      expectWords(html, OPERATOR_WORDS.tr.failed, RETRY.tr);
    });
  });

  it("500 from a thrown error (onError): the page and the header too", async () => {
    const broken = new Proxy({} as Db, {
      get: () => () => {
        throw new Error("boom");
      },
    });
    const app = createApp(
      broken,
      new FakeLLMAdapter(new Map()),
      undefined,
      createBlobStore(h.blobRoot),
      {
        appOrigin: TEST_ORIGIN,
      },
    );
    const url = `/documents/${UNKNOWN}/file?approval=${TOKEN}`;
    const { text } = await captureOutput(async () => {
      const data = await app.request(url);
      expect(data.status).toBe(500);
      expect(await data.text()).toBe("Internal Server Error");
      expect(data.headers.get("referrer-policy")).toBe("no-referrer");
      const nav = await app.request(url, { headers: NAVIGATIONS[0] });
      await page(nav, 500, [TOKEN, UNKNOWN]);
    });
    expect(text).not.toContain(TOKEN);
    // As before the page: each of the two failures is logged once.
    const failures = jsonLines(text).filter((l) => l.msg === "request.failed");
    expect(failures).toHaveLength(2);
  });

  it("a successful file is not turned into a page", async () => {
    const { id } = await reserved("2032-03");
    const res = await get(id, NAVIGATIONS[0] ?? {}, { cookie: h.operatorCookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("any other lang is read as Turkish and never echoed", async () => {
    for (const lang of ["de", "EN", '"><b>', ""]) {
      const html = await page(await get(UNKNOWN, NAVIGATIONS[0] ?? {}, { lang }), 401);
      expect(html).toContain('<html lang="tr">');
      expect(html).not.toContain("<b>");
    }
  });
});

describe("AC28.2 the approver's tab: two states, no session sentence", () => {
  it("401, 403 and 410: the link is no longer valid, no retry", async () => {
    const a = await reserved("2032-04");
    const b = await reserved("2032-04");
    await s.approval().approve.$post({ param: { token: a.token } });
    const cases: [string, string, number, string][] = [
      [a.id, TOKEN, 401, "UNAUTHENTICATED"],
      [b.id, a.token, 403, "FORBIDDEN"],
      [a.id, a.token, 410, "TOKEN_GONE"],
    ];
    for (const [id, approval, status, error] of cases) {
      await unchanged(id, { approval }, status, JSON.stringify({ error }));
      for (const lang of LANGS) {
        const res = await get(id, NAVIGATIONS[0] ?? {}, { approval, lang });
        const html = await page(res, status, [approval, id]);
        const gone = DICTIONARIES[lang].approval.gone;
        expect(texts(html, "h1")).toEqual([gone.title]);
        expect(texts(html, "p")).toEqual([gone.what, gone.fix]);
        expect(texts(html, "a")).toEqual([]);
      }
    }
  });

  it("404 and 500: the invoice did not come, retry, back to the decision page", async () => {
    const { id, token } = await reserved("2032-05");
    const [row] = await h.conn.db.execute<{ key: string }>(
      sql`SELECT file_storage_key AS key FROM documents WHERE id = ${id}`,
    );
    rmSync(join(h.blobRoot, row?.key ?? "missing"));
    await captureOutput(async () => {
      for (const lang of LANGS) {
        const res = await get(id, NAVIGATIONS[0] ?? {}, { approval: token, lang });
        const html = await page(res, 500, [token, id]);
        expect(DICTIONARIES[lang].approval.notLoaded).toBe(OPERATOR_WORDS[lang].failed[0]);
        expectWords(
          html,
          [DICTIONARIES[lang].approval.notLoaded, APPROVER_RETRY[lang]],
          RETRY[lang],
        );
      }
    });
    const res = await get("not-a-uuid", NAVIGATIONS[0] ?? {}, { approval: token });
    expectWords(await page(res, 404, [token]), ["Fatura alınamadı.", APPROVER_RETRY.tr], RETRY.tr);
  });
});

describe("AC28.8 only the file route is touched", () => {
  it("other routes under /documents keep their body and headers on a navigation", async () => {
    const { id } = await reserved("2032-06");
    for (const [url, cookie, status] of [
      [`/documents/${id}`, h.operatorCookie, 200],
      [`/documents/${id}`, "", 401],
      [`/documents/${id}/file/extra`, "", 404],
    ] as const) {
      const res = await h.app.request(url, { headers: { ...NAVIGATIONS[0], cookie } });
      expect(res.status, url).toBe(status);
      expect(res.headers.get("referrer-policy"), url).toBeNull();
      expect(await res.text(), url).not.toContain("<!doctype html>");
    }
  });

  it("a served file keeps its bytes and headers whatever asked for it", async () => {
    const { id } = await reserved("2032-07");
    const ask = { cookie: h.operatorCookie };
    const data = await get(id, DATA_REQUESTS[0] ?? {}, ask);
    const nav = await get(id, NAVIGATIONS[0] ?? {}, ask);
    const headersOf = (res: Response) => {
      const { "x-request-id": _, ...rest } = Object.fromEntries(res.headers);
      return rest;
    };
    expect(headersOf(nav)).toEqual(headersOf(data));
    expect(nav.headers.get("content-security-policy")).toContain("object-src 'self'");
    expect(new Uint8Array(await nav.arrayBuffer())).toEqual(
      new Uint8Array(await data.arrayBuffer()),
    );
  });
});

describe("AC28.8 the SPA sends no referrer", () => {
  it("index.html asks for no-referrer", () => {
    const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
    expect(html).toContain('<meta name="referrer" content="no-referrer" />');
  });
});
