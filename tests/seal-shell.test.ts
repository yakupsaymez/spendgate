import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { openShell } from "../scripts/seal/shell.mjs";
import { cleanScratch } from "./seal-fake-docker.ts";
import { KINDS, shellWorld } from "./seal-shell-world.ts";

// Slice 24 C4, C5a: the shell that runs the RUNBOOK blocks. Its only way to docker, a database, the
// network or a file is a shim that asks the guard.

afterAll(cleanScratch);

const DB = "postgres://spendgate@127.0.0.1:15433/spendgate";
const PRODUCTION = DB.replace("15433", "5433");
const PSQL = "-X -v ON_ERROR_STOP=1 -c 'SELECT 1'";

let w: ReturnType<typeof shellWorld>;
let shell: Awaited<ReturnType<typeof w.open>>;
beforeEach(() => {
  w = shellWorld();
});
afterEach(() => w.close());

describe.each(KINDS)("the RUNBOOK shell (%s)", (kind) => {
  it("finds docker only as the shim: no other folder on PATH has one", async () => {
    shell = await w.open(kind);
    const { stdout } = await shell.run('echo "$PATH"');
    const folders = stdout.trim().split(":") as string[];
    expect(folders.filter((folder) => !folder.startsWith(`${w.root}/ara/`))).toEqual([]);
    const withDocker = folders.filter((folder) => readdirSync(folder).includes("docker"));
    expect(withDocker).toHaveLength(1);
    expect(readFileSync(join(withDocker[0] as string, "docker"), "utf8")).toContain("shim.mjs");
  });

  it("an allowed command reaches docker through the guard, with output and exit code", async () => {
    shell = await w.open(kind);
    const logs = await shell.run("docker container logs spendgate-seal-v2 | grep satiri");
    expect(logs).toMatchObject({ code: 0, stdout: "log satiri\n" });
    const inspect = "xargs docker image inspect --format '{{.Id}} {{.RepoTags}}'";
    expect((await shell.run(`echo spendgate-seal:v3 | ${inspect}`)).code).toBe(0);
    const missing = "docker image inspect --format '{{.Id}}' spendgate-seal:cb167d7";
    expect((await shell.run(`${missing} && echo DEVAM`)).stdout).not.toContain("DEVAM");
    expect(shell.refused).toEqual([]);
  });

  it.each([
    "docker ps",
    "docker system prune -f",
    "docker container rm --force --volumes spendgate-api-1",
    "docker compose -p spendgate stop api",
    "docker -H tcp://127.0.0.1:1 container logs spendgate-seal-v2",
    "echo spendgate-api-1 | xargs docker rm -f",
    "(cd / && docker network create spendgate-seal-host)",
  ])("refuses: %s", async (block) => {
    shell = await w.open(kind);
    const { code, stdout, stderr } = await w.refusal(`${block} && echo DEVAM`);
    expect(code).not.toBe(0);
    expect(stdout).not.toContain("DEVAM");
    expect(stderr).toMatch(/izin listesinde yok|docker yalnız kurulum/);
    expect(w.dockerLines()).toEqual([]);
    expect(shell.refused).toHaveLength(1);
  });

  it("nothing that writes runs before production has been read", async () => {
    shell = await w.open(kind, false);
    const create = "docker network create spendgate-seal-host";
    expect((await w.refusal(create)).stderr).toContain("üretim durumu okunmadan");
    expect((await w.refusal("git checkout main")).stderr).toContain("üretim durumu okunmadan");
    expect([...w.dockerLines(), ...w.calls()]).toEqual([]);
    await w.guard.snapshot();
    expect((await shell.run(create)).code).toBe(0);
    expect(w.dockerLines()).toEqual(["network create spendgate-seal-host"]);
  });

  it("is one process per section: exports reach the next block, every code is kept", async () => {
    shell = await w.open(kind);
    await shell.run(`export DB="${DB}" ESKI=abc && YEREL=1`);
    expect((await shell.run('echo "$ESKI $YEREL"; (exit 7)')).stdout).toBe("abc 1\n");
    await shell.run(`psql "$DB" ${PSQL}`);
    expect(shell.codes).toEqual([0, 7, 0]);
    expect(w.calls()[0]).toContain(`psql ${DB}`);
  });

  it("gives each read its own value, never in an argument, the output or a file", async () => {
    shell = await w.open(kind);
    const first = { PGPASSWORD: "ilk gizli $x 'tek'" };
    expect((await shell.run("export PGPASSWORD &&\nread -rs PGPASSWORD", first)).code).toBe(0);
    // A block that stops before its read must not leave its value for the next one.
    expect((await shell.run("false && read -rs K", { K: "okunmadi" })).code).toBe(1);
    const typed = { UC: "http://minio", K: "ikinci-gizli" };
    const both = await shell.run('read -r UC && read -rs K && echo "$UC $K"', typed);
    expect(both.stdout).toBe("http://minio ***\n");
    await shell.run(`psql ${DB} ${PSQL}`);
    expect(w.calls()[0]).toContain(`[${first.PGPASSWORD}]`);
    const leak = await w.refusal('git tag "$K"');
    expect(leak.stderr).toContain("gizli değer komut satırında");
    expect(leak.stderr + shell.refused.join()).not.toContain("ikinci-gizli");
    await expect(shell.run("read -rs YOK")).rejects.toThrow("read YOK: değer yok");
    // A second line would be the next read's value.
    const lines = shell.run("read -rs K", { K: "bir\niki" });
    await expect(lines).rejects.toThrow("read K: değer yok");
    const left = ["gecici", "ev"].flatMap((folder) => readdirSync(join(w.root, folder)));
    expect(left).toEqual([]);
  });

  it("HOME, TMPDIR and mktemp -d are inside the drill root", async () => {
    shell = await w.open(kind);
    const { stdout } = await shell.run('D="$(mktemp -d)" && echo "$HOME $TMPDIR $D"');
    const [home, temp, made] = stdout.trim().split(" ") as [string, string, string];
    expect([home, temp]).toEqual([join(w.root, "ev"), join(w.root, "gecici")]);
    expect(made.startsWith(`${temp}/tmp.`) && statSync(made).isDirectory()).toBe(true);
  });

  it("a block cannot write its own exit code", async () => {
    shell = await w.open(kind);
    expect((await shell.run("echo 0 >&4")).code).toBe(1);
    expect(shell.codes).toEqual([1]);
  });

  it("does not open when a startup file puts another folder first on PATH", async () => {
    const start = (name: string, args: string[], given: { PATH: string }) =>
      w.guard.shell(name, args, { ...given, PATH: `${w.bin}:${given.PATH}` });
    const opened = openShell({ ...w.guard, shell: start }, { kind });
    await expect(opened).rejects.toThrow("ara betikten bulmuyor");
  });

  it("a shell that ends inside a block is an error, not an endless wait", async () => {
    shell = await w.open(kind);
    await expect(shell.run("exit 3")).rejects.toThrow("kabuk blok bitmeden kapandı");
  });
});

