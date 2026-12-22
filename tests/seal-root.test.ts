import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import * as guard from "../scripts/seal/guard.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as sealRoot from "../scripts/seal/root.mjs";

// Slice 24 C2: what the drill may delete, which .env it may use and what it may print. No docker.

let home = "";
let root = "";
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "spendgate-seal-root-")));
  root = join(home, "spendgate-tatbikat");
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("deleting (approval item 5)", () => {
  it("empties a marked root but keeps kanit/ and the marker", () => {
    sealRoot.prepareRoot(home);
    writeFileSync(join(root, "kanit", "rapor.txt"), "x");
    mkdirSync(join(root, "v3/salt-okunur"), { recursive: true });
    writeFileSync(join(root, "v3/salt-okunur/dosya"), "x");
    chmodSync(join(root, "v3/salt-okunur"), 0o500);
    sealRoot.cleanRoot(home);
    expect(readdirSync(root).sort()).toEqual([".spendgate-seal", "kanit"]);
    expect(readFileSync(join(root, "kanit", "rapor.txt"), "utf8")).toBe("x");
    sealRoot.prepareRoot(home); // the next run accepts it again
  });

  it("never follows a symlink inside the root", () => {
    sealRoot.prepareRoot(home);
    const outside = join(home, "disarisi");
    mkdirSync(outside);
    writeFileSync(join(outside, "veri"), "x");
    chmodSync(outside, 0o500);
    symlinkSync(outside, join(root, "baglanti"));
    sealRoot.cleanRoot(home);
    expect(readdirSync(outside)).toEqual(["veri"]);
    expect(existsSync(join(root, "baglanti"))).toBe(false);
    chmodSync(outside, 0o700);
  });

  it("a root without the marker: nothing is deleted", () => {
    mkdirSync(root);
    writeFileSync(join(root, "veri"), "x");
    expect(() => sealRoot.cleanRoot(home)).toThrow(/işaret dosyası/);
    expect(() => sealRoot.prepareRoot(home)).toThrow(/işaret dosyası/);
    expect(readdirSync(root)).toEqual(["veri"]);
  });

  it("a marker that is a symlink or a folder does not count", () => {
    mkdirSync(join(root, ".spendgate-seal"), { recursive: true });
    expect(() => sealRoot.cleanRoot(home)).toThrow(/işaret dosyası/);
    rmSync(join(root, ".spendgate-seal"), { recursive: true });
    writeFileSync(join(home, "m"), "");
    symlinkSync(join(home, "m"), join(root, ".spendgate-seal"));
    expect(() => sealRoot.cleanRoot(home)).toThrow(/işaret dosyası/);
  });

  it("a root that is a symlink, even to a marked folder: nothing is deleted", () => {
    sealRoot.prepareRoot(home);
    writeFileSync(join(root, "veri"), "x");
    const moved = join(home, "baska");
    renameSync(root, moved);
    symlinkSync(moved, root);
    expect(() => sealRoot.cleanRoot(home)).toThrow(/sembolik bağ/);
    expect(() => sealRoot.prepareRoot(home)).toThrow(/sembolik bağ/);
    expect(readdirSync(moved)).toContain("veri");
  });

  it("an absent root is not an error, and a file in its place is", () => {
    expect(() => sealRoot.cleanRoot(home)).not.toThrow();
    writeFileSync(root, "x");
    expect(() => sealRoot.cleanRoot(home)).toThrow(/klasör değil/);
    expect(readFileSync(root, "utf8")).toBe("x");
  });
});

describe(".env files", () => {
  const RUN = "kosu-1";
  const line = `# SPENDGATE-SEAL-YER-TUTUCU ${RUN}`;
  const env = (text: string) => {
    const file = join(home, ".env");
    writeFileSync(file, text);
    return () => sealRoot.assertSealEnv(file, RUN);
  };

  it("accepts only this run's own placeholder", () => {
    expect(env(`${line}\nPOSTGRES_PASSWORD=x\n`)).not.toThrow();
    expect(env("POSTGRES_PASSWORD=x\n")).toThrow(/yer tutucu/);
    expect(env(`${line}0\nA=1\n`)).toThrow(/yer tutucu/);
    expect(env(`A=1\n${line}\n`)).toThrow(/yer tutucu/);
    rmSync(join(home, ".env"));
    expect(() => sealRoot.assertSealEnv(join(home, ".env"), RUN)).toThrow(/yer tutucu/);
  });

  it("refuses a symlink and compose's own settings", () => {
    expect(env(`${line}\nCOMPOSE_FILE=x.yml\n`)).toThrow(/COMPOSE_FILE/);
    expect(env(`${line}\n export DOCKER_HOST=x\n`)).toThrow(/DOCKER_HOST/);
    env(`${line}\n`);
    symlinkSync(join(home, ".env"), join(home, "bag"));
    expect(() => sealRoot.assertSealEnv(join(home, "bag"), RUN)).toThrow(/yer tutucu/);
  });

  it("a clone with a .env is refused by name, without its content", () => {
    writeFileSync(join(home, ".env.example"), "");
    expect(() => sealRoot.assertNoDotenv(home)).not.toThrow();
    writeFileSync(join(home, ".env.local"), "SECRET=deny-fake");
    chmodSync(join(home, ".env.local"), 0o000); // reading it would fail with EACCES
    expect(() => sealRoot.assertNoDotenv(home)).toThrow(/\.env\.local$/);
  });
});

