import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { captureOutput } from "./log-capture";

// ADR-0030 §4: the file error page loads no stylesheet, so its colours are written out. They are
// the values of tokens.css, and this keeps them so.
const TOKENS = readFileSync(join(process.cwd(), "src/client/tokens.css"), "utf8");

function token(name: string) {
  const value = new RegExp(`${name}:\\s*(#[0-9a-f]{6});`).exec(TOKENS)?.[1];
  expect(value, name).toBeDefined();
  return value;
}

/** The `color`, `background` or `outline` colour of one rule of the page's own style. */
function colourOf(style: string, selector: string, property: string) {
  const rule = new RegExp(`(?:^|})${selector}\\{([^}]*)\\}`).exec(style)?.[1] ?? "";
  return new RegExp(`(?:^|;)${property}:[^;]*?(#[0-9a-f]{6})`).exec(rule)?.[1];
}

describe("the file error page's colours", () => {
  it("are the Savak tokens", async () => {
    // A request without a session or a token is refused before the database is asked.
    const store = createBlobStore(tmpdir());
    const app = createApp({} as Db, new FakeLLMAdapter(new Map()), undefined, store);
    const url = "/documents/00000000-0000-4000-8000-000000000000/file";
    let html = "";
    await captureOutput(async () => {
      const res = await app.request(url, { headers: { "sec-fetch-dest": "document" } });
      expect(res.status).toBe(401);
      html = await res.text();
    });
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";

    for (const [selector, property, name] of [
      ["body", "background", "--sv-ground"],
      ["body", "color", "--sv-ink"],
      ["header", "background", "--sv-strip"],
      ["header", "color", "--sv-on-iron"],
      ["a", "background", "--sv-iron"],
      ["a", "color", "--sv-on-iron"],
      ["a:focus-visible", "outline", "--sv-focus"],
    ] as const)
      expect(colourOf(style, selector, property), `${selector} ${property}`).toBe(token(name));
  });
});
