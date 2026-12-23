import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { createGuard } from "../scripts/seal/guard.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as names from "../scripts/seal/names.mjs";
import { called, cleanScratch, HOSTILE, world } from "./seal-fake-docker.ts";

// Slice 24 C2: the drill's life cycle against a pretend docker. Every process here gets a PATH that
// holds only the fake (tests/seal-fake-docker.ts), so the real docker cannot be reached.

afterAll(cleanScratch); // each test has its own world, so they run side by side

const NET = "network create spendgate-seal-host";
const CREATE = `await guard.docker(${JSON.stringify(NET.split(" "))});`;
const WRITES = /^(network create|network connect|run|load|build|\w+ rm|compose)/;
const INSPECTS = 10; // six containers, four images
const isProductionRead = (line: string) =>
  [...names.PRODUCTION_CONTAINERS, ...names.PRODUCTION_IMAGES].some((n: string) =>
    line.endsWith(` ${n}`),
  );

describe.concurrent("the tests cannot reach the real docker (approval item 1)", () => {
  it("the drill finds docker on PATH only, and stops when it is not there", async () => {
    const w = world();
    const empty = join(w.home, "empty");
    mkdirSync(empty);
    const { code, output } = await w.script(["--stage", "down"], empty).done;
    expect(code).not.toBe(0);
    expect(output).toContain("docker PATH'te bulunamadı");
    expect(w.calls()).toEqual([]);
  });

  it("PATH is only the fake's folder, and the process that ran is the fake", async () => {
    const w = world();
    expect(readdirSync(w.bin)).toEqual(["docker"]);
    await w.start(CREATE).done;
    expect(w.calls().length).toBeGreaterThan(INSPECTS);
    for (const call of w.calls()) {
      expect(call.env.PATH).toBe(w.bin);
      expect(call.self).toBe(join(w.bin, "docker"));
    }
  });

  it("only guard.mjs starts processes, with spawn, no shell and no docker path", () => {
    const files = readdirSync("scripts/seal").map((f) => join("scripts/seal", f));
    for (const file of [...files, "scripts/seal-drill.mjs"]) {
      const text = readFileSync(file, "utf8").replace(/^#!.*/, "");
      const imports = [...text.matchAll(/.*child_process.*/g)].map(([line]) => line);
      const own = file.endsWith("/guard.mjs");
      expect(imports, file).toEqual(own ? ['import { spawn } from "node:child_process";'] : []);
      expect(text, file).not.toMatch(/bin\/docker|docker\.sock|\bshell\s*:/);
      // No folder of this machine is named, so there is no fallback next to PATH.
      const system = text.match(/\/(usr|opt|Applications|bin|sbin)\/[\w./-]*/g) ?? [];
      const inImage = "/usr/local/bin/node"; // the ldd line that runs inside the probe image
      const named: Record<string, string[]> = {
        "guard.mjs": ["/bin/zsh", "/bin/bash", "/usr/bin/tar"],
        "shell.mjs": ["/usr/bin", "/bin/sh"], // plain tools by name; docker is not one of them
      };
      expect(system.filter((p) => p !== inImage)).toEqual(named[basename(file)] ?? []);
    }
  });
});

describe.concurrent("environment of docker (approval item 2)", () => {
  it("nothing from the shell reaches it except PATH and HOME", async () => {
    const w = world();
    await w.start(CREATE).done;
    for (const { env } of w.calls()) {
      for (const [key, value] of Object.entries(HOSTILE)) {
        expect(env[key], key).not.toBe(value);
      }
      const extra = Object.keys(env).filter((k) => /^(COMPOSE|DOCKER)_/.test(k));
      expect(extra).toEqual([]);
      expect(env.HOME).toBe(w.home);
    }
  });

  it("only the two password names may be added, never empty", async () => {
    const w = world();
    const call = (secrets: string) =>
      `await guard.docker(${JSON.stringify(NET.split(" "))}, { secrets: ${secrets} })
        .catch((e) => console.log("RED " + e.message));`;
    const { output } = await w.start(
      call('{ DOCKER_HOST: "x" }') + call('{ PGPASSWORD: "" }') + call('{ PGPASSWORD: "p" }'),
    ).done;
    expect(output).toContain("RED ortam adı izinli değil: DOCKER_HOST");
    expect(output).toContain("RED PGPASSWORD boş");
    const created = w.calls().filter((c) => c.args.join(" ") === NET);
    expect(created.map((c) => c.env.PGPASSWORD)).toEqual(["p"]);
  });
});

describe.concurrent("production comparison (approval item 6)", () => {
  it("is read before the first writing command and again after cleanup", async () => {
    const w = world();
    const { code, output } = await w.start(CREATE).done;
    expect(code, output).toBe(0);
    const lines = w.lines();
    const firstWrite = lines.findIndex((l) => WRITES.test(l));
    expect(lines.slice(0, firstWrite).filter(isProductionRead)).toHaveLength(INSPECTS);
    const lastWrite = lines.findLastIndex((l) => WRITES.test(l));
    expect(lines.slice(lastWrite).filter(isProductionRead)).toHaveLength(INSPECTS);
    expect(output).toContain("üretim: AYNI");
    // The proxy is not running: absent before, absent after.
    expect(output).toMatch(/spendgate-proxy-1.*yok/);
  });

  it("stops when docker shows no production container at all (a wrong context)", async () => {
    const w = world([
      { match: "{{.RestartCount}}", code: 1, stderr: "Error: No such container: x" },
    ]);
    const { code, output } = await w.start(CREATE).done;
    expect(code).toBe(1);
    expect(output).toContain("üretim okunamadı: altı konteynerin hiçbiri görünmüyor");
    expect(w.lines().filter((l) => WRITES.test(l))).toEqual([]);
  });

  it("a refused command never starts", async () => {
    const w = world();
    const { code, output } = await w.start('await guard.docker(["system", "prune", "-f"]);').done;
    expect(code).toBe(1);
    expect(output).toContain("izin listesinde yok");
    expect(w.lines().some((l) => l.includes("prune"))).toBe(false);
  });

  it("a writing command before the first reading is refused", async () => {
    const w = world();
    const guard = createGuard({ env: { PATH: w.bin, HOME: w.home }, runId: "x" });
    await expect(guard.docker(NET.split(" "))).rejects.toThrow(/üretim durumu okunmadan/);
    expect(w.calls()).toEqual([]);
  });

  it("an archive that carries production's tag never reaches docker load", async () => {
    const w = world();
    const files = join(w.home, "imaj");
    mkdirSync(files);
    const manifest = [{ RepoTags: ["spendgate:2.0.0"] }];
    writeFileSync(join(files, "manifest.json"), JSON.stringify(manifest));
    writeFileSync(join(files, "index.json"), JSON.stringify({ manifests: [{}] }));
    const tar = join(w.home, "v2.tar");
    execFileSync("/usr/bin/tar", ["-cf", tar, "-C", files, "manifest.json", "index.json"]);
    const { code, output } = await w.start(`
      const { copyFileSync } = await import("node:fs");
      copyFileSync(${JSON.stringify(tar)}, places.root + "/v2.tar");
      await guard.docker(["load", "--input", places.root + "/v2.tar"]);`).done;
    expect(code).toBe(1);
    expect(output).toContain("yalnız spendgate-seal:v2.0.0 adını taşımalı");
    expect(w.lines().some((l) => l.startsWith("load"))).toBe(false);
  });

  it("when production cannot be read, nothing is written and nothing is cleaned", async () => {
    const w = world([
      { match: "spendgate-api-1", code: 1, stderr: "Cannot connect to the Docker daemon" },
    ]);
    const { code, output } = await w.start(CREATE).done;
    expect(code).toBe(1);
    expect(output).toContain("üretim okunamadı");
    expect(w.lines().filter((l) => WRITES.test(l))).toEqual([]);
    expect(existsSync(w.root)).toBe(false);
  });

  it.each([
    ["a restarted container", "spendgate-api-1", "id-api 2026-12-22T19:00:00Z 1"],
    ["a moved image tag", "spendgate:2.0.0", "sha256:other"],
    ["a container that appeared", "spendgate-proxy-1", "id-proxy 2026-12-22T19:00:00Z 0"],
  ])("%s is a FAIL", async (_why, name, value) => {
    const w = world([{ match: NET, production: { [name]: value } }]);
    const { code, output } = await w.start(CREATE).done;
    expect(code).toBe(1);
    expect(output).toContain("üretim: FARKLI");
    expect(output).toContain(name);
  });

  it("runs after a failing stage, and when cleanup fails too", async () => {
    const w = world([
      { match: `network rm spendgate-seal-host`, code: 1, stderr: "has active endpoints" },
    ]);
    const { code, output } = await w.start(`${CREATE} throw new Error("asama dustu");`).done;
    expect(code).toBe(1);
    expect(output).toContain("asama dustu");
    expect(output).toContain("silinemedi: network spendgate-seal-host");
    expect(output).toContain("üretim: AYNI");
  });

  it("--keep skips cleanup but not the comparison", async () => {
    const w = world();
    const { code, output } = await w.start(CREATE, "keep: true,").done;
    expect(code, output).toBe(0);
    expect(w.lines().some((l) => l.includes(" rm "))).toBe(false);
    expect(output).toContain("üretim: AYNI");
  });

  it.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
  ] as const)(
    "%s in the middle of a command still cleans up and compares",
    async (signal, exit) => {
      const w = world([{ match: "container logs spendgate-seal-v2", hang: true }]);
      const logs = 'await guard.docker(["container", "logs", "spendgate-seal-v2"]);';
      const { child, done } = w.start(`${CREATE} ${logs} console.log("DEVAM ETTI");`);
      await called(w, "container logs");
      child.kill(signal);
      const { code, output } = await done;
      expect(code, output).toBe(exit);
      expect(output).not.toContain("DEVAM ETTI");
      expect(w.lines()).toContain("network rm spendgate-seal-host");
      expect(output).toContain("üretim: AYNI");
    },
  );

  it("a second signal does not cut cleanup short", async () => {
    const w = world([
      { match: "container logs spendgate-seal-v2", hang: true },
      { match: NET, production: { "spendgate-api-1": "changed 2026-12-22T19:00:00Z 1" } },
    ]);
    const { child, done } = w.start(
      `${CREATE} await guard.docker(["container", "logs", "spendgate-seal-v2"]);`,
    );
    await called(w, "container logs");
    child.kill("SIGINT");
    await called(w, "container rm");
    child.kill("SIGINT");
    const { code, output } = await done;
    expect(code).toBe(130);
    expect(w.lines()).toContain("image rm spendgate-ops:probe");
    expect(output).toContain("üretim: FARKLI");
  });
});

