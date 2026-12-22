import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { createGuard } from "../scripts/seal/guard.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as names from "../scripts/seal/names.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { prepareRoot } from "../scripts/seal/root.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as tools from "../scripts/seal/tools.mjs";

// Slice 24 C2b: git, npm and the PostgreSQL tools have exact argument templates too. The critic
// opened a tag in another repository with `git -C` and reached port 5433 with `psql -p`.

const home = realpathSync(mkdtempSync(join(tmpdir(), "spendgate-seal-tools-")));
const places = names.placesOf(home);
const { root, v2, v3, install } = places;
const SHA = "f".repeat(40);
const DB = "postgres://spendgate@127.0.0.1:15432/spendgate_seal_up";
const ADMIN = "postgres://spendgate@127.0.0.1:15433/postgres";
const PRODUCTION = "postgres://spendgate@127.0.0.1:5433/spendgate";
const SQL = ["-X", "-v", "ON_ERROR_STOP=1"];
const MANIFEST = "src/db/backup-manifest.ts";

beforeAll(() => {
  prepareRoot(home);
  for (const clone of [v2, v3, install]) mkdirSync(join(clone, ".git"), { recursive: true });
});
afterAll(() => rmSync(home, { recursive: true, force: true }));

type Case = [tool: string, args: string[], cwd: string];
const say = ([tool, args, cwd]: Case) => `${tool} ${args.join(" ")} (${cwd.replace(home, "~")})`;

const ALLOWED: Case[] = [
  ["git", ["clone", "--quiet", "--no-hardlinks", names.REPO, v3], root],
  ["git", ["clone", `file://${names.REPO}`, "kurulum"], root], // RUNBOOK K2
  ["git", ["checkout", "--quiet", "v2.0.0"], v2],
  ["git", ["checkout", SHA], install],
  ["git", ["switch", "main"], install],
  ["git", ["fetch", "--tags", "origin"], install],
  ["git", ["tag", "v3.0.0", SHA], install],
  ["git", ["rev-parse", "HEAD"], v3],
  ["git", ["rev-parse", "v3.0.0^{commit}"], install],
  ["git", ["status", "--porcelain"], install],
  [
    "git",
    ["diff", "--name-only", "--diff-filter=A", SHA, "v3.0.0", "--", "drizzle/*.sql"],
    install,
  ],
  ["psql", [DB, ...SQL, "-At", "-c", "SELECT 1"], v3],
  ["psql", [ADMIN, ...SQL, "--single-transaction", "-c", "A", "-c", "B"], install],
  ["createdb", [`--maintenance-db=${ADMIN}`, "spendgate_geri"], install],
  ["createdb", [`--maintenance-db=${ADMIN}`, "--template=spendgate_seal_up", "spendgate_x"], v3],
  ["dropdb", [`--maintenance-db=${ADMIN}`, "spendgate_restore_drill"], install],
  ["dropdb", ["--if-exists", `--maintenance-db=${ADMIN}`, "spendgate_geri"], install],
  [
    "pg_restore",
    ["--no-owner", "--no-acl", "--exit-on-error", `--dbname=${DB}`, "backups/x/db.dump"],
    install,
  ],
  ["npm", ["ci"], v2],
  ["npm", ["run", "db:migrate"], v3],
  ["npm", ["run", "--silent", "backup", "--", DB, "backups", "var/compose/storage"], install],
  ["npm", ["run", "check"], v2],
  ["npx", ["tsx", MANIFEST, "verify", join(root, "kaynak/m.json"), DB, "var/storage/x"], v2],
  ["bash", ["scripts/restore-drill.sh", "--from", join(root, "kaynak/yedek")], v2],
  ["tar", ["-xzf", join(root, "kaynak/i.tar.gz"), "-C", join(root, "imaj")], root],
  ["tar", ["--no-mac-metadata", "-cf", join(root, "v2.tar"), "-C", root, "index.json"], root],
];

