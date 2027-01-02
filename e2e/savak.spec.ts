import { E2E_FINANCE, E2E_OPERATOR } from "../playwright.config";
import { DICTIONARIES } from "../src/client/i18n/dictionary";
import { flattenDictionary } from "../tests/i18n-flatten";
import { openEnvelope, resetDocuments } from "./support/db";
import { expect, type Page, test } from "./support/test";
import { login, logout, submitForApproval, tr, upload } from "./support/ui";

const KEYS = [...flattenDictionary(DICTIONARIES.tr).keys()];
const ME = "**/auth/me";
const LOGIN = "**/auth/login";

const email = (page: Page) => page.getByRole("textbox", { name: "E-posta", exact: true });
const password = (page: Page) => page.getByLabel("Şifre", { exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "Giriş yap", exact: true });
const retry = (page: Page) => page.getByRole("button", { name: "Yeniden dene", exact: true });
const heightOf = async (target: ReturnType<typeof submit>) => (await target.boundingBox())?.height;

/** Opens the app with no server behind GET /auth/me: the opening screen and its button. */
async function openUnreachable(page: Page) {
  await page.route(ME, (route) => route.abort());
  await page.goto("/");
  await expect(retry(page)).toBeVisible();
}

async function openForm(page: Page) {
  await page.unroute(ME);
  await page.goto("/");
  await expect(submit(page)).toBeVisible();
}

test.beforeAll(resetDocuments);

test("AC25.1: without the savak layer the old screens are the same to the byte, Savak's are not", async ({
  page,
  context,
}) => {
  await openEnvelope("Operations", "2026-11", 1_000_000);
  /** Whether the page looks the same once every rule of the layer is taken out. */
  const unchanged = async (target: Page) => {
    // Painted whole each time: a corner painted in parts can differ from itself by a pixel.
    const shot = async () => {
      await target.evaluate(async () => {
        const root = document.documentElement;
        for (const visibility of ["hidden", ""]) {
          root.style.visibility = visibility;
          await new Promise((painted) =>
            requestAnimationFrame(() => requestAnimationFrame(painted)),
          );
        }
      });
      return target.screenshot({ animations: "disabled", fullPage: true });
    };
    await target.waitForLoadState("networkidle");
    await target.evaluate(() => document.fonts.ready);
    const before = await shot();
    const dropped = await target.evaluate(() => {
      let count = 0;
      for (const sheet of document.styleSheets) {
        for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
          const rule = sheet.cssRules[i];
          if (!(rule instanceof CSSLayerBlockRule) || rule.name !== "savak") continue;
          sheet.deleteRule(i);
          count += 1;
        }
      }
      return count;
    });
    expect(dropped).toBe(4);
    return before.equals(await shot());
  };
  await openForm(page);
  expect(await unchanged(page), "Giriş").toBe(false);

  await login(page, E2E_OPERATOR);
  await upload(page, "fatura-onay.pdf");
  const link = await submitForApproval(page);
  expect(await unchanged(page), "Masa").toBe(true);
  const approver = await context.newPage();
  await approver.goto(link);
  await expect(approver.getByRole("region", { name: tr.approval.title })).toBeVisible();
  expect(await unchanged(approver), "Onaycı").toBe(false);
  await approver.close();
  await logout(page);

  await login(page, E2E_FINANCE);
  await expect(page.getByRole("link", { name: tr.common.screens.budget })).toBeVisible();
  expect(await unchanged(page), "Bütçe").toBe(true);
  await page.goto("/?view=admin");
  await page.setViewportSize({ width: 1280, height: 6000 }); // the old frame scrolls inside itself
  await expect(page.locator(".sv-events tbody tr").first()).toBeVisible(); // Slice 37: Savak's log
  expect(await unchanged(page), "Yönetim").toBe(false);
});