describe("output and tool environment", () => {
  it("masks approval links in every form", () => {
    const token = "aB3-_x9";
    const masked = guard.mask(
      `http://h/approve/${token} "%2Fapprove%2F${token}" <a href=3D"/approve/${token}">`,
    );
    expect(masked).not.toContain(token);
    expect(masked).toContain("/approve/***");
  });

  it("finds a raw token in the evidence and names only the file", () => {
    mkdirSync(join(home, "kanit/alt"), { recursive: true });
    writeFileSync(join(home, "kanit/alt/a.log"), "x tok-1 y");
    writeFileSync(join(home, "kanit/b.log"), "temiz");
    expect(sealRoot.filesWithTokens(join(home, "kanit"), ["tok-1", "tok-2"])).toEqual([
      "alt/a.log",
    ]);
    expect(() => sealRoot.filesWithTokens(join(home, "kanit"), [])).toThrow();
    expect(() => sealRoot.filesWithTokens(join(home, "kanit"), [""])).toThrow();
  });

  const values = {
    PGPASSWORD: "p",
    DATABASE_URL: "postgres://spendgate@127.0.0.1:15432/spendgate_seal_up",
    TEST_DATABASE_URL: "postgres://spendgate@127.0.0.1:15432/spendgate_seal_gate_test",
    PG_BASE_URL: "postgres://spendgate@127.0.0.1:15432",
  };
  const base = { PATH: "/p", HOME: "/h", COMPOSE_FILE: "x", GIT_DIR: "x", SMTP_PASS: "x" };

  it("starts tools from an empty environment", () => {
    // Without PGHOST and PGPORT a tool given no URL would reach this machine's own server.
    const server = { PGHOST: "127.0.0.1", PGPORT: "15432", PGUSER: "spendgate" };
    const expected = { PATH: "/p", HOME: "/h", ...server, ...values };
    expect(guard.toolEnv(base, values)).toEqual(expected);
  });

  it("starts only listed tools, inside the root", async () => {
    const bin = join(home, "bin");
    mkdirSync(bin);
    for (const name of ["docker", "git", "bash"]) {
      writeFileSync(join(bin, name), '#!/bin/sh\necho "$PWD $*"\n');
      chmodSync(join(bin, name), 0o755);
    }
    sealRoot.prepareRoot(home);
    const { tool } = guard.createGuard({ env: { PATH: bin, HOME: home }, runId: "x" });
    const ok = await tool("git", ["status"], { values, cwd: root });
    expect(ok.stdout).toBe(`${root} status\n`);
    await tool("bash", ["scripts/backup.sh"], { values, cwd: root });
    const refused: [string, string[], string][] = [
      ["docker", ["ps"], root],
      ["sh", ["-c", "docker ps"], root],
      ["bash", ["-c", "docker ps"], root],
      ["bash", ["/tmp/x.sh"], root],
      ["git", ["status"], process.cwd()],
      ["git", ["status"], home],
    ];
    for (const [name, args, cwd] of refused) {
      await expect(tool(name, args, { values, cwd }), `${name} ${args}`).rejects.toThrow(/izin/);
    }
  });

  it.each([
    ["an empty PGPASSWORD", { PGPASSWORD: "" }, /PGPASSWORD/],
    ["no DATABASE_URL", { DATABASE_URL: undefined }, /DATABASE_URL/],
    ["no TEST_DATABASE_URL", { TEST_DATABASE_URL: undefined }, /TEST_DATABASE_URL/],
    ["no PG_BASE_URL", { PG_BASE_URL: undefined }, /PG_BASE_URL/],
    [
      "a password in a URL",
      { DATABASE_URL: "postgres://spendgate:p@127.0.0.1:15432/spendgate_seal_up" },
      /DATABASE_URL/,
    ],
    [
      "the default server",
      { DATABASE_URL: "postgres://spendgate@127.0.0.1:5432/spendgate_seal_up" },
      /DATABASE_URL/,
    ],
    ["production's server", { PG_BASE_URL: "postgres://spendgate@127.0.0.1:5433" }, /PG_BASE_URL/],
    ["spendgate_dev", { DATABASE_URL: `${values.PG_BASE_URL}/spendgate_dev` }, /DATABASE_URL/],
    ["compose settings", { COMPOSE_FILE: "x" }, /COMPOSE_FILE/],
  ])("refuses %s", (_why, change, message) => {
    expect(() => guard.toolEnv(base, { ...values, ...change })).toThrow(message);
  });
});
