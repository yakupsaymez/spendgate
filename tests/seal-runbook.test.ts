import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { healthy, mailCount } from "../scripts/seal/api.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { PRODUCTION_COMMIT, V2_COMMIT } from "../scripts/seal/names.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { createRun } from "../scripts/seal/runbook.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { createStack } from "../scripts/seal/stack.mjs";
import { cleanScratch } from "./seal-fake-docker.ts";
import { shellWorld } from "./seal-shell-world.ts";

// Slice 24 C5: the engine that runs docs/RUNBOOK.md. A run is green only when every block had the
// exit code it must have, nothing was refused, and nothing the map gives to the run was left out.

const RUN = "a".repeat(40);
const SERVER = "postgres://spendgate@127.0.0.1:15433";
const values = {
  ...{ PGPASSWORD: "p", PG_BASE_URL: SERVER, DATABASE_URL: `${SERVER}/spendgate` },
  TEST_DATABASE_URL: `${SERVER}/spendgate_x_test`,
};
const kind = existsSync("/bin/zsh") ? "zsh" : "bash";

const book = {
  blocks: [
    { id: "B1", text: "export X=bir &&\ntrue" },
    { id: "B2", text: 'test "$X" = bir &&\necho "$X"' },
    { id: "B3", text: "(exit 3)" },
    { id: "B4", text: "docker system prune -f || true" },
    { id: "B5", text: 'git checkout "$(cat hedef)"' },
  ],
  inline: [{ text: "echo <ad>" }, { text: "true x" }],
  map: {
    bloklar: { B1: ["T"], B2: ["T", "U"], B3: ["U"] },
    komutlar: [
      { komut: "echo <ad>", kosu: "T-ilk", deger: { "<ad>": "deger" } },
      { komut: "true x", istisna: "x" },
    ],
  },
};

let w: ReturnType<typeof shellWorld>;
let said: string[];
let records: Record<string, string>;
let committed: string[];
let run: ReturnType<typeof createRun>;

beforeEach(async () => {
  w = shellWorld();
  // A git that remembers what was checked out.
  const at = join(w.home, "head");
  writeFileSync(at, RUN);
  const git = `#!/bin/sh
if [ "$1" = checkout ]; then printf '%s' "$2" > '${at}'; else /bin/cat '${at}'; fi
`;
  writeFileSync(join(w.bin, "git"), git);
  chmodSync(join(w.bin, "git"), 0o755);
  mkdirSync(w.install(), { recursive: true });
  await w.guard.snapshot();
  said = [];
  records = {};
  committed = [];
  run = createRun("T", {
    ...{ guard: w.guard, book, values, shellValues: {}, commits: { run: null } },
    say: (line: string) => said.push(line),
    record: (file: string, text: string) => Object.assign(records, { [file]: text }),
    assertCommitted: (folder: string) => committed.push(folder),
  });
});
afterEach(cleanScratch);

const section = (steps: () => Promise<unknown>) => run.section("deneme", steps, { kind });
const layer = () => {
  const file = join(w.root, "katman/etkin.yml");
  return existsSync(file) ? readFileSync(file, "utf8") : null;
};

describe("one RUNBOOK run", () => {
  it("runs the blocks in one shell, records each, and ends when all of them ran", async () => {
    await section(async () => {
      await run.block("B1");
      expect((await run.block("B2")).stdout).toBe("bir\n");
      expect((await run.inline("ilk"))["echo <ad>"].stdout).toBe("deger\n");
    });
    expect(() => run.finish()).not.toThrow();
    expect(said).toEqual([
      "OK T deneme: çıkış kodları 0 0 0",
      "OK T: 2 blok ve 1 satır içi komut RUNBOOK'tan koştu",
    ]);
    expect(Object.keys(records)).toEqual(["T-01-B1", "T-02-B2", "T-03-satir-ilk"]);
    expect(records["T-02-B2"]).toMatch(/echo "\$X"\n\nçıkış 0, beklenen 0, \d+ sn\nbir\n/);
  });

  it("fails when a block or an inline command of the map was not run", async () => {
    await section(() => run.block("B1"));
    expect(() => run.finish()).toThrow("T: koşulmadı: B2, echo <ad>");
  });

  it("wants the exact exit code, also where a failure is expected", async () => {
    await section(() => run.block("B3", { code: 3 }));
    await expect(section(() => run.block("B3"))).rejects.toThrow("çıkış 3, beklenen 0");
    await expect(section(() => run.block("B1", { code: 1 }))).rejects.toThrow(
      "çıkış 0, beklenen 1",
    );
  });

  it("a refused command fails the section although the block went on", async () => {
    await expect(section(() => run.block("B4"))).rejects.toThrow("blokta reddedilen komut");
    expect(records["T-01-B4"]).toContain("reddedilen");
    expect(said).toEqual([]);
    expect(w.dockerLines()).toEqual([]);
  });

  it("knows only the RUNBOOK's own commands", async () => {
    await expect(section(() => run.block("YOK"))).rejects.toThrow("RUNBOOK'ta blok yok: YOK");
    await expect(section(() => run.inline("yok"))).rejects.toThrow("haritada komut yok");
    book.inline.shift();
    await expect(section(() => run.inline("ilk"))).rejects.toThrow("RUNBOOK'ta yok: echo <ad>");
    book.inline.unshift({ text: "echo <ad>" });
  });
});