const git = (...args: string[]): Case => ["git", args, install];
const REFUSED: Case[] = [
  // git: another repository, another configuration, anything that leaves the machine
  ["git", ["-C", names.REPO, "tag", "v3.0.0"], install],
  git("-C", names.REPO, "status", "--porcelain"),
  git(`--git-dir=${names.REPO}/.git`, "tag", "v3.0.0"),
  git("--git-dir", `${names.REPO}/.git`, "rev-parse", "HEAD"),
  git("--work-tree", names.REPO, "checkout", "main"),
  git("-c", "core.hooksPath=/tmp/x", "checkout", "main"),
  git("push"),
  git("push", "origin", "v3.0.0"),
  git("config", "core.hooksPath", "x"),
  git("remote", "set-url", "origin", "x"),
  git("commit", "-m", "x"),
  git("tag", "-d", "v2.0.0"),
  git("tag", "-f", "v3.0.0"),
  git("tag", "v3.0.0-extra", SHA),
  git("tag", "v3.0.0"), // it would name whatever is checked out: the old version, in an upgrade
  git("tag", "v3.0.0", "HEAD"),
  git("checkout", "--", "."),
  git("checkout", "-f", "main"),
  git("fetch", names.REPO),
  git("diff", "--output=/tmp/x", SHA, "v3.0.0"),
  git(),
  ["git", ["tag", "v3.0.0", SHA], v3],
  ["git", ["tag", "v3.0.0", SHA], v2],
  ["git", ["rev-parse", "HEAD"], root],
  ["git", ["clone", "--quiet", "--no-hardlinks", "https://example.com/x.git", v3], root],
  ["git", ["clone", "--quiet", "--no-hardlinks", "/tmp/x", v3], root],
  ["git", ["clone", "--quiet", "--no-hardlinks", names.REPO, "/tmp/x"], root],
  ["git", ["clone", "--quiet", "--no-hardlinks", names.REPO, `${v3}/../../x`], root],
  ["git", ["clone", "--upload-pack=x", names.REPO, v3], root],
  ["git", ["clone", "https://example.com/x.git", "kurulum"], root],
  ["git", ["clone", `file://${names.REPO}`, "baska"], root],
  ["git", ["clone", `file://${names.REPO}`, "kurulum"], install],
  ["dropdb", ["--if-exists", `--maintenance-db=${PRODUCTION}`, "spendgate_geri"], install],
  ["dropdb", ["--if-exists", `--maintenance-db=${ADMIN}`, "spendgate"], install],
  ["dropdb", ["--if-exists", "spendgate_geri"], install],
  // PostgreSQL: any server that is not the drill's
  ["psql", [PRODUCTION, ...SQL, "-c", "SELECT 1"], v3],
  ["psql", ["postgres://localhost:5432/spendgate_dev", ...SQL, "-c", "SELECT 1"], v3],
  ["psql", ["postgresql://spendgate@127.0.0.1:5433/spendgate", ...SQL, "-c", "x"], v3],
  ["psql", [`${DB}?port=5433`, ...SQL, "-c", "SELECT 1"], v3],
  ["psql", ["host=127.0.0.1 port=5433 dbname=spendgate", ...SQL, "-c", "x"], v3],
  ["psql", ["service=production", ...SQL, "-c", "x"], v3],
  ["psql", [...SQL, "-c", "SELECT 1"], v3],
  ...["-h127.0.0.1", "-p5433", "--host=127.0.0.1", "--port=5433", "--por=5433", "-Xp5433"].map(
    (flag): Case => ["psql", [DB, ...SQL, flag, "-c", "SELECT 1"], v3],
  ),
  ["psql", [DB, ...SQL, "-p", "5433", "-c", "SELECT 1"], v3],
  ["psql", [DB, ...SQL, "-h", "127.0.0.1", "-c", "SELECT 1"], v3],
  ["psql", [DB, ...SQL, "-d", PRODUCTION, "-c", "SELECT 1"], v3],
  ["psql", [DB, ...SQL, "-c", "\\connect - - 127.0.0.1 5433"], v3],
  ["psql", [DB, ...SQL, "-c", "\\! docker ps"], v3],
  ["psql", [DB, ...SQL, "-f", "/tmp/x.sql"], v3],
  ["psql", [DB, "-c", "SELECT 1"], v3], // without -X ~/.psqlrc runs
  ["createdb", ["spendgate_x"], v3],
  ["createdb", ["-p", "5433", "spendgate_x"], v3],
  ["createdb", [`--maintenance-db=${PRODUCTION}`, "spendgate_x"], v3],
  ["createdb", [`--maintenance-db=${ADMIN}`, "--port=5433", "spendgate_x"], v3],
  ["createdb", [`--maintenance-db=${ADMIN}`, "postgres://x/y"], v3],
  ["dropdb", [`--maintenance-db=${PRODUCTION}`, "spendgate"], v3],
  ["dropdb", [`--maintenance-db=${ADMIN}`, "-h", "x", "spendgate_x"], v3],
  ["dropdb", ["spendgate_x"], v3],
  ["pg_restore", ["--dbname=spendgate", "backups/db.dump"], install],
  ["pg_restore", ["-p", "5433", `--dbname=${DB}`, "backups/db.dump"], install],
  ["pg_restore", [`--dbname=${PRODUCTION}`, "backups/db.dump"], install],
  ["pg_restore", [`--dbname=${DB}`, "/tmp/db.dump"], install],
  // npm, npx, bash, tar: listed scripts, the drill's server, paths inside the root
  ["npm", ["--prefix", names.REPO, "ci"], v3],
  ["npm", ["install", "x"], v3],
  ["npm", ["exec", "docker", "ps"], v3],
  ["npm", ["run", "seal:drill"], v3],
  ["npm", ["run", "db:seed"], v3],
  ["npm", ["run", "db:migrate", "--", "x"], v3],
  ["npm", ["run", "backup", "--", PRODUCTION, "backups", "var/x"], install],
  ["npm", ["run", "backup", "--", DB, "/tmp/x", "var/x"], install],
  ["npm", ["run", "backup", "--", DB, "../../../x", "var/x"], install],
  ["npm", ["run", "secret-scan"], v3], // with docker it reads production
  ["npm", ["ci"], root],
  ["npx", ["playwright", "install"], v3],
  ["npx", ["tsx", MANIFEST, "verify", "m.json", PRODUCTION, "var/x"], v2],
  ["npx", ["tsx", "/tmp/x.ts"], v3],
  ["bash", ["scripts/restore-drill.sh", "--from", "/tmp/x"], v2],
  ["bash", ["scripts/restore-drill.sh", "--from", "x", "--source-url", PRODUCTION], v2],
  ["tar", ["-xzf", join(root, "i.tar.gz"), "-C", "/tmp"], root],
  ["tar", ["-xzPf", join(root, "i.tar.gz"), "-C", root], root],
  ["docker", ["ps"], v3],
  ["sh", ["-c", "docker ps"], v3],
  ["bash", ["-c", "docker ps"], v3],
  ["bash", ["/tmp/x.sh"], v3],
  ["git", ["status", "--porcelain"], home],
];

