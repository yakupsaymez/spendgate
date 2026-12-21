// ADR-0016 §9, §10: the pinned KamuSM list and the single repository test root. Both are checked
// byte for byte against digests in the repository at start; a mismatch refuses the start. A
// repository test certificate in the pinned folder refuses it too (test-certs.sha256).
// scripts/check-trust-roots.mjs applies the same rules to the folder in `check` (AC23.8).
import { createHash, X509Certificate } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createTrustStore, type TrustStore } from "./chain";

const LIST = "ROOTS.sha256";
const LINE = /^([0-9a-f]{64}) {2}([^/\\]+)$/;
const TEST_LINE = /^([0-9a-f]{64}) ([0-9a-f]{64}) {2}([^/\\]+)$/;

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** The certificate and SubjectPublicKeyInfo digests: any encoding, and a re-issue with one key. */
const digestsOf = (cert: X509Certificate) => [
  sha256(cert.raw),
  sha256(cert.publicKey.export({ type: "spki", format: "der" })),
];

/** test-certs.sha256: both digests of every repository test certificate (ADR-0016 §9). */
function readTestDigests(file: string): Set<string> {
  const digests = new Set<string>();
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (line === "") continue;
    const m = TEST_LINE.exec(line);
    if (!m) throw new Error("test-certs.sha256: malformed line");
    digests.add(m[1] as string).add(m[2] as string);
  }
  return digests;
}

/**
 * Every file in `dir` is listed in ROOTS.sha256 with its digest, every listed file exists, and none
 * is a repository test certificate (`testCerts`, scripts/check-trust-roots.mjs keeps it exact).
 */
export function loadPinnedRoots(dir: string, testCerts: string): Buffer[] {
  const tests = readTestDigests(testCerts);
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
    if (digestsOf(new X509Certificate(bytes)).some((d) => tests.has(d))) {
      throw new Error(`trust roots: ${name} is a repository test certificate`);
    }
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
  const entries = loadPinnedRoots(join(dir, "roots"), join(dir, "test-certs.sha256")).map(
    (der) => ({
      der,
      trust: "PRODUCTION" as const,
    }),
  );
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
