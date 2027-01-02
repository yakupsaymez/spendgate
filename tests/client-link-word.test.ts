/** AC29.6, L151: the word for the approval link is "onay linki" in every text of the app. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = "src/client/i18n/tr";

describe("the approval link's name", () => {
  it("never reads 'onay bağlantısı'", () => {
    const files = readdirSync(ROOT).filter((f) => f.endsWith(".ts"));
    const text = files.map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n");
    expect(files.length).toBeGreaterThan(0);
    expect(text.toLocaleLowerCase("tr")).toContain("onay linki");
    expect(text.toLocaleLowerCase("tr")).not.toMatch(/onay bağlant/);
  });
});