describe.concurrent("cleanup (approval item 7)", () => {
  it("removes exactly the fixed names; absent ones are not an error", async () => {
    const w = world();
    const { code, output } = await w.start(CREATE).done;
    expect(code, output).toBe(0);
    const removed = w.lines().filter((l) => / rm /.test(l));
    expect(removed).toEqual([
      ...names.SEAL_CONTAINERS.map((n: string) => `container rm --force --volumes ${n}`),
      ...names.SEAL_NETWORKS.map((n: string) => `network rm ${n}`),
      ...names.SEAL_VOLUMES.map((n: string) => `volume rm ${n}`),
      ...names.SEAL_IMAGES.map((n: string) => `image rm ${n}`),
    ]);
    expect(output).toContain("geride kalan: 0");
  });

  it("a container left with the drill's label is a FAIL and is only reported", async () => {
    const w = world([{ match: "container ls", stdout: "spendgate-seal-api-run-1f2e\n" }]);
    const { code, output } = await w.start(CREATE).done;
    expect(code).toBe(1);
    expect(output).toContain("spendgate-seal-api-run-1f2e");
    expect(w.lines().some((l) => / rm .*run-1f2e/.test(l))).toBe(false);
  });

  it("an object docker says it removed but still has is a FAIL", async () => {
    const w = world(
      [{ match: "volume rm spendgate-seal_pgdata", code: 0 }],
      ["spendgate-seal_pgdata"],
    );
    const { code, output } = await w.start(null).done;
    expect(code).toBe(1);
    expect(output).toContain("geride kalan: 1");
  });

  it("an unmarked root is left alone and is a FAIL", async () => {
    const w = world();
    mkdirSync(w.root);
    writeFileSync(join(w.root, "mine.txt"), "x");
    const { code, output } = await w.start(CREATE).done;
    expect(code).toBe(1);
    expect(output).toContain("işaret dosyası");
    expect(w.lines()).not.toContain(NET);
    expect(readdirSync(w.root)).toEqual(["mine.txt"]);
  });
});

