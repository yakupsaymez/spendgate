// The approver's page without a server behind it: the documents of the Onaycı boards as the answer
// of GET /approvals/:token. For the states a real document reaches slowly or never (a cut network,
// 71 hours, a KamuSM seal); the real path is in approval, approver-invoice and einvoice-* specs.
import type { ApprovalView } from "../../src/client/api";
import { GAD, KIT, PKT, PNG, SRB, TGS } from "./approval-docs";
import { expect, type Page, type Route } from "./test";

export const NO_ANSWER = "Sunucudan yanıt gelmedi; karar kaydedilmiş olabilir. Yeniden deneyin.";
export const TOO_MANY =
  "Kısa sürede çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin.";
export const EXPIRED = "Onay süresi doldu; operatörden belgeyi yeniden onaya sunmasını isteyin.";

export const LINK = `/approve/${"x".repeat(43)}`;
/** The opening request itself, for a test that answers it by hand. */
export const VIEW_REQUEST = "**/approvals/*";
/** The stored invoice, asked for with the link's own token. */
export const FILE_REQUEST = /\/documents\/[^/]+\/file\?approval=/;
/** Both decisions: `POST /approvals/:token/approve` and `…/reject`. */
export const DECISION_REQUEST = /\/approvals\/[^/]+\/(?:approve|reject)$/;

/** The boards' moment, 17.12.2026 16:41 in Istanbul: the short dates must not depend on the year. */
export const NOW = new Date("2026-12-17T13:41:00.000Z");

export { GAD, KIT, PKT, PNG, SRB, TGS };

/** An upright page of 1240 × 1754, as the answer of the file request. */
export const picture = (route: Route) =>
  route.fulfill({
    contentType: "image/svg+xml",
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754"><rect width="1240" height="1754" fill="#fff"/><text x="90" y="160" font-size="44">FATURA TGS2026000000618</text><path d="M90 200h1060M90 1600h1060" stroke="#222" stroke-width="3"/></svg>`,
  });

/** An empty sheet of any other shape. */
export const drawn = (width: number, height: number) => (route: Route) =>
  route.fulfill({
    contentType: "image/svg+xml",
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#fff"/></svg>`,
  });

export const pane = (page: Page) => page.locator(".sv-ap-pane");
export const showLink = (page: Page) => button(page, "Faturayı göster");

/**
 * The picture's own window, by the name a screen reader gives it at the width the page has now: the
 * phone's name tells of fingers, the wider one of the wheel.
 */
export const windowOf = (page: Page) =>
  pane(page).getByRole("region", {
    name:
      (page.viewportSize()?.width ?? 0) < 768
        ? "Faturanın görüntüsü. İki parmakla ya da çift dokunuşla yakınlaştırın; büyükken sürükleyin."
        : "Faturanın görüntüsü. Yakınlaştırmak için Ctrl ya da Cmd ile tekerleği çevirin; büyükken sürükleyin.",
    exact: true,
  });
export const loaded = (page: Page) =>
  expect
    .poll(() =>
      pane(page)
        .locator("img")
        .evaluate((n: HTMLImageElement) => n.complete && n.naturalWidth > 0),
    )
    .toBe(true);

/** The photographed invoice, open and drawn. */
export async function openPicture(page: Page, width: number, answer = picture) {
  await page.setViewportSize({ width, height: 900 });
  await page.unroute(FILE_REQUEST);
  await page.route(FILE_REQUEST, answer);
  await openStub(page, PNG);
  if (width < 1200) await showLink(page).click();
  await loaded(page);
}

export const region = (page: Page, lang: "tr" | "en" = "tr") =>
  page.getByRole("region", { name: lang === "tr" ? "Fatura onayı" : "Invoice approval" });
export const button = (page: Page, name: string) =>
  region(page).getByRole("button", { name, exact: true });
export const heading = (page: Page, name: string) =>
  region(page).getByRole("heading", { level: 1, name });
/** The question asked in place of the buttons. */
export const confirm = (page: Page) => page.getByRole("alertdialog");
export const says = (page: Page, text: string) =>
  region(page).getByRole("alert").filter({ hasText: text });

/**
 * Before every measurement: a font that comes later (`font-display: swap`) gives the same words
 * another width.
 */
export const fontsReady = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
  });

/** How far the page can be scrolled sideways. */
export const sideways = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });

/**
 * Where each named place of the page begins and how wide it is, to compare before and after. The
 * invoice's pane and the link to it are left out: they are what leaves.
 */
export const places = async (page: Page) => {
  await fontsReady(page);
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        ".sv-ap button, .sv-ap h1, .sv-ap h2, .sv-ap table, .sv-ap tr, .sv-ap dl, .sv-ap-checks",
      ),
    ]
      .filter((n) => !n.matches(".sv-ap-pane *, .sv-link"))
      .map((n) => {
        const { left, top, width } = n.getBoundingClientRect();
        return `${n.tagName} ${[left, top + scrollY, width].map((v) => Math.round(v * 10) / 10)}`;
      }),
  );
};

type Box = { name: string; bar: boolean; x: number; y: number; width: number; height: number };

/**
 * Every control that can be touched now, with its box: not what the open viewer hides, nor what is
 * behind the phone's sheet. `bar`: it stands in the bar that stays at the foot of a phone.
 */
