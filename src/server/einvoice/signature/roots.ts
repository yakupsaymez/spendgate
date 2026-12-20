// ADR-0016 §9, §10: the pinned KamuSM list and the single repository test root. Both are checked
// byte for byte against digests in the repository at start; a mismatch refuses the start.
// scripts/check-trust-roots.mjs applies the same rules to the folder in `check` (AC23.8).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createTrustStore, type TrustStore } from "./chain";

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

/** Relative to the working directory: the repository root in dev, `/app` in the image. */
const SIGNATURE_DIR = "src/server/einvoice/signature";

/**
 * ADR-0016 §9, §10: the pinned KamuSM list as PRODUCTION, plus the repository test root as TEST
 * only when a file is named (SIGNATURE_TEST_ROOT_FILE). Any mismatch throws: the start is refused.
 */
export function buildTrustStore(opts: { testRootFile?: string } = {}): TrustStore {
  const dir = join(process.cwd(), SIGNATURE_DIR);
  const entries = loadPinnedRoots(join(dir, "roots")).map((der) => ({
    der,
    trust: "PRODUCTION" as const,
  }));
  if (opts.testRootFile === undefined) return createTrustStore(entries);
  const test = loadTestRoot(opts.testRootFile, join(dir, "test-root.sha256"));
  return createTrustStore([...entries, { der: test, trust: "TEST" }]);
}

/** The test root file must be exactly the pinned one: the name cannot point at another root. */
export function loadTestRoot(file: string, pinFile: string): Buffer {
  const pinned = readFileSync(pinFile, "utf8").trim();
  const bytes = readFileSync(file);
  if (sha256(bytes) !== pinned) throw new Error("test root: digest does not match the pinned one");
  return bytes;
}