describe.concurrent("compose is checked before it starts anything", () => {
  const marked = `
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(places.install, { recursive: true });
    writeFileSync(places.envFile, "# SPENDGATE-SEAL-YER-TUTUCU " + guard.runId + "\\nA=1\\n");`;
  const up = 'await guard.docker(["compose", "up", "-d"]);';
  const isUp = (l: string) => l.startsWith("compose") && l.endsWith("up -d");

  it("a rejected config stops the run", async () => {
    const config = { name: "spendgate", services: {}, networks: {}, volumes: {} };
    const w = world([{ match: "config --format json", stdout: JSON.stringify(config) }]);
    const { code, output } = await w.start(`${marked} ${up}`).done;
    expect(code).toBe(1);
    expect(output).toContain("proje adı spendgate");
    expect(w.lines().some(isUp)).toBe(false);
  });

  it("an accepted config lets it through, read with every profile", async () => {
    const config = {
      name: "spendgate-seal",
      services: { postgres: { image: "postgres:18" } },
      networks: { default: { name: "spendgate-seal_default", ipam: {} } },
    };
    const w = world([{ match: "config --format json", stdout: JSON.stringify(config) }]);
    const { code, output } = await w.start(`${marked} ${up}`).done;
    expect(code, output).toBe(0);
    const lines = w.lines();
    const read = lines.findIndex((l) => l.endsWith("--profile * config --format json"));
    expect(read).toBeGreaterThan(-1);
    expect(lines.findIndex(isUp)).toBeGreaterThan(read);
  });

  it("a .env without this run's marker stops it before docker reads anything", async () => {
    const w = world();
    const { code, output } = await w.start(`${marked.replace("guard.runId", '"baska-kosu"')} ${up}`)
      .done;
    expect(code).toBe(1);
    expect(output).toContain("yer tutucu");
    expect(w.lines().some((l) => l.startsWith("compose"))).toBe(false);
  });
});

describe.concurrent("the command line", () => {
  it.each([
    ["no stage", []],
    ["an unknown stage", ["--stage", "x"]],
    ["an unknown argument", ["--stage", "down", "--force"]],
    ["a stage without the archive", ["--stage", "v2"]],
  ])("%s exits 2 without calling docker", async (_why, args) => {
    const w = world();
    expect((await w.script(args).done).code).toBe(2);
    expect(w.calls()).toEqual([]);
  });

  it("knows every stage of the plan", async () => {
    const { output } = await world().script(["--stage", "x"]).done;
    expect(output).toContain("--stage v2|upgrade|data|gates|v2-check|runbook|all|down");
  });

  it("--stage down cleans and compares, and creates no root", async () => {
    const w = world([], ["spendgate-seal-pg"]);
    const { code, output } = await w.script(["--stage", "down"]).done;
    expect(code, output).toBe(0);
    expect(w.lines()).toContain("container rm --force --volumes spendgate-seal-pg");
    expect(output).toContain("üretim: AYNI");
    expect(existsSync(w.root)).toBe(false);
  });
});