export const controls = async (page: Page): Promise<Box[]> => {
  await fontsReady(page);
  return page.evaluate(() => {
    const within = document.querySelector("[aria-modal=true]") ?? document;
    const foot = document.querySelector(".sv-ap-decision");
    const fixed = foot !== null && getComputedStyle(foot).position === "fixed";
    return [...within.querySelectorAll(".sv-page button, .sv-page a:not(.sv-skip)")]
      .filter((n) => n.checkVisibility({ visibilityProperty: true }))
      .map((n) => {
        const { x, y, width, height } = n.getBoundingClientRect();
        return { name: n.textContent ?? "", bar: fixed && foot.contains(n), x, y, width, height };
      });
  });
};

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;

/**
 * Large enough and apart. The page scrolls under the phone's bar, so the two are compared each with
 * its own; every control of the page must come clear of the bar instead.
 */
export async function expectTouchable(page: Page, floor: number, least = 4) {
  const boxes = await controls(page);
  expect(boxes.length).toBeGreaterThanOrEqual(least);
  // The pane's Kapat is the small button (§6.3): under the floor on the desktop only.
  const small = floor < 40 ? "Kapat" : null;
  expect(boxes.filter((b) => b.name !== small && (b.height < floor || b.width < floor))).toEqual(
    [],
  );
  const pairs = boxes.flatMap((a, i) => boxes.slice(i + 1).map((b) => [a, b] as const));
  expect(
    pairs.filter(([a, b]) => a.bar === b.bar && overlap(a, b)).map(([a, b]) => [a.name, b.name]),
  ).toEqual([]);
  if (boxes.some((b) => b.bar)) expect(await underTheBar(page)).toEqual([]);
}

/** What stays behind the bar when the browser brings it into view, as it does for the focus. */
const underTheBar = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector(".sv-ap-decision") as Element;
    const at = scrollY;
    const covered = [...document.querySelectorAll(".sv-ap-body button, .sv-ap-body a")].filter(
      (n) => {
        n.scrollIntoView({ block: "nearest" });
        // Half a pixel, as in `overlap`: the page scrolls by whole ones.
        return n.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 0.5;
      },
    );
    scrollTo(0, at);
    return covered.map((n) => n.textContent);
  });

/** The picture and its window, and how far the page itself could be moved sideways. */
export const measure = async (page: Page) => {
  await fontsReady(page);
  return windowOf(page).evaluate((box) => {
    const img = box.querySelector("img") as HTMLImageElement;
    const [b, i] = [box.getBoundingClientRect(), img.getBoundingClientRect()];
    const style = getComputedStyle(box);
    const root = document.documentElement;
    return {
      picture: { x: i.x, y: i.y, width: i.width, height: i.height },
      window: { x: b.x, y: b.y, width: b.width, height: b.height },
      inner:
        box.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight),
      sideways: box.scrollWidth - box.clientWidth,
      down: box.scrollHeight - box.clientHeight,
      left: box.scrollLeft,
      top: box.scrollTop,
      ground: style.backgroundColor,
      page: root.scrollWidth - root.clientWidth,
    };
  });
};

/**
 * What is drawn of the picture. On the phone the image's box is the whole room (`object-fit`) and the
 * picture stands in its middle; from 768 px on the two are the same.
 */
export const shown = (page: Page) =>
  pane(page)
    .locator("img")
    .evaluate((img: HTMLImageElement) => {
      const { x, y, width, height } = img.getBoundingClientRect();
      const ratio = img.naturalWidth / img.naturalHeight;
      if (getComputedStyle(img).objectFit !== "contain") return { x, y, width, height, ratio };
      const w = Math.min(width, height * ratio);
      const h = w / ratio;
      return { x: x + (width - w) / 2, y: y + (height - h) / 2, width: w, height: h, ratio };
    });

/** A real finger, up and to the left by `far`; what the window showed before and after each move. */
export async function swipe(page: Page, far: number) {
  const from = await measure(page);
  const point = (d: number) => ({ x: from.window.x + 300 - d, y: from.window.y + 300 - d });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...at: number[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(point) });
  await touch("touchStart", 0);
  const seen = [];
  for (let d = 5; d <= far; d += 5) {
    await touch("touchMove", d);
    seen.push(await measure(page));
  }
  await touch("touchEnd");
  return { from, seen };
}

/** A request held until the test lets it go. */
export function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** A decision the server recorded at 16:47 in Istanbul; the browser's clock says 16:41 (NOW). */
export const recorded = (status: "POSTED" | "REJECTED") => (route: Route) =>
  route.fulfill({ json: { status, decidedAt: "2026-12-17T13:47:00.000Z" } });
export const refused = (status: number, error: string) => (route: Route) =>
  route.fulfill({ status, json: { error } });

/**
 * Answers the page's opening request with `view` at `NOW`; a later call replaces the answer. A test
 * that lets the time pass installs the clock itself and says so: a fixed time would not move.
 * Returns once the document is on the page: `goto` alone ends before the opening request is sent,
 * and a route the test adds next would answer it.
 */
export async function openStub(page: Page, view: ApprovalView, clock: "fixed" | "own" = "fixed") {
  if (clock === "fixed") await page.clock.setFixedTime(NOW);
  await page.unroute(VIEW_REQUEST);
  await page.route(VIEW_REQUEST, (route) => route.fulfill({ json: view }));
  await page.goto(LINK);
  await page.locator(".sv-ap-top h1").waitFor();
}
