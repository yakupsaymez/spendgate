// Slice 24 seal drill (AC24.5, AC24.6): runs the commands of docs/RUNBOOK.md as they are written.
// One run (K in runbook-install.mjs, A and B in runbook-upgrade.mjs) opens a shell per section, sends it the RUNBOOK's own
// blocks, records each with its exit code, and ends with a FAIL when a command that
// runbook-map.json gives to this run was not run.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { writeLayer } from "./layers.mjs";
import { REPO } from "./names.mjs";
import { parseRunbook } from "./runbook-rules.mjs";
import { openShell } from "./shell.mjs";

/** The RUNBOOK and the map of this repository; steps.mjs checks that both are committed. */
export function readBook() {
  const text = readFileSync(join(REPO, "docs/RUNBOOK.md"), "utf8");
  const map = JSON.parse(readFileSync(join(REPO, "scripts/seal/runbook-map.json"), "utf8"));
  return { text, map, ...parseRunbook(text) };
}

/** `owner/name` of this repository's origin: `gh` in backup.sh asks for it, a local clone has none. */
export function githubRepository() {
  const config = readFileSync(join(REPO, ".git/config"), "utf8");
  const found = /url = \S*github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?$/m.exec(config)?.[1];
  if (!found) throw new Error("origin bir GitHub deposu değil");
  return found;
}

const MOVES_HEAD = /\bgit (clone|checkout|switch)\b/;

/**
 * `commits.run` is the commit under test: the first HEAD a clone of this repository has.
 * `values` are for the drill's own tools. The RUNBOOK shell's tools get only `shellValues` and what
 * the blocks export: a password or database that no block names must not be there by itself.
 */
export function createRun(name, context) {
  const { guard, say, record, book, commits, values, shellValues, assertCommitted } = context;
  const { places } = guard;
  const done = new Set();
  let shell = null;
  let count = 0;

  async function head() {
    const options = { values, cwd: places.install };
    return (await guard.tool("git", ["rev-parse", "HEAD"], options)).stdout.trim();
  }

  /** After every command that may move HEAD: the compose layer of the commit that is there now. */
  async function followHead() {
    const now = await head();
    commits.run ??= now;
    if (now === commits.run) assertCommitted(places.install);
    const layer = writeLayer(places, now, commits.run);
    say(`${name}: HEAD ${now.slice(0, 7)}, katman ${layer ? `${layer.file} ${layer.tag}` : "yok"}`);
    return now;
  }

  async function execute(label, text, typed, code) {
    count += 1;
    const file = `${name}-${String(count).padStart(2, "0")}-${label}`;
    const started = Date.now();
    const seconds = () => Math.round((Date.now() - started) / 1000);
    let res;
    try {
      res = await shell.run(text, typed);
    } catch (err) {
      const { stdout = "", stderr = "" } = err.result ?? {};
      record(file, `${text}\n\n${err.message}, ${seconds()} sn\n${stdout}\n${stderr}`);
      throw new Error(`${name} ${label}: ${err.message} (${file}.log)`);
    }
    const ending = `çıkış ${res.code}, beklenen ${code}, ${seconds()} sn`;
    record(file, `${text}\n\n${ending}\n${res.stdout}\n${res.stderr}`);
    if (res.code !== code) throw new Error(`${name} ${label}: ${ending} (${file}.log)`);
    return res;
  }

  /** One terminal: what `steps` runs shares one shell process. */
  async function section(title, steps, options = {}) {
    shell = await openShell(guard, { values: shellValues, ...options });
    const { codes } = shell;
    try {
      await steps();
    } finally {
      await shell.close();
      shell = null;
    }
    say(`OK ${name} ${title}: çıkış kodları ${codes.join(" ")}`);
  }

  /** A block of the RUNBOOK, unchanged. `code` is the exit code it must have. */
  async function block(id, { typed = {}, code = 0 } = {}) {
    const found = book.blocks.find((entry) => entry.id === id);
    if (!found) throw new Error(`RUNBOOK'ta blok yok: ${id}`);
    const res = await execute(id, found.text, typed, code);
    done.add(id);
    if (MOVES_HEAD.test(found.text)) await followHead();
    return res;
  }

  /** The inline commands of one phase, in the map's order, placeholders filled from the map. */
  async function inline(phase) {
    const out = {};
    const entries = book.map.komutlar.filter((entry) => entry.kosu === `${name}-${phase}`);
    if (entries.length === 0) throw new Error(`haritada komut yok: ${name}-${phase}`);
    for (const { komut, deger = {} } of entries) {
      if (!book.inline.some(({ text }) => text === komut)) {
        throw new Error(`RUNBOOK'ta yok: ${komut}`);
      }
      let text = komut;
      for (const [placeholder, value] of Object.entries(deger)) {
        if (!text.includes(placeholder)) throw new Error(`${komut}: ${placeholder} yok`);
        text = text.replaceAll(placeholder, value);
      }
      out[komut] = await execute(`satir-${phase}`, text, {}, 0);
      done.add(komut);
    }
    return out;
  }

  /** A command the plan wants proven although no block has it. */
  const extra = (label, text, code = 0) => execute(label, text, {}, code);

  /** A tool the drill itself needs, recorded like a block. */
  async function tool(file, args, options) {
    const res = await guard.tool(file, args, { ...options, check: false });
    count += 1;
    const label = `${name}-${String(count).padStart(2, "0")}-hazirlik-${file}`;
    record(label, `${file}\n\nçıkış ${res.code}\n${res.stdout}\n${res.stderr}`);
    if (res.code !== 0) throw new Error(`${name} ${file}: çıkış ${res.code} (${label}.log)`);
    return res;
  }

  /** Every block and inline command the map gives to this run has run. */
  function finish() {
    const { bloklar, komutlar } = book.map;
    const blocks = Object.keys(bloklar).filter((id) => bloklar[id].includes(name));
    const lines = komutlar.filter(({ kosu }) => kosu?.startsWith(`${name}-`));
    const missing = [...blocks, ...lines.map(({ komut }) => komut)].filter((k) => !done.has(k));
    if (missing.length > 0) throw new Error(`${name}: koşulmadı: ${missing.join(", ")}`);
    say(`OK ${name}: ${blocks.length} blok ve ${lines.length} satır içi komut RUNBOOK'tan koştu`);
  }

  return {
    ...{ name, followHead, section, block, inline, extra, tool, finish },
    /** The commit under test, which v3.0.0 will name after the merge. */
    release: () => commits.run,
  };
}