it("a block's tools get no password and no database that the blocks did not export", async () => {
  const psql = `#!/bin/sh\necho "$PGPASSWORD $DATABASE_URL"\n`;
  writeFileSync(join(w.bin, "psql"), psql);
  chmodSync(join(w.bin, "psql"), 0o755);
  const query = `psql ${SERVER}/spendgate -X -At -c 'SELECT 1'`;
  book.blocks.push({ id: "D1", text: query });
  book.blocks.push({ id: "D2", text: `export PGPASSWORD=y && ${query}` });
  await section(async () => {
    expect((await run.block("D1")).stdout).toBe(`hedefsiz ${SERVER}/spendgate_hedefsiz\n`);
    expect((await run.block("D2")).stdout).toBe(`y ${SERVER}/spendgate_hedefsiz\n`);
  });
});

describe("the v3.0.0 tag of the clone", () => {
  const tag = async (at: string, code = 0) => {
    const calls: string[] = [];
    const guard = {
      ...{ runId: "x", places: w.guard.places, secrets: [] as string[] },
      tool: async (_name: string, args: string[]) => {
        calls.push(args.join(" "));
        if (args[0] === "tag") return { code, stdout: "", stderr: "tag already exists" };
        return { code: 0, stdout: `${at}\n`, stderr: "" };
      },
    };
    const stack = createStack({ guard, password: "p", say: () => {} }, "", w.home);
    await stack.tagRelease({ name: "B", release: () => RUN });
    return calls;
  };

  it("names the commit under test, not what is checked out", async () => {
    expect((await tag(RUN))[0]).toBe(`tag v3.0.0 ${RUN}`);
  });

  it("a tag that is there already must be on that commit", async () => {
    await expect(tag(RUN, 128)).resolves.toHaveLength(2);
    await expect(tag(V2_COMMIT, 128)).rejects.toThrow("denenen commit");
  });
});

it("Origin goes to the API only: Mailpit answers 403 to an origin that is not its own", async () => {
  const seen: [string, string | null][] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    seen.push([url, new Headers(init.headers).get("origin")]);
    return new Response(JSON.stringify({ total: 2 }));
  });
  try {
    await expect(mailCount()).resolves.toBe(2);
    await expect(healthy()).resolves.toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(seen).toEqual([
    ["http://localhost:18125/api/v1/messages", null],
    ["http://localhost:13200/healthz", "http://localhost:13200"],
  ]);
});

it("between two runs the containers, networks and volumes go, the images stay", async () => {
  expect(await w.guard.removeOwned({ keepImages: true })).toEqual([]);
  const kinds = new Set(w.dockerLines().map((line) => line.split(" ").slice(0, 2).join(" ")));
  expect([...kinds]).toEqual(["container rm", "network rm", "volume rm"]);
});

describe("the compose layer", () => {
  it("follows every checkout, and the commit under test must be the committed one", async () => {
    await run.followHead();
    expect(layer()).toContain("spendgate-seal:v3");
    expect(committed).toEqual([w.install()]);
    for (const [commit, image] of [
      [V2_COMMIT, "spendgate-seal:v2.0.0"],
      [PRODUCTION_COMMIT, "spendgate-seal:cb167d7"],
      ["c".repeat(40), null],
    ] as const) {
      writeFileSync(w.install("hedef"), commit);
      await section(() => run.block("B5"));
      if (image) expect(layer()).toContain(image);
      else expect(layer()).toBeNull();
    }
    expect(committed).toHaveLength(1);
  }, 30_000);
});
