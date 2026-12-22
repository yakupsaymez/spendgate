import { tmpdir } from "node:os";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { placesOf } from "../scripts/seal/names.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as rules from "../scripts/seal/rules.mjs";
import { called, cleanScratch, world } from "./seal-fake-docker.ts";

// Slice 24 C2b: `npm run smoke` removes its stack in a `finally` (scripts/smoke.mjs). A gates stage
// that is cut may never reach it, so the drill looks for that stack before and after. It only
// looks: what is left is reported by name and never deleted.

afterAll(cleanScratch);

const WATCH = `await guard.watchSmoke(); console.log("KAPI KOSTU");`;
const BUILD = 'await guard.docker(["network", "create", "spendgate-seal-host"]);';
const LOGS = 'await guard.docker(["container", "logs", "spendgate-seal-v2"]);';
const smokeLists = (lines: string[]) =>
  lines
    .filter((l) => / ls .*label=com\.docker\.compose\.project=spendgate-smoke /.test(l))
    .map((l) => l.split(" ")[0]);
const smokeRemoved = (lines: string[]) => lines.some((l) => / rm .*spendgate-smoke/.test(l));

it("the smoke stack may be listed, and only listed", () => {
  const places = placesOf(tmpdir());
  const check = (line: string) => rules.checkDocker(line.split(" "), places);
  const label = "label=com.docker.compose.project=spendgate-smoke";
  expect(check(`container ls --all --filter ${label} --format {{.Names}}`).write).toBe(false);
  for (const kind of ["network", "volume"]) {
    expect(check(`${kind} ls --filter ${label} --format {{.Name}}`).write).toBe(false);
    expect(() => check(`${kind} rm spendgate-smoke_default`)).toThrow(rules.Refused);
  }
  const production = label.replace("spendgate-smoke", "spendgate");
  expect(() => check(`volume ls --filter ${production} --format {{.Name}}`)).toThrow(rules.Refused);
});

describe.concurrent("the smoke stack around the gates stage", () => {
  it("is looked for before and after: containers, networks and volumes", async () => {
    const w = world();
    const { code, output } = await w.start(WATCH).done;
    expect(code, output).toBe(0);
    const kinds = ["container", "network", "volume"];
    expect(smokeLists(w.lines())).toEqual([...kinds, ...kinds]);
    expect(output).toContain("smoke'tan kalan: 0");
  });

  it("is not looked for by a stage that does not run smoke", async () => {
    const w = world();
    await w.start(BUILD).done;
    expect(smokeLists(w.lines())).toEqual([]);
  });

  it("one that is already there stops the stage before anything runs", async () => {
    const match = "volume ls --filter label=com.docker.compose.project=spendgate-smoke";
    const w = world([{ match, stdout: "spendgate-smoke_pgdata\n" }]);
    const { code, output } = await w.start(WATCH).done;
    expect(code).toBe(1);
    expect(output).toContain("volume spendgate-smoke_pgdata");
    expect(output).not.toContain("KAPI KOSTU");
    expect(smokeRemoved(w.lines())).toBe(false);
  });

  it("what a failed gate leaves is a FAIL, named and not deleted", async () => {
    const w = world([
      { match: "network create", smoke: "spendgate-smoke-api-1", code: 1, stderr: "kapi dustu" },
    ]);
    const { code, output } = await w.start(`${WATCH} ${BUILD}`).done;
    expect(code).toBe(1);
    expect(output).toContain("kapi dustu");
    expect(output).toContain("FAIL smoke'tan kaldı: container spendgate-smoke-api-1");
    expect(smokeRemoved(w.lines())).toBe(false);
  });

  it.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const)("so is what a gate cut by %s leaves, with --keep too", async (signal, exit) => {
    const w = world([{ match: "container logs", smoke: "spendgate-smoke-postgres-1", hang: true }]);
    const { child, done } = w.start(`${WATCH} ${LOGS}`, "keep: true,");
    await called(w, "container logs");
    child.kill(signal);
    const { code, output } = await done;
    expect(code, output).toBe(exit);
    expect(output).toContain("FAIL smoke'tan kaldı: container spendgate-smoke-postgres-1");
    expect(smokeRemoved(w.lines())).toBe(false);
  });
});
