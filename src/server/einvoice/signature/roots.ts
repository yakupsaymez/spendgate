// ADR-0016 §9, §10: the pinned KamuSM list and the single repository test root. Both are checked
// byte for byte against digests in the repository at start; a mismatch refuses the start.
// scripts/check-trust-roots.mjs applies the same rules to the folder in `check` (AC23.8).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const LIST = "ROOTS.sha256";
const LINE = /^([0-9a-f]{64}) {2}([^/\\]+)$/;

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** Every file in `dir` is listed in ROOTS.sha256 with its digest, and every listed file exists. */
export function loadPinnedRoots(dir: string): Buffer[] {
  const listed = new Map<string, string>();
  for (const line of readFileSync(join(dir, LIST), "utf8").split("\n")) {
    if (line === "") continue;
    const m = LINE.exec(line);
    if (!m) throw new Error(`${LIST}: malformed line`);
    listed.set(m[2] as string, m[1] as string);
  }
  const present = readdirSync(dir).filter((name) => name !== LIST);
  const unlisted = present.filter((name) => !listed.has(name));
  if (unlisted.length > 0) throw new Error(`trust roots: unlisted file ${unlisted.join(", ")}`);
  return [...listed].map(([name, digest]) => {
    const bytes = readFileSync(join(dir, name)); // a listed file that is missing throws here
    if (sha256(bytes) !== digest) throw new Error(`trust roots: digest mismatch for ${name}`);
    return bytes;
  });
}

/** The test root file must be exactly the pinned one: the name cannot point at another root. */
export function loadTestRoot(file: string, pinFile: string): Buffer {
  const pinned = readFileSync(pinFile, "utf8").trim();
  const bytes = readFileSync(file);
  if (sha256(bytes) !== pinned) throw new Error("test root: digest does not match the pinned one");
  return bytes;
}
