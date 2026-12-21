// AC16.7 + ADR-0016 §9: the smoke chain's e-Fatura, signed on the host with the test root that
// docker-compose.smoke.yml pins (SIGNATURE_TEST_ROOT_FILE). Unsigned it would quarantine as
// MISSING. Host only: the in-network client has no node_modules, so it never loads this file.
// The signer is imported from tests/ with Node's type stripping (the load-xml.mjs pattern); the
// script runs from the repository and never enters the image (.dockerignore: tests/, var/).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { signInPlace } from "../tests/fixtures/einvoice/signing/sign.ts";

const TEMPLATE = new URL("../tests/fixtures/einvoice/temel-satis.xml", import.meta.url);

/** The file docker-compose.smoke.yml mounts at /smoke/einvoice.xml. */
const SIGNED_EINVOICE = "var/smoke/einvoice.xml";

/** Writes temel-satis.xml, signed in place (SigningTime = IssueDate 10:20 +03:00), to `out`. */
export function writeSignedEinvoice(out = SIGNED_EINVOICE) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, signInPlace(readFileSync(TEMPLATE, "utf8")));
}

// `node scripts/smoke-einvoice.mjs [out]` (tests/smoke-einvoice.test.ts); smoke.mjs imports it.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeSignedEinvoice(process.argv[2]);
}
