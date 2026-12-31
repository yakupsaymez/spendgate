import { createHash } from "node:crypto";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";

/**
 * Slice 28 (AC28.1, AC28.2, AC28.8, ADR-0030): the invoice opened in a tab of its own shows a
 * plain page when it cannot be served; the same address asked for as data answers as before. The
 * page is self-contained and never carries the address, the token or the document id.
 */

type Lang = "tr" | "en";
type Words = { title: string; lines: string[]; retry: boolean };
type State = "failed" | "session" | "removed" | "approverFailed" | "gone";

const WORDS: Record<Lang, Record<State, Words>> = {
  tr: {
    failed: {
      title: "Fatura alınamadı.",
      lines: ["Yine olmazsa bu sekmeyi kapatıp Savak'a dönün."],
      retry: true,
    },
    session: {
      title: "Oturumunuz kapandı.",
      lines: ["Bu sekmeyi kapatın; Savak'ta yeniden giriş yapın."],
      retry: false,
    },
    removed: {
      title: "Saklama süresi dolduğu için dosya kaldırıldı.",
      lines: ["Bu sekmeyi kapatıp Savak'a dönün."],
      retry: false,
    },
    approverFailed: {
      title: "Fatura alınamadı.",
      lines: ["Yine olmazsa bu sekmeyi kapatıp karar sayfasına dönün."],
      retry: true,
    },
    gone: {
      title: "Link geçersiz",
      lines: [
        "Link yenilenmiş, faturaya karar verilmiş ya da onay süresi dolmuş.",
        "Son gelen e-postadaki linki deneyin; o da açılmazsa operatöre sorun.",
      ],
      retry: false,
    },
  },
  en: {
    failed: {
      title: "The invoice could not be loaded.",
      lines: ["If it fails again, close this tab and go back to Savak."],
      retry: true,
    },
    session: {
      title: "Your session has ended.",
      lines: ["Close this tab and sign in to Savak again."],
      retry: false,
    },
    removed: {
      title: "The file was removed because its retention period ended.",
      lines: ["Close this tab and go back to Savak."],
      retry: false,
    },
    approverFailed: {
      title: "The invoice could not be loaded.",
      lines: ["If it fails again, close this tab and go back to the approval page."],
      retry: true,
    },
    gone: {
      title: "Link no longer valid",
      lines: [
        "The link was replaced, the invoice was decided, or its approval window ended.",
        "Try the link in the latest email; if that fails, ask the operator.",
      ],
      retry: false,
    },
  },
};
const RETRY = {
  tr: { label: "Yeniden dene", busy: "Fatura yükleniyor…" },
  en: { label: "Try again", busy: "Loading the invoice…" },
};

/** With `?approval=` the tab is the approver's: no session sentence, ever (AC28.2). */
function stateOf(status: number, approver: boolean): State {
  if (approver) return [401, 403, 410].includes(status) ? "gone" : "approverFailed";
  if (status === 401) return "session";
  return status === 410 ? "removed" : "failed";
}

/** The values of tokens.css (--sv-*): this page loads no stylesheet, so they are written out. */
const STYLE = [
  "*{box-sizing:border-box}",
  "body{margin:0;background:#d8d6cd;color:#171b1d;font:16px/1.45 system-ui,sans-serif}",
  "header{display:flex;align-items:center;min-height:56px;padding:0 16px;background:#171b1d;color:#f2f1eb;font-size:21px;font-weight:600}",
  "main{display:flex;flex-direction:column;align-items:flex-start;gap:14px;max-width:632px;margin:0 auto;padding:28px 16px 32px}",
  "h1,p{margin:0;overflow-wrap:anywhere}",
  "h1{font-size:21px;line-height:1.25;font-weight:600}",
  "a{display:inline-flex;align-items:center;height:48px;padding:0 16px;border-radius:2px;background:#2a2f32;color:#f2f1eb;font-weight:500;text-decoration:none}",
  "a:focus-visible{outline:2px solid #1f4d3f;outline-offset:2px}",
  // The phone's board (docs/DESIGN.md §3): 22 px titles, and 8 px between two sentences.
  "@media (max-width:767.98px){header,h1{font-size:22px}p+p{margin-top:-6px}}",
].join("");

const hashOf = (content: string) =>
  `'sha256-${createHash("sha256").update(content).digest("base64")}'`;

function render(lang: Lang, words: Words) {
  const { label, busy } = RETRY[lang];
  // The link loads this same address again; the script only says that it is doing so.
  const script = words.retry
    ? `document.querySelector("a").addEventListener("click",function(){document.querySelector("[role=status]").textContent=${JSON.stringify(busy)}})`
    : null;
  const [first = "", ...rest] = words.lines;
  const html = [
    "<!doctype html>",
    `<html lang="${lang}">`,
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>Savak</title><style>${STYLE}</style></head>`,
    "<body><header>Savak</header><main>",
    `<h1>${words.title}</h1>`,
    words.retry ? `<a href="">${label}</a>` : "",
    ...[first, ...rest].map((line) => `<p>${line}</p>`),
    script ? `<p role="status"></p><script>${script}</script>` : "",
    "</main></body></html>",
  ].join("");
  const csp = [
    "default-src 'none'",
    `style-src ${hashOf(STYLE)}`,
    ...(script ? [`script-src ${hashOf(script)}`] : []),
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
  return { html, csp };
}

/** A tab of its own, not the page's `<object>`, `<img>` or a script asking for data. */
function isNavigation(c: Context): boolean {
  const destination = c.req.header("sec-fetch-dest");
  if (destination !== undefined) return destination === "document";
  return c.req.header("accept")?.includes("text/html") ?? false;
}

/**
 * Wraps the file route, so it sees every refusal, `onError`'s 500 included. Every answer leaves
 * with `no-referrer`: the approver's token is in the query of this address (#105).
 */
export const fileResponsePolicy = createMiddleware(async (c, next) => {
  await next();
  const { status } = c.res;
  if (status >= 400 && isNavigation(c)) {
    const lang: Lang = c.req.query("lang") === "en" ? "en" : "tr";
    const state = stateOf(status, c.req.query("approval") !== undefined);
    const { html, csp } = render(lang, WORDS[lang][state]);
    c.res = new Response(html, {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": csp,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  c.header("Referrer-Policy", "no-referrer");
});