test("AC25.2: Giriş loads only from its own address, in its own fonts", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await openForm(page);
  await page.waitForLoadState("networkidle");
  const own = new URL(page.url()).origin;
  expect(asked.length).toBeGreaterThan(5);
  const remote = asked.filter((url) => !/^(?:data|blob):/.test(url));
  expect(remote.filter((url) => new URL(url).origin !== own)).toEqual([]);

  const faces = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts]
        .filter((f) => f.status === "loaded")
        .map((f) => `${f.family.replaceAll('"', "")} ${f.weight}`)
        .sort();
    });
  const used = [
    "Barlow Semi Condensed 400",
    "Barlow Semi Condensed 500",
    "Barlow Semi Condensed 600",
    "Zilla Slab 600",
  ];
  expect(await faces()).toEqual(used);
  // No VKN or invoice number here, so the code font waits until something asks for it.
  await page.evaluate(() => document.fonts.load('400 15px "Chivo Mono"'));
  expect(await faces()).toEqual([...used.slice(0, 3), "Chivo Mono 400 500", ...used.slice(3)]);

  const intro = page.locator("form p").first();
  const widths = await intro.evaluate((host) =>
    [..."0123456789"].map((digit) => {
      const probe = document.createElement("span");
      probe.textContent = digit.repeat(20);
      host.append(probe);
      const { width } = probe.getBoundingClientRect();
      probe.remove();
      return width;
    }),
  );
  expect(new Set(widths).size, `digit widths ${widths.join(" ")}`).toBe(1);
});

test("AC25.4: the layout changes at 768 and 1200 only; no width scrolls sideways", async ({
  page,
}) => {
  const layout = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[class^='sv-'], [class^='sv-'] *")].map((el) => {
        const s = getComputedStyle(el);
        const height = el.matches("button, input, header") ? s.height : "";
        return [el.tagName, s.display, s.padding, s.margin, s.gap, s.fontSize, height].join(" ");
      }),
    );
  const at: Record<number, string[]> = {};
  for (const open of [openUnreachable, openForm]) {
    await open(page);
    for (const width of [320, 375, 767, 768, 1199, 1200, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      at[width] = [...(at[width] ?? []), ...(await layout())];
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `sideways scroll at ${width}`).toBe(0);
    }
  }
  expect(at[375]?.length).toBeGreaterThan(20);
  expect(at[375]).toEqual(at[320]);
  expect(at[767]).toEqual(at[375]);
  expect(at[768]).not.toEqual(at[767]);
  expect(at[1199]).toEqual(at[768]);
  expect(at[1200]).not.toEqual(at[1199]);
  expect(at[1440]).toEqual(at[1200]);
});

for (const { fault, tr: turkish, en: english } of [
  {
    fault: "a cut network",
    tr: "Sunucuya ulaşılamadı.",
    en: "The server could not be reached.",
  },
  {
    fault: "a 500",
    tr: "Beklenmeyen bir yanıt geldi.",
    en: "The server answered unexpectedly.",
  },
]) {
  test(`AC25.7: ${fault} at the start is said instead of the form, and can be tried again`, async ({
    page,
    context,
  }) => {
    const fail = { on: true };
    let release = () => {};
    let held = false;
    await page.route(ME, async (route) => {
      if (held) await new Promise<void>((resolve) => (release = resolve));
      if (!fail.on) return route.continue();
      return fault === "a 500" ? route.fulfill({ status: 500, body: "down" }) : route.abort();
    });
    await page.goto("/");
    const said = page.getByRole("status");
    await expect(said).toContainText(turkish);
    await expect(submit(page)).toHaveCount(0);
    await page.getByRole("button", { name: "English" }).click();
    await expect(said).toContainText(english);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await page.getByRole("button", { name: "Türkçe" }).click();

    held = true;
    await retry(page).press("Enter");
    await expect(said).toHaveText("Açılıyor…");
    await expect(retry(page)).toHaveCount(0);
    release();
    await expect(said).toContainText(turkish);
    // Pressed, the button takes the focus back (TS11); a retry nobody pressed moves nothing.
    await expect(retry(page)).toBeFocused();
    await retry(page).blur();
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(said).toHaveText("Açılıyor…");
    release();
    await expect(retry(page)).toBeVisible();
    await expect(retry(page)).not.toBeFocused();

    // Offline, the request still runs and fails; it is not parked until the network is back.
    held = false;
    if (fault === "a cut network") {
      await context.setOffline(true);
      await retry(page).click();
      await expect(said).toContainText(turkish);
      await expect(retry(page)).toBeVisible();
      await context.setOffline(false);
    }
    fail.on = false;
    await expect(async () => {
      if (await retry(page).isVisible()) await retry(page).click();
      await expect(submit(page)).toBeVisible({ timeout: 1000 });
    }).toPass();
  });
}

