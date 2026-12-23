import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { PRODUCTION_COMMIT } from "../scripts/seal/names.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { parseRunbook } from "../scripts/seal/runbook-rules.mjs";

// AC24.6: the RUNBOOK's own blocks, run as pasted, with recorders in place of every command. One
// command fails at a time and nothing after it may start. zsh is what the RUNBOOK names; CI has
// bash only.

const blocks = new Map<string, string>(
  parseRunbook(readFileSync("docs/RUNBOOK.md", "utf8")).blocks.map(
    (block: { id: string; text: string }) => [block.id, block.text],
  ),
);
const SHELLS = [
  ["/bin/zsh", "-f"],
  ["/bin/bash", "--norc"],
].filter(([file]) => existsSync(file as string)) as [string, string][];
const RECORDED = [
  ...["age-keygen", "bash", "cat", "chmod", "cp", "createdb", "curl", "date", "docker", "dropdb"],
  ...["git", "ls", "mkdir", "mktemp", "mv", "nc", "npm", "npx", "openssl", "pg_restore", "psql"],
  ...["rm", "rmdir", "shasum", "tar"],
];
/** Filters of a pipeline: the real ones, by absolute path. */
const REAL = ["grep", "sort", "tail", "xargs"];

/** What a recorder prints, by the start of its command line. */
const ANSWERS: [start: string, text: string][] = [
  ["docker compose config --services", "api\nops\npostgres\n"],
  ["docker compose config --images", "spendgate:x\nspendgate-ops:x\npostgres:18\n"],
  ["npm run --silent backup", "backup: x\nbackups/yeni\n"],
  ["cat var/compose/yedek-onceki.txt", "backups/onceki\n"],
  ["cat var/compose/commit", "eski-commit\n"],
  ["git log", "tasiyan-commit\n"],
  ["git rev-parse", "simdiki-commit\n"],
  ["mktemp", "gecici\n"],
  ["date", "20261223010000\n"],
  ["ls -d", "var/restore-offsite/20261223T000000Z\n"],
];
const FILES = [
  ...["var/compose/imaj-onceki.txt", "backups/onceki/SHA256SUMS", "gecici/x"],
  ...["gecici/x.pem", "gecici/x.key", "var/restore-offsite/20261223T000000Z/build-info.json"],
];
const RENAMED = "spendgate_yukseltilmis";
/** A block that needs another starting point than an installation with nothing half done. */
const START: Record<string, { psql?: string; files?: string[]; absent?: string[] }> = {
  G4A: { files: ["var/compose/storage/x"] },
  G4B: { psql: "0\n" },
  G4C: { psql: `${RENAMED}\n`, files: ["var/compose/storage_geri/yeni"] },
  G4D: { psql: "1\n", files: ["var/compose/storage_yukseltilmis/eski"] },
  R6: { absent: ["gecici/x", "gecici/x.pem", "gecici/x.key"] },
};

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "spendgate-runbook-")));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

/**
 * One folder of recorders for the whole file: macOS scans every new executable the first time it
 * runs. CALLS, FAIL_AT, PSQL and REAL say what one run of a block wants.
 */
const bin = join(scratch, "bin");
beforeAll(() => {
  mkdirSync(bin);
  const recorder = `#!/bin/sh
name="\${0##*/}"
if [ "$name" = "$REAL" ]; then exec "/bin/$name" "$@"; fi
echo "$name $*" >> "$CALLS"
n=0
while read -r _; do n=$((n + 1)); done < "$CALLS"
usual=0
[ "$name" = nc ] && usual=1 # the port must not answer
if [ "$n" -eq "$FAIL_AT" ]; then exit $((1 - usual)); fi
case "$name $*" in
  psql*) printf '%s' "$PSQL" ;;
  ${ANSWERS.map(([start, text]) => `'${start}'*) printf '%s' '${text}' ;;`).join("\n  ")}
esac
exit "$usual"
`;
  for (const name of RECORDED) writeFileSync(join(bin, name), recorder, { mode: 0o755 });
  for (const name of REAL) {
    const file = [`/bin/${name}`, `/usr/bin/${name}`].find((path) => existsSync(path)) as string;
    symlinkSync(file, join(bin, name));
  }
});

