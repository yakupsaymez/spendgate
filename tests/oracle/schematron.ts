// Test-only oracle (N9; ADR-0010 §1): the unmodified GİB schematron, compiled by the pinned ISO
// Schematron skeleton and run with SaxonJS. Never imported from src/.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Worker } from "node:worker_threads";

type SaxonApi = {
  transform(
    options: { stylesheetInternal: unknown; sourceText: string; destination: "document" },
    mode: "sync",
  ): { principalResult: unknown };
  XPath: {
    evaluate(
      xpath: string,
      context: unknown,
      options: { namespaceContext: Record<string, string>; resultForm: "array" },
    ): string[];
  };
};

const require = createRequire(import.meta.url);
const SaxonJS = require("saxon-js") as SaxonApi;
const XSLT3_CLI = require.resolve("xslt3/xslt3.js");

export const ORACLE_DIR = join(process.cwd(), "tests/oracle");
const SKELETON_DIR = join(ORACLE_DIR, "skeleton");
const GIB_DIR = join(ORACLE_DIR, "gib");
const CACHE_ROOT = join(process.cwd(), "var/oracle");
const SVRL_NS = { svrl: "http://purl.oclc.org/dsdl/svrl" };

// The skeleton's XPath lint (iso_dsdl_include.xsl, sch-check:xpath-wf) recurses once per character
// and SaxonJS does not turn that into a loop: Codelist's 14,901-character MimeCodeList overflows
// Node's default stack. A worker thread gets a larger stack without touching ulimit.
const STACK_MB = 64;

function runXslt3(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(XSLT3_CLI, {
      argv: args,
      resourceLimits: { stackSizeMb: STACK_MB },
      stdout: true,
      stderr: true,
    });
    let output = "";
    worker.stdout.on("data", (chunk) => {
      output += chunk;
    });
    worker.stderr.on("data", (chunk) => {
      output += chunk;
    });
    worker.on("error", reject);
    worker.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`xslt3 ${args.join(" ")} exited ${code}: ${output.trim()}`));
    });
  });
}

/** sha256 over every input of the compile: skeleton, GİB schematron and the SaxonJS version. */
function inputsDigest(): string {
  const hash = createHash("sha256");
  for (const dir of [SKELETON_DIR, GIB_DIR]) {
    for (const name of readdirSync(dir).sort()) {
      hash.update(name);
      hash.update(readFileSync(join(dir, name)));
    }
  }
  hash.update(String(require("saxon-js/package.json").version));
  return hash.digest("hex");
}

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

// C5 fallback: a fresh compile took 26 s in CI, so `check` runs the committed SEF. MANIFEST.json
// binds it to the exact compile inputs; scripts/check-oracle-fresh.mjs recompiles and compares.
const COMPILED_DIR = join(ORACLE_DIR, "compiled");
export const COMMITTED_SEF = join(COMPILED_DIR, "validator.sef.json");

/** The committed SEF, after checking it against MANIFEST.json and the current compile inputs. */
export function committedOracle(): string {
  const manifest = JSON.parse(readFileSync(join(COMPILED_DIR, "MANIFEST.json"), "utf8")) as {
    inputs: string;
    sef: string;
  };
  const stale = [
    manifest.inputs !== inputsDigest() && "skeleton, GİB schematron or SaxonJS changed",
    manifest.sef !== sha256(COMMITTED_SEF) && "validator.sef.json does not match MANIFEST.json",
  ].filter(Boolean);
  if (stale.length > 0) {
    throw new Error(`committed oracle is stale (${stale.join("; ")}): see tests/oracle/SOURCE.md`);
  }
  return COMMITTED_SEF;
}

/** SEF text without what differs between two compiles of the same input: time, checksum, path. */
export function comparableSef(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/"buildDateTime":"[^"]*"/g, '"buildDateTime":""')
    .replace(/"Σ":"[^"]*"/g, '"Σ":""')
    .replace(/"base":"file:[^"]*"/g, '"base":""');
}

export type CompiledOracle = { sef: string; ms: number; cached: boolean };

/**
 * include → abstract expand → SVRL for XSLT2 → SEF. The GİB files are the compile input as they
 * are; the result is cached under var/oracle/<inputs key>/ and rebuilt when any input changes.
 */
export async function compileOracle(options: { fresh?: boolean } = {}): Promise<CompiledOracle> {
  const dir = join(CACHE_ROOT, inputsDigest().slice(0, 16));
  const sef = join(dir, "validator.sef.json");
  if (!options.fresh && existsSync(sef)) return { sef, ms: 0, cached: true };

  const started = performance.now();
  const work = `${dir}.tmp-${process.pid}`;
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const step = (xsl: string, source: string, out: string) =>
    runXslt3([`-xsl:${join(SKELETON_DIR, xsl)}`, `-s:${source}`, `-o:${join(work, out)}`]);
  await step("iso_dsdl_include.xsl", join(GIB_DIR, "UBL-TR_Main_Schematron.xml"), "1-include.sch");
  await step("iso_abstract_expand.xsl", join(work, "1-include.sch"), "2-expand.sch");
  await step("iso_svrl_for_xslt2.xsl", join(work, "2-expand.sch"), "3-validator.xsl");
  await runXslt3([
    `-xsl:${join(work, "3-validator.xsl")}`,
    `-export:${join(work, "validator.sef.json")}`,
    "-nogo",
    "-relocate:on",
  ]);
  rmSync(dir, { recursive: true, force: true });
  renameSync(work, dir);
  return { sef, ms: Math.round(performance.now() - started), cached: false };
}

export type OracleFinding = { text: string; location: string };

const loaded = new Map<string, unknown>();

/** Runs the compiled oracle on one XML text; returns every failed assert (GİB has no reports). */
export function validateXml(sef: string, xml: string): OracleFinding[] {
  let stylesheet = loaded.get(sef);
  if (!stylesheet) {
    stylesheet = JSON.parse(readFileSync(sef, "utf8"));
    loaded.set(sef, stylesheet);
  }
  const svrl = SaxonJS.transform(
    { stylesheetInternal: stylesheet, sourceText: xml, destination: "document" },
    "sync",
  ).principalResult;
  const pick = (xpath: string) =>
    SaxonJS.XPath.evaluate(xpath, svrl, { namespaceContext: SVRL_NS, resultForm: "array" });
  const texts = pick("//svrl:failed-assert ! normalize-space(svrl:text)");
  const locations = pick("//svrl:failed-assert ! string(@location)");
  return texts.map((text, i) => ({ text, location: locations[i] ?? "" }));
}
