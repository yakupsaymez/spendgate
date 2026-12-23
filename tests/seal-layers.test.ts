import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { assertComposeConfig } from "../scripts/seal/compose-config.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as layers from "../scripts/seal/layers.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as names from "../scripts/seal/names.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { assertSealEnv } from "../scripts/seal/root.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { composeBase } from "../scripts/seal/rules.mjs";

// Slice 24 C5: the compose layer follows the commit in kurulum/, and .env holds the names the
// RUNBOOK lists and no others.

const home = realpathSync(mkdtempSync(join(tmpdir(), "spendgate-seal-layers-")));
const places = names.placesOf(home);
mkdirSync(places.install, { recursive: true });
afterAll(() => rmSync(home, { recursive: true, force: true }));
const RUN = "a".repeat(40);
const written = (head: string) => {
  layers.writeLayer(places, head, RUN);
  return existsSync(places.layer) ? readFileSync(places.layer, "utf8") : null;
};
const images = (text: string | null) => [
  ...new Set([...(text ?? "").matchAll(/image: (spendgate\S+)/g)].map(([, image]) => image)),
];

describe("the compose layer of a commit", () => {
  it.each([
    [names.V2_COMMIT, ["spendgate-seal:v2.0.0"]],
    [names.PRODUCTION_COMMIT, ["spendgate-seal:cb167d7", "spendgate-seal-ops:cb167d7"]],
    [RUN, ["spendgate-seal:v3", "spendgate-seal-ops:v3"]],
  ])("%s", (head, expected) => {
    const text = written(head);
    expect(images(text)).toEqual(expected);
    expect(text).not.toContain("SEAL_TAG:-");
    for (const image of expected) expect(names.SEAL_IMAGES).toContain(image);
  });

  it("is removed for any other commit: no stack starts there", () => {
    expect(written(RUN)).not.toBeNull();
    expect(written("b".repeat(40))).toBeNull();
  });

  it("v2's layer builds nothing and names no v3 service", () => {
    const text = written(names.V2_COMMIT) ?? "";
    expect(text).toContain("build: !reset null");
    expect(text).not.toMatch(/^ {2}(ops|proxy|minio|mc):/m);
  });
});

// `docker compose config` needs no daemon (tests/tls-config.test.ts reads the other sets this way).
describe("what compose makes of a layer passes the drill's own check", () => {
  const V2 = `name: spendgate
services:
  postgres:
    image: postgres:18
    ports: ["127.0.0.1:\${SPENDGATE_PG_PORT:-5433}:5432"]
  migrate: { build: ., image: "spendgate:2.0.0" }
  api:
    image: spendgate:2.0.0
    ports: ["127.0.0.1:\${SPENDGATE_HTTP_PORT:-3200}:3000"]
  seed: { image: "spendgate:2.0.0", profiles: ["seed"] }
  mailpit:
    image: axllent/mailpit:latest
    ports: ["127.0.0.1:\${SPENDGATE_MAILPIT_PORT:-8125}:8025"]
`;
  const today = readFileSync("docker-compose.yml", "utf8");

  it.each([
    ["v2.0.0", names.V2_COMMIT, V2],
    ["cb167d7", names.PRODUCTION_COMMIT, today],
    ["v3", RUN, today],
  ])("%s", (_name, head, base) => {
    writeFileSync(join(places.install, "docker-compose.yml"), base);
    layers.writeLayer(places, head, RUN);
    layers.writeEnv(places, "kosu", {
      ...{ POSTGRES_PASSWORD: "x", SPENDGATE_HTTP_PORT: "13200", SPENDGATE_PG_PORT: "15433" },
      ...{ SPENDGATE_MAILPIT_PORT: "18125", BACKUP_S3_ENDPOINT: "http://minio:9000" },
    });
    const args = [...composeBase(places), "--profile", "*", "config", "--format", "json"];
    const env = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" };
    const res = spawnSync("docker", args, { encoding: "utf8", env });
    expect(res.status, res.stderr).toBe(0);
    const config = JSON.parse(res.stdout);
    expect(() => assertComposeConfig(config, places)).not.toThrow();
    const build = config.services.migrate.build;
    if (head === names.V2_COMMIT) expect(build ?? null).toBeNull();
    else expect(build.context).toBe(places.install);
  });
});

describe("the placeholder .env", () => {
  const text = [
    ...["**Adlar**", "- `A`", "- `B`, `C` (gerekirse `D`) ya da `KANAL=disabled`", ""],
    ...["- `LISTEDEN_SONRA`", "**Bos**", "düz metin"],
  ].join("\n");
  const groups = layers.envGroups(text, "Adlar");

  it("reads names, the optional ones left out, and the alternative", () => {
    expect(groups).toEqual([
      { names: ["A"], instead: null },
      { names: ["B", "C"], instead: "KANAL=disabled" },
    ]);
    expect(() => layers.envGroups(text, "Yok")).toThrow("liste yok");
    expect(() => layers.envGroups(text, "Bos")).toThrow("liste boş");
  });

  it("needs a value for every name; the alternative only when the group has none", () => {
    expect(layers.envOf(groups, { A: "1" })).toEqual({ A: "1", KANAL: "disabled" });
    expect(layers.envOf(groups, { A: "1", B: "2", C: "3" })).toEqual({ A: "1", B: "2", C: "3" });
    expect(() => layers.envOf(groups, { A: "1", B: "2" })).toThrow("değer yok: C");
    expect(() => layers.envOf(groups, {})).toThrow("değer yok: A");
  });

  it("carries the run's mark", () => {
    layers.writeEnv(places, "kosu", { A: "1" });
    expect(readFileSync(places.envFile, "utf8")).toBe("# SPENDGATE-SEAL-YER-TUTUCU kosu\nA=1\n");
    expect(() => assertSealEnv(places.envFile, "kosu")).not.toThrow();
    expect(() => assertSealEnv(places.envFile, "baska")).toThrow();
  });

  it("the RUNBOOK's two lists hold what the API and ops refuse to start without", () => {
    const runbook = readFileSync("docs/RUNBOOK.md", "utf8");
    const listed = (heading: string) =>
      (layers.envGroups(runbook, heading) as { names: string[] }[]).flatMap((g) => g.names);
    const upgrade = listed("v3.0.0'ın yeni zorunlu adları");
    expect(upgrade).toEqual(expect.arrayContaining(["COMPANY_TAX_ID", "BACKUP_AGE_RECIPIENT"]));
    expect(listed("Kurulumun zorunlu adları")).toEqual(
      expect.arrayContaining(["POSTGRES_PASSWORD", "ANTHROPIC_API_KEY", ...upgrade]),
    );
  });
});