type Setup = { psql?: string; files?: string[]; absent?: string[]; real?: string };
let runs = 0;
function sandbox({ files = [], absent = [] }: Setup) {
  runs += 1;
  const dir = join(scratch, String(runs));
  const cwd = join(dir, "kurulum");
  mkdirSync(join(cwd, "var/compose"), { recursive: true });
  for (const file of [...FILES, ...files].filter((name) => !absent.includes(name))) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), `${file}\n`);
  }
  writeFileSync(join(cwd, ".env"), "SPENDGATE_TLS_HOST=x\n");
  return { dir, cwd };
}

/** Runs one block once; `failAt` is the number of the command that fails, 0 for none. */
async function run(
  id: string,
  setup: Setup = {},
  failAt = 0,
  [shell, flag] = SHELLS[0] ?? ["", ""],
) {
  const text = blocks.get(id);
  if (!text) throw new Error(`RUNBOOK'ta blok yok: ${id}`);
  const all = { ...START[id], ...setup };
  const { dir, cwd } = sandbox(all);
  const child = spawn(shell, [flag, "-c", text], {
    cwd,
    env: {
      ...{ CALLS: join(dir, "calls"), PSQL: all.psql ?? "", REAL: all.real ?? "" },
      ...{ PATH: bin, HOME: dir, FAIL_AT: String(failAt), K: "k", D: "gecici", ESKI: "eski" },
      ...{ SURUM: "v3.0.0", KLASOR: ".", DEPO_ADRESI: "x", MIGRATION: "0001_x", GELEN: "y" },
      ...{ DB: "postgres://spendgate@127.0.0.1:1/spendgate", DEPO: "var/compose/storage" },
    },
  });
  child.stdin.on("error", () => {}); // a block that reads nothing closes it
  child.stdin.end("bir\niki\nuc\n");
  child.stdout.resume();
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (part) => {
    stderr += part;
  });
  const [code] = (await once(child, "close")) as [number | null];
  const log = join(dir, "calls");
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  const at = (name: string) => join(cwd, "var/compose", name);
  return { code, calls, at, stderr };
}

/**
 * What may still start after a failed command. In both cases the output is empty, and what follows
 * changes nothing: GNU xargs runs its command once without arguments (macOS does not), and a
 * folder git cannot read cannot be checked out either.
 */
const AFTER: [failed: string, next: RegExp][] = [
  ["docker compose config", /^docker (compose stop|image inspect)/],
  ["git status --porcelain", /^git checkout/],
];

describe.each(SHELLS)("RUNBOOK blocks in %s", (...shell) => {
  it.each([...blocks.keys()])("%s stops at the first command that fails", async (id) => {
    const whole = await run(id, {}, 0, shell);
    expect(whole).toMatchObject({ code: 0, stderr: "" });
    const each = await Promise.all(whole.calls.map((_call, i) => run(id, {}, i + 1, shell)));
    for (const [i, { code, calls }] of each.entries()) {
      const failed = calls[i] ?? "";
      const next = AFTER.find(([start]) => failed.startsWith(start))?.[1];
      const later = calls.slice(i + 1).filter((call) => !next?.test(call));
      expect({ failed, later }).toEqual({ failed, later: [] });
      if (!next) expect({ failed, code }).not.toEqual({ failed, code: 0 });
    }
  });
});

