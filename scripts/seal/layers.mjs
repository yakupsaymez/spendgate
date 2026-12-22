// Slice 24 seal drill: what changes when kurulum/ changes its commit. The compose layer follows
// HEAD, and the placeholder .env is filled from the names docs/RUNBOOK.md lists, so a name missing
// there is missing in the run too.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PRODUCTION_COMMIT, REPO, V2_COMMIT } from "./names.mjs";

const SEAL = "docker-compose.seal.yml";
const TAG = /\$\{SEAL_TAG:-v3\}/g;

/** The layer of a commit, or null: an unknown commit gets no stack at all. */
function layerOf(head, runCommit) {
  if (head === V2_COMMIT) return { file: "docker-compose.seal-v2.yml", tag: "" };
  if (head === PRODUCTION_COMMIT) return { file: SEAL, tag: "cb167d7" };
  if (head === runCommit) return { file: SEAL, tag: "v3" };
  return null;
}

/** Writes katman/etkin.yml for the commit that is checked out now; removes it when unknown. */
export function writeLayer(places, head, runCommit) {
  rmSync(places.layer, { force: true });
  const layer = layerOf(head, runCommit);
  if (!layer) return null;
  mkdirSync(dirname(places.layer), { recursive: true });
  const text = readFileSync(join(REPO, layer.file), "utf8").replace(TAG, layer.tag);
  writeFileSync(places.layer, text);
  return layer;
}

/**
 * The list under `**heading**` in the RUNBOOK, one entry per line: `{ names, instead }`. `instead`
 * is the `NAME=value` after "ya da"; what is in brackets is optional and left out.
 */
export function envGroups(runbook, heading) {
  const lines = runbook.split("\n");
  const start = lines.findIndex((line) => line.trim() === `**${heading}**`);
  if (start === -1) throw new Error(`RUNBOOK'ta liste yok: ${heading}`);
  const groups = [];
  for (const line of lines.slice(start + 1)) {
    if (!/^\s*- /.test(line)) break;
    const spans = [...line.replace(/\([^)]*\)/g, "").matchAll(/`([^`]+)`/g)].map(([, s]) => s);
    const names = spans.filter((span) => !span.includes("="));
    groups.push({ names, instead: spans.find((span) => span.includes("=")) ?? null });
  }
  if (groups.length === 0) throw new Error(`RUNBOOK'taki liste boş: ${heading}`);
  return groups;
}

/** Values for every listed name; a group with no value at all takes its "ya da" form. */
export function envOf(groups, values) {
  const env = {};
  for (const { names, instead } of groups) {
    if (instead && names.every((name) => values[name] === undefined)) {
      const [name, value] = instead.split("=");
      env[name] = value;
      continue;
    }
    for (const name of names) {
      if (values[name] === undefined) throw new Error(`RUNBOOK'taki ad için değer yok: ${name}`);
      env[name] = values[name];
    }
  }
  return env;
}

/** kurulum/.env with this run's mark (root.mjs refuses any other). */
export function writeEnv(places, runId, env) {
  const lines = Object.entries(env).map(([name, value]) => `${name}=${value}`);
  const text = [`# SPENDGATE-SEAL-YER-TUTUCU ${runId}`, ...lines, ""].join("\n");
  writeFileSync(places.envFile, text, { mode: 0o600 });
}
