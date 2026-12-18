import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// #122 (C8b): every name the ops service reads from .env is in .env.example, empty and described;
// the secrets say so. Compared against docker-compose.yml's ops block, so a new name cannot slip.
const example = readFileSync(".env.example", "utf8").split("\n");
const compose = readFileSync("docker-compose.yml", "utf8");
const opsBlock = compose.slice(compose.indexOf("\n  ops:\n"), compose.indexOf("\n  seed:\n"));
const fromEnv = [...opsBlock.matchAll(/\$\{([A-Z0-9_]+):-\}/g)].map((m) => m[1] as string);
const NAMES = [...new Set([...fromEnv, "OPS_STATE_DIR"])];
const SECRETS = [
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
  "HEARTBEAT_URL",
  // Review 3 (D3): read only by the live check (scripts/livecheck-env.mjs), not by ops.
  "LIVECHECK_HEARTBEAT_URL",
];
const comments = example.filter((l) => l.startsWith("#"));

describe(".env.example covers the ops service (#122)", () => {
  it("reads the names from the ops block itself", () => {
    expect(fromEnv).toEqual(expect.arrayContaining(["BACKUP_S3_BUCKET", "CERT_CHECK_URL"]));
  });

  it.each(NAMES)("%s is listed with an empty value and described in a comment", (name) => {
    expect(example.filter((l) => l.startsWith(`${name}=`))).toEqual([`${name}=`]);
    expect(
      comments.some((c) => new RegExp(`\\b${name}\\b`).test(c)),
      name,
    ).toBe(true);
  });

  // Review Ö1: ops never reads the object name from .env, so .env.example offers no line for it.
  it("offers no BACKUP_S3_OBJECT_KEY line: production's object name is fixed", () => {
    expect(example.filter((l) => /^#?\s*BACKUP_S3_OBJECT_KEY=/.test(l))).toEqual([]);
  });

  it.each(SECRETS)("%s is marked a secret that is never logged", (name) => {
    const line = comments.find((c) => new RegExp(`\\b${name}\\b`).test(c)) ?? "";
    // From the comment that names it down to its own `NAME=` line, nothing past it.
    const block = example.slice(example.indexOf(line), example.indexOf(`${name}=`)).join(" ");
    expect(block, name).toMatch(/secret/i);
    expect(block, name).toMatch(/never logged/i);
  });
});
