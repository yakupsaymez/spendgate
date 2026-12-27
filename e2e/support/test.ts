import { relative } from "node:path";
import {
  type BrowserContext,
  test as base,
  type ConsoleMessage,
  expect,
  type TestInfo,
} from "@playwright/test";

export type { Locator, Page, Route } from "@playwright/test";
// AC23D.6: every spec takes `test` from here (biome.json forbids @playwright/test elsewhere in
// e2e/), so a DOM nesting warning in any browser context fails the test that caused it.
export { expect };

/** React's development-build texts. Playwright leaves `%s` unfilled; never match past `<`. */
const NESTING = [
  "cannot be a child of <",
  "cannot be a descendant of <",
  "cannot contain a nested",
] as const;

/** The one test that must raise a warning; it proves the audit works. No spec can opt out. */
const CONTROL = {
  file: "e2e/quarantine-notes.spec.ts",
  title: "AC23D.6: the audit catches a real React nesting warning in a browser.newContext() page",
};

const isControl = (info: TestInfo) =>
  relative(process.cwd(), info.file) === CONTROL.file &&
  info.titlePath.length === 2 &&
  info.titlePath[1] === CONTROL.title;

/** One round trip per open page: console events sent before it have arrived when it returns. */
async function settle(context: BrowserContext) {
  for (const page of context.pages()) await page.evaluate(() => undefined);
}

export const test = base.extend<{ nestingAudit: undefined }>({
  nestingAudit: [
    async ({ browser }, use, testInfo) => {
      const warnings: string[] = [];
      const contexts: BrowserContext[] = [];
      const onConsole = (message: ConsoleMessage) => {
        const text = message.text();
        if (NESTING.some((part) => text.includes(part))) warnings.push(text);
      };
      // Emitted before newContext() resolves, so the listener is there before the first page.
      const onContext = (context: BrowserContext) => {
        contexts.push(context);
        context.on("console", onConsole);
      };
      browser.on("context", onContext);
      await use(undefined);
      browser.off("context", onContext);
      for (const context of contexts) await settle(context);

      if (isControl(testInfo)) {
        expect(warnings, "the control raises exactly one DOM nesting warning").toHaveLength(1);
        expect(warnings[0]).toContain("cannot be a descendant of <");
        expect(warnings[0]).toMatch(/<div> p\b/);
      } else {
        expect(warnings, "DOM nesting warnings in the browser console").toEqual([]);
      }
    },
    { auto: true },
  ],
  // The built-in context closes before the audit ends, so its pages settle here.
  context: async ({ context }, use) => {
    await use(context);
    await settle(context);
  },
});
