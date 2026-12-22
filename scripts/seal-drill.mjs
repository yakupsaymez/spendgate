#!/usr/bin/env node
// Slice 24 (AC24.1–AC24.6, ADR-0021): the v3.0.0 upgrade and rollback drill, against the archived
// v2.0.0 backup and image. Local only: the archive is outside the repository, so CI never runs it.
//
//   npm run seal:drill -- --archive ~/spendgate-arsiv --stage <v2|upgrade|data|gates|v2-check|runbook|all>
//   npm run seal:drill -- --stage down          remove what an earlier run left
//   --keep                                      leave the stack up after the stage
//
// Docker is reached only through scripts/seal/guard.mjs; the limits are in docs/discovery/slice-24.md.
import { realpathSync, statSync } from "node:fs";
import { runDrill } from "./seal/lifecycle.mjs";

const STAGES = ["v2", "upgrade", "data", "gates", "v2-check", "runbook", "all"];
/** Written stages: `name → async (guard, places, archive)`. C2 has the protections only. */
const WRITTEN = {};

function parse(argv) {
  const options = { archive: null, stage: null, keep: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--keep") options.keep = true;
    else if (argv[i] === "--archive") options.archive = argv[++i];
    else if (argv[i] === "--stage") options.stage = argv[++i];
    else throw new Error(`bilinmeyen argüman: ${argv[i]}`);
  }
  const { stage, archive } = options;
  if (stage === "down") return options;
  if (!STAGES.includes(stage)) throw new Error(`--stage ${STAGES.join("|")}|down`);
  if (!archive) throw new Error("--archive <klasör> gerekli");
  options.archive = realpathSync(archive);
  if (!statSync(options.archive).isDirectory()) throw new Error(`klasör değil: ${archive}`);
  if (!Object.hasOwn(WRITTEN, stage)) throw new Error(`${stage} aşaması henüz yazılmadı`);
  return options;
}

try {
  const { stage, keep, archive } = parse(process.argv.slice(2));
  const run = stage === "down" ? null : (guard, places) => WRITTEN[stage](guard, places, archive);
  process.exitCode = await runDrill({ env: process.env, stage: run, keep });
} catch (err) {
  console.error(`seal-drill: ${err.message}`);
  process.exitCode = 2;
}
