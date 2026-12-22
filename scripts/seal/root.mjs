// Slice 24 seal drill: the drill root on disk. Deleting needs three facts at once: the root is a
// real folder (no symlink), its real path is exactly ~/spendgate-tatbikat, and it carries the
// marker file. If one is missing nothing is deleted. Also the .env checks and the token search.
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { MARKER, placesOf } from "./names.mjs";

const KEPT = new Set([MARKER, "kanit"]);
const lstat = (path) => lstatSync(path, { throwIfNoEntry: false });

/** The real path of `path`, whose last parts may not exist yet. */
function realDeep(path) {
  const parent = dirname(path);
  if (lstat(path) || parent === path) return realpathSync(path);
  return join(realDeep(parent), basename(path));
}

/** Below `folder`, with no symlink on the way (`folder` itself is a real path). */
export function isInside(folder, path) {
  const full = resolve(path);
  if (!full.startsWith(`${folder}/`)) return false;
  try {
    return realDeep(full) === full;
  } catch {
    return false; // a dangling symlink
  }
}

/** Why the root may not be touched, or null. */
function rootProblem({ root, marker }) {
  const stat = lstat(root);
  if (stat.isSymbolicLink()) return `${root} sembolik bağ`;
  if (!stat.isDirectory()) return `${root} klasör değil`;
  if (realpathSync(root) !== root) return `${root} gerçek yol değil`;
  if (!lstat(marker)?.isFile()) return `${root} içinde işaret dosyası yok (${MARKER})`;
  return null;
}

/** Makes the root, or accepts one an earlier run made. Never takes over a folder it did not make. */
export function prepareRoot(home) {
  const places = placesOf(home);
  if (!lstat(places.root)) {
    mkdirSync(places.root, { mode: 0o700 });
    writeFileSync(places.marker, "", { flag: "wx" });
  }
  const problem = rootProblem(places);
  if (problem) throw new Error(`${problem}; hiçbir şey yazılmadı`);
  mkdirSync(places.evidence, { recursive: true });
}

/** Restored folders may be read only; rm needs write access to a folder to empty it. */
function makeWritable(path) {
  if (!lstatSync(path).isDirectory()) return; // files, and symlinks, which are never followed
  chmodSync(path, 0o700);
  for (const name of readdirSync(path)) makeWritable(join(path, name));
}

/** Deletes everything in the root except kanit/ and the marker. */
export function cleanRoot(home) {
  const places = placesOf(home);
  if (!lstat(places.root)) return;
  const problem = rootProblem(places);
  if (problem) throw new Error(`${problem}; hiçbir şey silinmedi`);
  for (const name of readdirSync(places.root)) {
    if (KEPT.has(name)) continue;
    makeWritable(join(places.root, name));
    rmSync(join(places.root, name), { recursive: true });
  }
}

/** Empties the place of the RUNBOOK's installation, its layer and the shell's temporary folder. */
export function cleanInstall(home) {
  const places = placesOf(home);
  const problem = lstat(places.root) ? rootProblem(places) : `${places.root} yok`;
  if (problem) throw new Error(`${problem}; hiçbir şey silinmedi`);
  for (const path of [places.install, dirname(places.layer), places.temp]) {
    if (!lstat(path)) continue;
    makeWritable(path);
    rmSync(path, { recursive: true });
  }
}

/** The compose stack may read only the placeholder .env this run wrote. */
export function assertSealEnv(file, runId) {
  if (!lstat(file)?.isFile()) throw new Error(`${file}: bu koşunun yer tutucu dosyası değil`);
  const lines = readFileSync(file, "utf8").split("\n");
  if (lines[0] !== `# SPENDGATE-SEAL-YER-TUTUCU ${runId}`) {
    throw new Error(`${file}: bu koşunun yer tutucu dosyası değil`);
  }
  // Compose reads its own settings from this file too; they would bypass the fixed arguments.
  for (const line of lines) {
    const name = /^\s*(?:export\s+)?((?:COMPOSE|DOCKER)_\w*)/.exec(line)?.[1];
    if (name) throw new Error(`${file}: ${name} yer tutucu dosyada olamaz`);
  }
}

/** A clone the drill runs tools in has no .env; one that has is refused by name, never read. */
export function assertNoDotenv(folder) {
  const found = readdirSync(folder).find(
    (name) => (name === ".env" || name.startsWith(".env.")) && name !== ".env.example",
  );
  if (found) throw new Error(`klonda .env dosyası var: ${join(folder, found)}`);
}

/** Evidence files that hold a raw approval token; names only, the token is never printed. */
export function filesWithTokens(folder, tokens) {
  if (tokens.length === 0 || tokens.some((t) => !t)) throw new Error("aranacak token yok");
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => {
      const text = readFileSync(file, "latin1");
      return tokens.some((token) => text.includes(token));
    })
    .map((file) => relative(folder, file))
    .sort();
}