describe("seal drill: allowed tool commands", () => {
  it.each(ALLOWED.map((c) => [say(c), c] as const))("%s", (_name, [tool, args, cwd]) => {
    expect(() => tools.checkTool(tool, args, cwd, places)).not.toThrow();
  });
});

describe("seal drill: refused tool commands", () => {
  it.each(REFUSED.map((c) => [say(c), c] as const))("%s", (_name, [tool, args, cwd]) => {
    expect(() => tools.checkTool(tool, args, cwd, places)).toThrow(/izin listesinde yok/);
  });

  it("the real repository, and a clone whose .git points somewhere else", () => {
    const status = ["status", "--porcelain"];
    expect(() => tools.checkTool("git", status, names.REPO, places)).toThrow(/izin/);
    rmSync(join(v2, ".git"), { recursive: true });
    writeFileSync(join(v2, ".git"), `gitdir: ${names.REPO}/.git\n`);
    expect(() => tools.checkTool("git", status, v2, places)).toThrow(/izin/);
    rmSync(join(v2, ".git"));
    symlinkSync(join(names.REPO, ".git"), join(v2, ".git"));
    expect(() => tools.checkTool("git", status, v2, places)).toThrow(/izin/);
    rmSync(join(v2, ".git"));
    mkdirSync(join(v2, ".git"));
  });
});