describe("the rollback of path b (G4)", () => {
  const names = (calls: string[]) => calls.map((call) => call.split(" ")[0]);
  const has = (calls: string[], start: string) => calls.some((call) => call.startsWith(start));

  it("renames nothing before the copy is verified and the gate has passed", async () => {
    const { calls } = await run("G4");
    const at = (start: string) => calls.findIndex((call) => call.startsWith(start));
    expect(at("npx tsx src/db/backup-manifest.ts verify")).toBeGreaterThan(at("tar"));
    const renames = (all: string[]) => all.filter((call) => call.includes("ALTER DATABASE"));
    expect(renames(calls)).toHaveLength(1);
    expect(calls.indexOf(renames(calls)[0] ?? "")).toBeGreaterThan(at("npm run db:check"));
    for (const step of ["npx", "npm"]) {
      const failed = await run("G4", {}, names(calls).indexOf(step) + 1);
      expect(failed.code).not.toBe(0);
      expect(renames(failed.calls)).toEqual([]);
      expect(has(failed.calls, "mv")).toBe(false);
    }
  });

  it.each([
    ["the upgraded store of an earlier rollback", "", ["storage_yukseltilmis/x"]],
    ["the upgraded database of an earlier rollback", RENAMED, []],
    ["a half made copy of the database", "spendgate_geri", []],
    ["a half made copy of the store", "", ["storage_geri/x"]],
  ])("does not start next to %s", async (_what, psql, files) => {
    const setup = { psql, files: files.map((name) => `var/compose/${name}`) };
    const { code, calls } = await run("G4", setup);
    expect(code).not.toBe(0);
    expect(names(calls)).toEqual(["cat", "psql"]);
  });

  it.each([
    ["the names have changed", "1\n", 0],
    ["the server does not answer", "0\n", 1],
  ])("the cleanup deletes nothing when %s", async (_why, psql, failAt) => {
    const { code, calls } = await run("G4B", { psql }, failAt);
    expect(code).not.toBe(0);
    expect(names(calls)).toEqual(["psql"]);
  });

  describe("finishing after the rename", () => {
    const finish = (files: string[], psql = RENAMED) =>
      run("G4C", { psql, real: "mv", files: files.map((name) => `var/compose/${name}`) });

    it.each([
      ["neither folder was moved", ["storage/yukseltilen", "storage_geri/yeni"]],
      ["only the first was moved", ["storage_yukseltilmis/yukseltilen", "storage_geri/yeni"]],
    ])("%s", async (_state, files) => {
      const { code, at } = await finish(files);
      expect(code).toBe(0);
      expect(existsSync(at("storage/yeni"))).toBe(true);
      expect(existsSync(at("storage_yukseltilmis/yukseltilen"))).toBe(true);
      expect(existsSync(at("storage_geri"))).toBe(false);
    });

    it.each([
      ["both were moved", ["storage/yeni", "storage_yukseltilmis/yukseltilen"], RENAMED],
      ["the names have not changed", ["storage/yukseltilen", "storage_geri/yeni"], ""],
      [
        "the names have not changed and an earlier copy has the upgraded name",
        ["storage/yukseltilen", "storage_geri/yeni"],
        `spendgate_geri ${RENAMED}`,
      ],
      ["all three are there", ["storage/a", "storage_yukseltilmis/b", "storage_geri/c"], RENAMED],
    ])("moves nothing when %s", async (_state, files, psql) => {
      const { code, at } = await finish(files, psql);
      expect(code).not.toBe(0);
      for (const file of files) expect(existsSync(at(file)), file).toBe(true);
    });
  });

  describe("an earlier rollback's copy gets a dated name (G4D)", () => {
    const old = "var/compose/storage_yukseltilmis/eski";
    const move = (setup: Setup) => run("G4D", { real: "mv", ...setup });
    const renamed = (calls: string[]) => calls.filter((call) => call.includes("ALTER DATABASE"));

    it("both the database and the store, with one date", async () => {
      const { code, calls, at } = await move({});
      expect(code).toBe(0);
      expect(renamed(calls).join()).toContain(`${RENAMED} RENAME TO ${RENAMED}_20261223010000`);
      expect(existsSync(at("storage_yukseltilmis_20261223010000/eski"))).toBe(true);
    });

    it("only what is there", async () => {
      const store = await move({ psql: "0\n" });
      expect([store.code, renamed(store.calls)]).toEqual([0, []]);
      const database = await move({ files: [] });
      expect([database.code, renamed(database.calls).length]).toEqual([0, 1]);
    });

    it("nothing while the store of the running database still waits to be moved", async () => {
      const { code, calls } = await move({ files: [old, "var/compose/storage_geri/yeni"] });
      expect(code).not.toBe(0);
      expect(calls).toEqual([]);
    });
  });
});

describe("the upgrade", () => {
  it("Y0 leaves a version that is already written", async () => {
    const { code, at } = await run("Y0", { files: ["var/compose/commit.txt"] });
    expect(code).not.toBe(0);
    expect(readFileSync(at("commit.txt"), "utf8")).toBe("var/compose/commit.txt\n");
    const first = await run("Y0");
    expect(readFileSync(first.at("commit.txt"), "utf8")).toBe(`${PRODUCTION_COMMIT}\n`);
  });

  it("Y5 stops only the services this compose file has, then backs up with the old code", async () => {
    const { calls, at } = await run("Y5");
    expect(calls[1]).toBe("docker compose stop api ops");
    expect(calls[2]).toMatch(/^npm run --silent backup -- postgres:\S+ backups var\/compose\/st/);
    expect(readFileSync(at("yedek-onceki.txt"), "utf8")).toBe("backups/yeni\n");
  });
});
