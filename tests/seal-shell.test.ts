import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { createGuard } from "../scripts/seal/guard.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { prepareRoot } from "../scripts/seal/root.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { openShell } from "../scripts/seal/shell.mjs";
import { cleanScratch, type World, world } from "./seal-fake-docker.ts";

// Slice 24 C4: the shell C5 will run the RUNBOOK blocks in. Its only way to docker is a shim that
// asks the guard. Everything here is pretend: docker, git, npm and psql are recorders.

afterAll(cleanScratch);

const SERVER = "postgres://spendgate@127.0.0.1:15432";
const values = {
  ...{ PGPASSWORD: "p", PG_BASE_URL: SERVER, DATABASE_URL: `${SERVER}/spendgate_seal_up` },
  TEST_DATABASE_URL: `${SERVER}/spendgate_seal_gate_test`,
};
const DB = "postgres://spendgate@127.0.0.1:15433/spendgate";
const PSQL = "-X -v ON_ERROR_STOP=1 -c 'SELECT 1'";
const KINDS = ["zsh", "bash"].filter((kind) => existsSync(`/bin/${kind}`));

let w: World;
let guard: ReturnType<typeof createGuard>;
let shell: Awaited<ReturnType<typeof openShell>>;
let log = "";
const calls = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);

/** Fakes next to docker; npm's one also calls docker, as `npm run smoke` would. */
function fakes() {
  log = join(w.home, "tools");
  for (const name of ["git", "npm", "psql"]) {
    const nested = name === "npm" ? '\ncase "$*" in *db:check) docker system prune -f ;; esac' : "";
    const line = `echo "${name} $* [$DATABASE_URL]" >> '${log}'`;
    writeFileSync(join(w.bin, name), `#!/bin/sh\n${line}${nested}\n`);
    chmodSync(join(w.bin, name), 0o755);
  }
}

async function open(kind = KINDS[0] as string, snapshot = true) {
  guard = createGuard({ env: { PATH: w.bin, HOME: w.home }, runId: "kosu" });
  if (snapshot) await guard.snapshot();
  shell = await openShell(guard, { values, kind });
}
const dockerLines = () => w.lines().filter((line) => !line.includes(" inspect --format"));

beforeEach(() => {
  w = world([{ match: "container logs", stdout: "log satiri\n" }], ["spendgate-seal:v3"]);
  fakes();
  prepareRoot(w.home);
  mkdirSync(join(w.root, "kurulum/.git"), { recursive: true });
});
afterEach(() => shell.close());

describe.each(KINDS)("the RUNBOOK shell (%s)", (kind) => {
  it("finds docker only as the shim: no other folder on PATH has one", async () => {
    await open(kind);
    const { stdout } = await shell.run('echo "$PATH"');
    const folders = stdout.trim().split(":") as string[];
    expect(folders.filter((folder) => !folder.startsWith(`${w.root}/ara/`))).toEqual([]);
    const withDocker = folders.filter((folder) => readdirSync(folder).includes("docker"));
    expect(withDocker).toHaveLength(1);
    expect(readFileSync(join(withDocker[0] as string, "docker"), "utf8")).toContain("shim.mjs");
  });

  it("an allowed command reaches docker through the guard, with output and exit code", async () => {
    await open(kind);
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
    await open(kind);
    const { code, stdout, stderr } = await shell.run(`${block} && echo DEVAM`);
    expect(code).not.toBe(0);
    expect(stdout).not.toContain("DEVAM");
    expect(stderr).toMatch(/izin listesinde yok|docker yalnız kurulum/);
    expect(dockerLines()).toEqual([]);
    expect(shell.refused).toHaveLength(1);
  });

  it("nothing that writes runs before production has been read", async () => {
    await open(kind, false);
    const create = "docker network create spendgate-seal-host";
    expect((await shell.run(create)).stderr).toContain("üretim durumu okunmadan");
    expect((await shell.run("git tag v3.0.0")).stderr).toContain("üretim durumu okunmadan");
    expect([...dockerLines(), ...calls()]).toEqual([]);
    await guard.snapshot();
    expect((await shell.run(create)).code).toBe(0);
    expect(dockerLines()).toEqual(["network create spendgate-seal-host"]);
  });
});

describe("git, npm and the PostgreSQL tools in the RUNBOOK shell", () => {
  beforeEach(() => open());

  it("are the same allow list, and the block's own DATABASE_URL counts", async () => {
    const block = `git tag v3.0.0 && psql ${DB} ${PSQL} && DATABASE_URL=${DB} npm run db:migrate`;
    expect((await shell.run(block)).code).toBe(0);
    expect(calls().map((line) => line.replace(/ -X.*'|\[.*seal_up\]/, ""))).toEqual([
      "git tag v3.0.0 ",
      expect.stringContaining(`psql ${DB}`),
      `npm run db:migrate [${DB}]`,
    ]);
  });

  it.each([
    ["git -C", "git -C /tmp tag v3.0.0"],
    ["git push", "git push origin v3.0.0"],
    ["psql on production", `psql ${DB.replace("15433", "5433")} ${PSQL}`],
    ["psql -p", `psql -p 5433 ${PSQL}`],
    [
      "an npm script on production",
      `DATABASE_URL=${DB.replace("15433", "5433")} npm run db:migrate`,
    ],
    ["an npm script that calls docker itself", "npm run smoke"],
    ["bash as a way around", "bash -c 'docker ps'"],
  ])("refuses %s", async (_why, block) => {
    expect((await shell.run(block)).code).toBe(126);
    expect(calls()).toEqual([]);
    expect(shell.refused).toHaveLength(1);
  });

  it("a docker call inside an npm script meets the guard too", async () => {
    const { code } = await shell.run(`DATABASE_URL=${DB} npm run db:check`);
    expect(code).toBe(126);
    expect(calls()).toEqual([`npm run db:check [${DB}]`]);
    expect(dockerLines()).toEqual([]);
    expect(shell.refused.join()).toContain("docker system prune");
  });

  it("a request without the drill's key is refused", async () => {
    const block = `SPENDGATE_SEAL_BRIDGE="\${SPENDGATE_SEAL_BRIDGE%%:*}:x" docker ps`;
    const { code, stderr } = await shell.run(block);
    expect(code).toBe(126);
    expect(stderr).toContain("anahtarı yanlış");
  });
});
