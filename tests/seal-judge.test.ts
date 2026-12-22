import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import * as archive from "../scripts/seal/archive.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as judge from "../scripts/seal/judge.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { assertPortsFree } from "../scripts/seal/ports.mjs";
import { cleanScratch, world } from "./seal-fake-docker.ts";

// Slice 24 C3: a right exit code with a wrong ending is a FAIL, and an image whose digest differs
// never reaches docker (AC24.4).

const scratch = mkdtempSync(join(tmpdir(), "spendgate-seal-judge-"));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
  cleanScratch();
});
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

describe("AC24.4: the old image on the new schema", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => `created_at=${i} hash=abc`).join(", ");
  const logs = (n: number) =>
    `SpendGate refuses to start\n  unknown in database: this build is older: ${rows(n)}\n`;

  it("exit 1 with the 14 unknown migrations passes", () => {
    expect(judge.refusalProblems({ state: "exited 1", logs: logs(14) })).toEqual([]);
  });

  it.each([
    ["exit 1 without the line", "exited 1", "ECONNREFUSED pg:5432", /unknown in database/],
    ["13 rows", "exited 1", logs(13), /bilinmeyen migration: 13/],
    ["15 rows", "exited 1", logs(15), /bilinmeyen migration: 15/],
    ["a container that keeps running", "running 0", logs(14), /running 0/],
    ["another exit code", "exited 137", logs(14), /exited 137/],
    ["another drift too", "exited 1", `${logs(14)}  pending (apply): 0018`, /başka bir fark/],
  ])("%s is a FAIL", (_why, state, text, problem) => {
    expect(judge.refusalProblems({ state, logs: text }).join("\n")).toMatch(problem);
  });
});

describe("AC24.1, AC24.5: what the tools printed", () => {
  const report = [
    "restore verify: OK",
    "  blobs verified: 6",
    "migrations: journal=18 applied=18 gate=OK",
    "healthz: 200 (built server)",
    "",
  ];

  it("v2's restore report must have all four lines", () => {
    expect(judge.restoreProblems(report.join("\n"))).toEqual([]);
    for (const i of [0, 1, 2, 3]) {
      expect(judge.restoreProblems(report.toSpliced(i, 1).join("\n"))).toHaveLength(1);
    }
    const sixty = report.with(1, "  blobs verified: 60").join("\n");
    expect(judge.restoreProblems(sixty)).toHaveLength(1);
  });

  const check = (tests: string) =>
    ` Test Files  57 passed | 1 skipped (58)\n      Tests  ${tests} (465)\n` +
    " Test Files  2 passed (2)\n      Tests  34 passed (34)\n";

  it("v2's check must have experiment 2's counts", () => {
    expect(judge.v2CheckProblems(check("464 passed | 1 skipped"))).toEqual([]);
    expect(judge.v2CheckProblems(check("463 passed | 2 skipped"))).toHaveLength(1);
    expect(judge.v2CheckProblems("")).toHaveLength(3);
  });

  it("E2E must have run and must not have failed, flaky or unrun tests", () => {
    const output = "  2 skipped\n  61 passed (1.2m)\n";
    expect(judge.e2eProblems(output)).toEqual([]);
    expect(judge.gateSummary(output)).toBe("Playwright 61 passed");
    expect(judge.e2eProblems("")).toHaveLength(1);
    for (const bad of ["1 failed", "1 flaky", "1 interrupted", "3 did not run"]) {
      expect(judge.e2eProblems(`  ${bad}\n${output}`)).toEqual([bad]);
    }
  });
});

