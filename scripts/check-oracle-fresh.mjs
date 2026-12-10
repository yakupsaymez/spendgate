#!/usr/bin/env node
// C5 (docs/discovery/slice-15.md): `npm run check` runs the committed SEF because a fresh compile
// of the GİB schematron took 26 s in CI. This script is the fresh side: it compiles the vendored
// skeleton + GİB schematron from scratch and requires the result to equal the committed SEF, apart
// from build time, checksum and the stylesheet's absolute path. Runs as a step of the CI check job.
import { COMMITTED_SEF, comparableSef, compileOracle } from "../tests/oracle/schematron.ts";

const compiled = await compileOracle({ fresh: true });
console.log(`einvoice oracle: fresh compile ${compiled.ms} ms`);
if (comparableSef(compiled.sef) !== comparableSef(COMMITTED_SEF)) {
  console.error(
    "check-oracle-fresh: the fresh compile differs from tests/oracle/compiled/validator.sef.json; " +
      "see tests/oracle/SOURCE.md to regenerate it",
  );
  process.exit(1);
}
console.log("check-oracle-fresh: committed SEF equals a fresh compile");