describe("seal drill: the tools' environment", () => {
  const values = {
    PGPASSWORD: "p",
    DATABASE_URL: DB,
    TEST_DATABASE_URL: DB.replace("seal_up", "seal_gate_test"),
    PG_BASE_URL: "postgres://spendgate@127.0.0.1:15432",
  };
  const base = { PATH: "/p", HOME: "/h", LANG: "tr_TR.UTF-8", TMPDIR: "/t/", SMTP_PASS: "x" };

  it("carries LANG and TMPDIR as experiment 2 did, and nothing else from the shell", () => {
    expect(tools.toolEnv(base, values)).toEqual({
      ...{ PATH: "/p", HOME: "/h", LANG: "tr_TR.UTF-8", TMPDIR: "/t/" },
      ...{ PGHOST: "127.0.0.1", PGPORT: "15432", PGUSER: "spendgate" },
      ...values,
    });
  });

  it.each([
    ...["PATH", "HOME", "PGHOST", "PGPORT", "PGUSER", "PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE"],
    ...["GIT_DIR", "NODE_OPTIONS", "BASH_ENV", "COMPOSE_FILE", "DOCKER_HOST", "LANG", "TMPDIR"],
  ])("%s cannot be given or overridden", (name) => {
    expect(() => tools.toolEnv(base, { ...values, [name]: "x" })).toThrow(name);
  });

  it.each(["DATABASE_URL", "TEST_DATABASE_URL"] as const)(
    "%s may carry the run's password for a gate, and only then",
    (name) => {
      // As in CI: the tests take PGPASSWORD from the URL, and some start a child without it.
      const url = values[name];
      const gate = { gate: true };
      const at = (changed: string, options?: object) => () =>
        tools.toolEnv(base, { ...values, [name]: changed }, options ?? gate);
      expect(at(url.replace("@", ":p@"))).not.toThrow();
      expect(at(url.replace("@", ":p@"), {})).toThrow(name);
      for (const bad of [
        ...[url.replace("@", ":q@"), url.replace("@", ":@"), url.replace("@", ":p:p@")],
        ...[url.replace("@", ":p@").replace("15432", "5433"), url.replace("@", ":p@evil.example/")],
      ]) {
        expect(at(bad), bad).toThrow(name);
      }
      const server = { ...values, PG_BASE_URL: values.PG_BASE_URL.replace("@", ":p@") };
      expect(() => tools.toolEnv(base, server, gate)).toThrow("PG_BASE_URL");
    },
  );

  it("a gate is npm run check, test:e2e or smoke, nothing else", () => {
    const gates = ["check", "test:e2e", "smoke"];
    for (const script of gates) expect(tools.isGate("npm", ["run", script])).toBe(true);
    for (const script of ["db:migrate", "backup", "constructor", undefined]) {
      expect(tools.isGate("npm", ["run", script])).toBe(false);
    }
    expect(tools.isGate("npm", ["ci"])).toBe(false);
    expect(tools.isGate("bash", ["run", "check"])).toBe(false);
  });

  it("the off-site restore may only read the drill's MinIO", () => {
    const at = (url: string) => () => tools.toolEnv(base, { ...values, RESTORE_S3_ENDPOINT: url });
    expect(at("http://127.0.0.1:19000")).not.toThrow();
    expect(at("https://s3.example.com")).toThrow(/RESTORE_S3_ENDPOINT/);
  });

  it.each([
    ["FILE_STORAGE_DIR", "var/compose/storage", ["/app/var/storage", "../var/compose/storage"]],
    [
      "RESTORE_OFFSITE_BACKUPS",
      `${places.temp}/tmp.Ab12Cd34`,
      ["/tmp/x", `${places.temp}/../x`, `${places.temp}/tmp.a/../..`],
    ],
  ])("%s names the drill's own folder only", (name, good, bad) => {
    const at = (value: string) => () => tools.toolEnv(base, { ...values, [name]: value });
    expect(at(good)).not.toThrow();
    for (const value of bad) expect(at(value), value).toThrow(name);
  });
});

describe("seal drill: guard.tool starts nothing that is refused", () => {
  const bin = join(home, "bin");
  const log = join(home, "calls");
  let guard: ReturnType<typeof createGuard>;
  beforeAll(() => {
    mkdirSync(bin);
    writeFileSync(log, "");
    for (const name of ["docker", "git", "psql", "npm"]) {
      writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> '${log}'\n`);
      chmodSync(join(bin, name), 0o755);
    }
    guard = createGuard({ env: { PATH: bin, HOME: home }, runId: "kosu" });
  });
  const values = {
    PGPASSWORD: "p",
    DATABASE_URL: DB,
    TEST_DATABASE_URL: DB.replace("seal_up", "seal_gate_test"),
    PG_BASE_URL: "postgres://spendgate@127.0.0.1:15432",
  };

  it("the critic's two commands", async () => {
    const tag = guard.tool("git", ["-C", names.REPO, "tag", "x"], { values, cwd: install });
    await expect(tag).rejects.toThrow(/izin/);
    const psql = guard.tool("psql", ["-p", "5433", "-c", "x"], { values, cwd: install });
    await expect(psql).rejects.toThrow(/izin/);
    expect(readFileSync(log, "utf8")).toBe("");
    await guard.tool("git", ["rev-parse", "HEAD"], { values, cwd: v3 });
    expect(readFileSync(log, "utf8")).toBe("git rev-parse HEAD\n");
  });

  it("a clone with a .env, and a kurulum/.env of another run", async () => {
    writeFileSync(join(v3, ".env.local"), "");
    await expect(guard.tool("npm", ["ci"], { values, cwd: v3 })).rejects.toThrow(/\.env\.local/);
    rmSync(join(v3, ".env.local"));
    writeFileSync(places.envFile, "POSTGRES_PASSWORD=x\n");
    const ci = guard.tool("npm", ["ci"], { values, cwd: install });
    await expect(ci).rejects.toThrow(/yer tutucu/);
    writeFileSync(places.envFile, "# SPENDGATE-SEAL-YER-TUTUCU kosu\n");
    await guard.tool("npm", ["ci"], { values, cwd: install });
  });
});