test("AC25.9: nothing moves while the sign-in runs; the old notice waits for the new answer", async ({
  page,
}) => {
  let release = () => {};
  await page.route(LOGIN, async (route) => {
    await new Promise<void>((resolve) => (release = resolve));
    await route.fulfill({ status: 401, json: { error: "INVALID_CREDENTIALS" } });
  });
  const boxes = async () => [
    await page.locator("form").boundingBox(),
    await email(page).boundingBox(),
    await submit(page).boundingBox(),
  ];
  await openForm(page);
  await email(page).fill("kisi@ornek.com.tr");
  await password(page).fill("ornek-sifre");
  const running = page.getByRole("status");
  const alert = page.getByRole("alert");

  const idle = await boxes();
  await submit(page).click();
  await expect(running).toHaveText("Giriş yapılıyor…");
  await expect(submit(page)).toBeDisabled();
  expect(await boxes()).toEqual(idle);
  release();
  await expect(alert).toHaveText("E-posta ya da şifre yanlış.");
  await expect(running).toHaveText("");
  // The disabled button lost the focus; it gets it back (levha/Giris.dc.html:53-54).
  await expect(submit(page)).toBeFocused();

  const noticed = await boxes();
  await alert.evaluate((el) => el.setAttribute("data-first", ""));
  await submit(page).click();
  await expect(running).toHaveText("Giriş yapılıyor…");
  await expect(alert).toHaveText("E-posta ya da şifre yanlış.");
  expect(await boxes()).toEqual(noticed);
  release();
  await expect(running).toHaveText("");
  expect(await boxes()).toEqual(noticed);
  // The same words again are a new alert, or a screen reader would stay silent.
  await expect(alert).toHaveText("E-posta ya da şifre yanlış.");
  await expect(alert).not.toHaveAttribute("data-first");

  // Sent from a field, the focus stays where the user types.
  await password(page).press("Enter");
  await expect(running).toHaveText("Giriş yapılıyor…");
  release();
  await expect(running).toHaveText("");
  await expect(password(page)).toBeFocused();
});

test("AC25.12, AC25.13: fields and buttons have the size of their width", async ({ page }) => {
  const sizes = [
    { width: 375, field: 48, text: "16px", signIn: 52, again: 48 },
    { width: 768, field: 40, text: "15px", signIn: 44, again: 40 },
    { width: 1440, field: 40, text: "15px", signIn: 44, again: 34 },
  ];
  await openUnreachable(page);
  for (const { width, again } of sizes) {
    await page.setViewportSize({ width, height: 800 });
    expect(await heightOf(retry(page)), `"Yeniden dene" at ${width}`).toBe(again);
  }
  await openForm(page);
  for (const { width, field, text, signIn } of sizes) {
    await page.setViewportSize({ width, height: 800 });
    for (const input of [email(page), password(page)]) {
      expect(await heightOf(input), `field at ${width}`).toBe(field);
      await expect(input).toHaveCSS("font-size", text);
    }
    expect(await heightOf(submit(page)), `"Giriş yap" at ${width}`).toBe(signIn);
    expect((await page.locator("form").boundingBox())?.width).toBe(Math.min(380, width - 32));
  }
});

test("L221: everything touched is large enough, apart, and never a raw key", async ({ page }) => {
  await page.route(LOGIN, (route) => route.abort());
  const audit = async (state: string) => {
    for (const { width, least } of [
      { width: 375, least: 44 },
      { width: 768, least: 40 },
      { width: 1024, least: 40 },
    ]) {
      await page.setViewportSize({ width, height: 800 });
      const touched = page.locator("a:visible, button:visible, input:visible");
      const boxes = await touched.evaluateAll((all) =>
        all
          .map((el) => ({ name: el.textContent, box: el.getBoundingClientRect() }))
          // "İçeriğe geç" waits above the page until it has the focus.
          .filter(({ box }) => box.bottom > 0)
          .map(({ name, box: b }) => ({ name, x: b.x, y: b.y, w: b.width, h: b.height })),
      );
      expect(boxes.length).toBeGreaterThanOrEqual(3);
      const small = boxes.filter((b) => Math.min(b.w, b.h) < least);
      expect(small, `${state} at ${width}`).toEqual([]);
      const overlaps = boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h),
      );
      expect(overlaps, `${state} at ${width}`).toEqual([]);
    }
    // biome-ignore lint/performance/useDomNodeTextContent: only rendered, visible text counts here.
    const text = await page.locator("body").innerText();
    expect(KEYS.filter((key) => text.includes(key))).toEqual([]);
  };
  await openUnreachable(page);
  await audit("opening failed");
  await openForm(page);
  await audit("form");
  await submit(page).click();
  await audit("field errors");
  await email(page).fill("kisi@ornek.com.tr");
  await password(page).fill("ornek-sifre");
  await submit(page).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await audit("notice");
});
