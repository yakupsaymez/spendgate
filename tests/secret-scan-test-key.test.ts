import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// ADR-0016 §9 (decision 1c): the test PKI's two leaf keys live in the repository as fixtures.
// secret-scan recognises them there and fails when one turns up anywhere else: another file, a
// backup, a container's file system or a volume. The report names places only.

const SCAN = resolve("scripts/secret-scan.mjs");
const SIGNING = "tests/fixtures/einvoice/signing";
const KEYS = ["test-leaf-rsa.key", "test-leaf-ec.key"];
/** The first base64 line of each key: what the output must never quote. */
const BODIES = KEYS.map((k) => readFileSync(join(SIGNING, k), "utf8").split("\n")[1] ?? "");

const scratch: string[] = [];
afterAll(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tree(withFixtures = true) {
  const root = mkdtempSync(join(tmpdir(), "spendgate-scan-testkey-"));
  scratch.push(root);
  // Node reads a trailing --env-file itself and exits 9 when the file is missing.
  writeFileSync(join(root, ".env"), "");
  if (withFixtures) {
    mkdirSync(join(root, SIGNING), { recursive: true });
    for (const k of KEYS) cpSync(join(SIGNING, k), join(root, SIGNING, k));
  }
  return root;
}

/** A fake `docker` whose one container and one volume hold `payload`. */
function fakeDocker(root: string, payload: string) {
  const bin = join(root, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(root, "payload"), payload);
  const cat = `cat '${join(root, "payload")}'`;
  writeFileSync(
    join(bin, "docker"),
    [
      "#!/bin/sh",
      'case "$1" in',
      "  ps) echo c1 ;;",
      `  inspect) printf '[{"Name":"/probe-c1","Config":{"Env":["PATH=/bin"]}}]' ;;`,
      `  export) ${cat} ;;`,
      "  volume) echo probe_vol ;;",
      `  run) ${cat} ;;`,
      "esac",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, "docker"), 0o755);
  return bin;
}

function scan(root: string, extra: string[] = [], bin = "") {
  const res = spawnSync(
    process.execPath,
    [SCAN, "--root", root, "--env-file", join(root, ".env"), ...extra],
    {
      encoding: "utf8",
      env: { PATH: `${bin ? `${bin}:` : ""}${process.env.PATH}` },
      timeout: 60_000,
    },
  );
  const output = `${res.stdout}${res.stderr}`;
  for (const body of BODIES) expect(output).not.toContain(body);
  return { res, output };
}

describe("secret-scan and the test signing keys (ADR-0016 §9)", () => {
  it("recognises the two keys at their fixture path and passes", () => {
    const { res, output } = scan(tree(), ["--no-docker"]);
    expect(res.status, output).toBe(0);
    for (const k of KEYS) expect(output).toContain(`test fixture ${SIGNING}/${k}`);
  });

  it("fails on a copy anywhere else in the tree, naming only the file", () => {
    const root = tree();
    mkdirSync(join(root, "var"), { recursive: true });
    cpSync(join(SIGNING, KEYS[1] ?? ""), join(root, "var/leaked.pem"));
    const { res, output } = scan(root, ["--no-docker"]);
    expect(res.status).toBe(1);
    expect(output).toContain("test signing key in file var/leaked.pem");
  });

  it("fails on a key in a backup", () => {
    const root = tree();
    mkdirSync(join(root, "backups/20261220T000000Z"), { recursive: true });
    cpSync(join(SIGNING, KEYS[0] ?? ""), join(root, "backups/20261220T000000Z/storage.bin"));
    const { res, output } = scan(root, ["--no-docker"]);
    expect(res.status).toBe(1);
    expect(output).toContain("test signing key in backup 20261220T000000Z");
  });

  it("fails on a key in a container's file system or a volume (an image or a mount)", () => {
    const root = tree(false);
    const bin = fakeDocker(root, `tar-bytes ${readFileSync(join(SIGNING, KEYS[0] ?? ""), "utf8")}`);
    const { res, output } = scan(root, [], bin);
    expect(res.status).toBe(1);
    expect(output).toContain("test signing key in container probe-c1 file system");
    expect(output).toContain("test signing key in volume probe_vol");
  });

  it("passes when containers and volumes hold no key", () => {
    const root = tree(false);
    const { res, output } = scan(root, [], fakeDocker(root, "tar-bytes nothing"));
    expect(res.status, output).toBe(0);
  });
});