describe("docker compose in the RUNBOOK shell", () => {
  const compose = (config: object) =>
    shellWorld([{ match: "config --format json", stdout: JSON.stringify(config) }]);
  const own = { name: "spendgate-seal", services: { postgres: { image: "postgres:18" } } };
  const dotenv = (run: string) =>
    writeFileSync(w.install(".env"), `# SPENDGATE-SEAL-YER-TUTUCU ${run}\n`);
  const stopped = () => w.dockerLines().filter((line) => line.endsWith(" stop api"));

  it("runs only with this run's .env and a configuration that stays inside the drill", async () => {
    w = compose(own);
    shell = await w.open();
    dotenv("baska-kosu");
    expect((await w.refusal("docker compose stop api")).stderr).toContain("yer tutucu dosyası");
    expect(w.dockerLines()).toEqual([]);
    dotenv("kosu");
    expect((await shell.run("docker compose stop api")).code).toBe(0);
    expect(stopped()).toHaveLength(1);
  });

  it("does not run when the configuration leads outside", async () => {
    w = compose({ ...own, name: "spendgate" });
    shell = await w.open();
    dotenv("kosu");
    expect((await w.refusal("docker compose stop api")).stderr).toContain("proje adı spendgate");
    expect(stopped()).toEqual([]);
  });
});

describe("git, npm and the PostgreSQL tools in the RUNBOOK shell", () => {
  beforeEach(async () => {
    shell = await w.open();
  });

  it("are the same allow list, and the block's own DATABASE_URL counts", async () => {
    const block = `git status --short && psql ${DB} ${PSQL} && DATABASE_URL=${DB} npm run db:migrate`;
    expect((await shell.run(block)).code).toBe(0);
    expect(w.calls()).toEqual([
      expect.stringContaining("git status --short"),
      expect.stringContaining(`psql ${DB}`),
      expect.stringContaining(`npm run db:migrate [${DB}]`),
    ]);
  });

  it("a block that names no database or password gets ones that do not exist", async () => {
    await shell.run("npm run db:migrate");
    expect(w.calls()[0]).toMatch(/\/spendgate_hedefsiz\] \[hedefsiz\]$/);
  });

  it.each([
    ["git -C", "git -C /tmp tag v3.0.0"],
    ["git push", "git push origin v3.0.0"],
    ["psql on production", `psql ${PRODUCTION} ${PSQL}`],
    ["psql -p", `psql -p 5433 ${PSQL}`],
    ["an npm script on production", `DATABASE_URL=${PRODUCTION} npm run db:migrate`],
    ["an npm script that calls docker itself", "npm run smoke"],
    ["bash as a way around", "bash -c 'docker ps'"],
  ])("refuses %s", async (_why, block) => {
    expect((await w.refusal(block)).code).toBe(126);
    expect(w.calls()).toEqual([]);
    expect(shell.refused).toHaveLength(1);
  });

  it("a refused command fails the block even when its exit code is swallowed or expected", async () => {
    expect((await w.refusal("docker ps || true")).code).toBe(0);
    expect((await w.refusal("! docker ps")).code).toBe(0);
    expect((await w.refusal("docker ps | cat")).code).toBe(0);
  });

  it("a docker call inside an npm script meets the guard too", async () => {
    expect((await w.refusal(`DATABASE_URL=${DB} npm run db:check`)).code).toBe(126);
    expect(w.calls()).toEqual([expect.stringContaining(`npm run db:check [${DB}]`)]);
    expect(w.dockerLines()).toEqual([]);
    expect(shell.refused.join()).toContain("docker system prune");
  });

  it("a request without the drill's key is refused", async () => {
    const block = `SPENDGATE_SEAL_BRIDGE="\${SPENDGATE_SEAL_BRIDGE%%:*}:x" docker ps`;
    const { code, stderr } = await w.refusal(block);
    expect(code).toBe(126);
    expect(stderr).toContain("anahtarı yanlış");
  });

  it("a shim that cannot reach the drill starts nothing and fails", async () => {
    const lost = await shell.run("unset SPENDGATE_SEAL_BRIDGE; docker ps");
    expect(lost).toMatchObject({ code: 126, stdout: "" });
    expect(lost.stderr).toContain("tatbikata ulaşamadı");
    expect(w.dockerLines()).toEqual([]);
  });
});