describe("the archive (G24.1)", () => {
  const folder = join(scratch, "arsiv");
  const names = ["a", "b", "c", "d", "e", "f", "g"];
  const sums = names.map((n) => `${sha(n)}  ${n}`);
  const write = (lines: string[]) =>
    writeFileSync(join(folder, archive.BACKUP, "SHA256SUMS"), `${lines.join("\n")}\n`);
  mkdirSync(join(folder, archive.BACKUP), { recursive: true });
  for (const n of names) writeFileSync(join(folder, archive.BACKUP, n), n);
  writeFileSync(join(folder, "spendgate-v2.0.0-image.tar.gz"), "imaj");

  it("needs 7 of 7 and the image digest", async () => {
    write(sums);
    await expect(archive.verifyArchive(folder, sha("imaj"))).resolves.toContain("7/7");
    await expect(archive.verifyArchive(folder)).rejects.toThrow(/imajının SHA256 özeti/);
    write(sums.slice(1));
    await expect(archive.verifyArchive(folder, sha("imaj"))).rejects.toThrow(/6 satır/);
    write(sums.with(2, `${sha("x")}  c`));
    await expect(archive.verifyArchive(folder, sha("imaj"))).rejects.toThrow(/tutmuyor: c/);
    write(sums.with(2, `${sha("x")}  ../c`));
    await expect(archive.verifyArchive(folder, sha("imaj"))).rejects.toThrow(/okunamadı/);
  });

  it("a wrong image digest stops the stage before docker loads or starts anything", async () => {
    write(sums);
    const w = world();
    const { code, output } = await w.script(["--archive", folder, "--stage", "upgrade"]).done;
    expect(code).toBe(1);
    expect(output).toContain("v2.0.0 imajının SHA256 özeti G24.1 ile eşleşmiyor");
    expect(w.lines().filter((l) => /^(load|run|network create|image save)/.test(l))).toEqual([]);
    expect(output).toContain("üretim: AYNI");
  });

  it("the renamed image carries only the drill's name", () => {
    const image = join(scratch, "imaj");
    mkdirSync(image);
    const digest = "d".repeat(64);
    writeFileSync(
      join(image, "manifest.json"),
      JSON.stringify([{ Config: `blobs/sha256/${digest}`, RepoTags: ["spendgate:2.0.0"] }]),
    );
    const annotations = { "io.containerd.image.name": "docker.io/library/spendgate:2.0.0" };
    writeFileSync(join(image, "index.json"), JSON.stringify({ manifests: [{ annotations }] }));
    archive.renameImage(image);
    const text = ["manifest.json", "index.json"].map((n) => readFileSync(join(image, n), "utf8"));
    expect(text.join()).not.toContain("spendgate:2.0.0");
    expect(text[0]).toContain('"RepoTags":["spendgate-seal:v2.0.0"]');
    expect(archive.configDigest(image)).toBe(digest);
  });
});

describe("raw tokens (life cycle)", () => {
  const leak = (where: string) => `guard.tokens.push("tok-gizli-1");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(places.evidence + "/a.log", ${JSON.stringify(where)});`;

  it("one in the evidence is a FAIL that names the file, never the token", async () => {
    const w = world();
    const { code, output } = await w.start(leak("x tok-gizli-1 y")).done;
    expect(code).toBe(1);
    expect(output).toContain("FAIL ham token kanıt dosyasında: a.log");
    expect(output).not.toContain("tok-gizli-1");
  });

  it("clean evidence passes and says how many were looked for", async () => {
    const w = world();
    const { code, output } = await w.start(leak("temiz")).done;
    expect(code, output).toBe(0);
    expect(output).toContain("ham token: 1 arandı, 0 dosyada bulundu");
  });

  it("a password or key of the run is looked for in the same way, also without a token", async () => {
    const secret = (where: string) => leak(where).replace("guard.tokens", "guard.secrets");
    const found = await world().start(secret("x tok-gizli-1 y")).done;
    expect(found.code).toBe(1);
    expect(found.output).toContain("FAIL gizli değer kanıt dosyasında: a.log");
    expect(found.output).not.toContain("tok-gizli-1");
    const clean = await world().start(secret("temiz")).done;
    expect(clean.code, clean.output).toBe(0);
    expect(clean.output).toContain("gizli değer: 1 arandı, 0 dosyada bulundu");
  });
});

it("a taken port stops the stage", async () => {
  const server = createServer();
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as { port: number };
  await expect(assertPortsFree([port])).rejects.toThrow(`port dolu: ${port}`);
  await new Promise((ok) => server.close(ok));
  await expect(assertPortsFree([port])).resolves.toBeUndefined();
});
