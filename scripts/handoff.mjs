#!/usr/bin/env node
// Handoff package (AC13B.11, ADR-0027 §2).
// Usage: npm run handoff [-- <slice id> [--full]] [--print] [--offline]
//   no slice id: the general state, for a reader without the repository;
//   <slice id>: the short package (scripts/handoff/short.mjs), paths instead of file texts;
//   <slice id> --full: the general state, that ROADMAP section, the whole PRODUCT.md and the full
//   text of every ADR the section or the ROADMAP introduction cites.
//   --print writes to stdout instead of the clipboard; --offline skips GitHub calls.
// docs/archive/ is never printed.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { projectClaudeSummary, userLevelSummary } from "./handoff/claude.mjs";
import {
  adrFiles,
  adrStates,
  cites,
  sections,
  shortPackage,
  sliceSection,
  stateLines,
} from "./handoff/short.mjs";

const ROOT = process.cwd();
const args = process.argv.slice(2);
const print = args.includes("--print");
const offline = args.includes("--offline");
const full = args.includes("--full");
const sliceId = args.find((a) => !a.startsWith("--"))?.toUpperCase() ?? null;

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const sh = (cmd, cmdArgs, timeout = 5000) => {
  const res = spawnSync(cmd, cmdArgs, { cwd: ROOT, encoding: "utf8", timeout });
  return res.status === 0 ? res.stdout.trimEnd() : null;
};
const gh = (ghArgs) => (offline ? null : sh("gh", ghArgs, 8000));
const unseen = (what) => `${what} görülemedi${offline ? " (--offline)" : ""}.`;

/** A GitHub list; a call that failed says so and never reads as an empty list. */
const ghList = (ghArgs, what, none) => {
  const out = gh(ghArgs);
  return out === null ? unseen(what) : out || none;
};
const prs = () => ghList(["pr", "list", "--state", "open"], "PR listesi", "Açık PR yok.");

/** The short package gives only the number of open issues and where to look. */
function issueLine() {
  const open = ["issue", "list", "--state", "open", "--limit", "1000"];
  const count = gh([...open, "--json", "number", "--jq", "length"]);
  const state = count === null ? unseen("Açık issue sayısı") : `Açık issue: ${count}.`;
  return `${state} Liste: gh issue list --limit 100`;
}

function requiredChecks() {
  const ids = gh(["api", "repos/{owner}/{repo}/rulesets", "--jq", ".[].id"]);
  if (ids === null) return [unseen("Ruleset zorunlu denetimleri")];
  const out = [];
  for (const id of ids.split("\n").filter(Boolean)) {
    const checks = gh([
      "api",
      `repos/{owner}/{repo}/rulesets/${id}`,
      "--jq",
      '.name + ": " + ([.rules[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context] | join(", "))',
    ]);
    out.push(`- ${checks ?? unseen(`Ruleset ${id}`)}`);
  }
  return out.length > 0 ? out : ["- Ruleset yok."];
}

function ciJobs() {
  const dir = join(ROOT, ".github/workflows");
  const out = [];
  for (const file of existsSync(dir) ? readdirSync(dir).sort() : []) {
    const jobs = read(`.github/workflows/${file}`).split(/^jobs:\s*$/m)[1] ?? "";
    const names = [...jobs.matchAll(/^ {2}([\w-]+):\s*$/gm)].map((m) => m[1]);
    out.push(`- ${file}: ${names.join(", ")}`);
  }
  return out;
}

/** The slice table; docs/MILESTONES.md is its only place (ADR-0027 §1). */
function sliceTable() {
  const path = "docs/MILESTONES.md";
  const rows = existsSync(join(ROOT, path))
    ? read(path)
        .split("\n")
        .filter((l) => l.startsWith("|"))
    : [];
  return [`## Özet (${path})`, ...(rows.length > 0 ? rows : ["Dilim tablosu yok."])];
}

function adrList() {
  return adrFiles(ROOT).map((f) => {
    const text = read(`docs/adr/${f}`);
    const title = /^# (.*)$/m.exec(text)?.[1] ?? f;
    return `- ${f} — ${title} | Durum: ${adrStates(text).join(" ; ") || "?"}`;
  });
}

function allowlistSummary() {
  const path = "tests/skip-allowlist.json";
  if (!existsSync(join(ROOT, path))) return ["- Yok."];
  return JSON.parse(read(path)).map(
    (e) => `- ${e.file} — "${e.test}" ×${e.count}, ci:${e.ci}, #${e.issue}: ${e.reason}`,
  );
}

function sliceMode(id) {
  const roadmap = read("docs/ROADMAP.md");
  const section = sliceSection(roadmap, id);
  if (!section) return [`## Dilim ${id}`, `docs/ROADMAP.md içinde "## Dilim ${id}" bölümü yok.`];
  const cited = new Set([...cites(sections(roadmap)[0]), ...cites(section)]);
  // AC23B.4 (#78): an ADR named in a `- Durum:` line of a selected ADR is selected too, until the
  // chain ends (ADR-0008 → ADR-0010 …).
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of adrFiles(ROOT).filter((name) => cited.has(name.slice(0, 4)))) {
      for (const ref of adrStates(read(`docs/adr/${f}`)).flatMap(cites)) {
        if (cited.has(ref)) continue;
        cited.add(ref);
        grew = true;
      }
    }
  }
  const out = [`## Dilim ${id} (docs/ROADMAP.md)`, section.trimEnd(), ""];
  out.push(
    "## Ürün Şartnamesi (docs/PRODUCT.md, tam metin)",
    read("docs/PRODUCT.md").trimEnd(),
    "",
  );
  out.push(`## Dilimin ve yol haritası girişinin andığı ADR'ler, Durum zincirleriyle (tam metin)`);
  for (const f of adrFiles(ROOT).filter((name) => cited.has(name.slice(0, 4)))) {
    out.push(`### docs/adr/${f}`, read(`docs/adr/${f}`).trimEnd(), "");
  }
  return out;
}

const fullLines = () => [
  ...stateLines(sh, sliceId ? `dilim ${sliceId}` : "genel durum"),
  "",
  "## Son 10 commit",
  sh("git", ["log", "--oneline", "-10"]) ?? "",
  "",
  "## Açık PR'lar",
  prs(),
  "",
  "## Açık issue'lar",
  ghList(
    ["issue", "list", "--state", "open", "--limit", "100"],
    "Issue listesi",
    "Açık issue yok.",
  ),
  "",
  ...sliceTable(),
  "",
  "## ADR'ler (başlık + tüm Durum satırları)",
  ...adrList(),
  "",
  "## Atlama izin listesi (tests/skip-allowlist.json)",
  ...allowlistSummary(),
  "",
  "## package.json betikleri",
  ...Object.entries(JSON.parse(read("package.json")).scripts).map(([k, v]) => `- ${k}: ${v}`),
  "",
  "## CI işleri (.github/workflows)",
  ...ciJobs(),
  "",
  "## Ruleset zorunlu durum denetimleri",
  ...requiredChecks(),
  "",
  "## .claude/ özeti",
  ...projectClaudeSummary(ROOT),
  "",
  "## Kullanıcı düzeyi (~/.claude/)",
  ...userLevelSummary(ROOT),
  "",
  ...(sliceId ? [...sliceMode(sliceId), ""] : []),
  "## Tasarım kilidi (docs/DESIGN.md özeti)",
  ...["screens/screens.css", "Renk yalnız"].map(
    (needle) =>
      read("docs/DESIGN.md")
        .split("\n")
        .find((l) => l.includes(needle)) ?? "",
  ),
  "- Otomatik kapı: scripts/boundaries/design-lock.mjs (npm run check içinde). Tam metin: docs/DESIGN.md",
  "",
  "## Kök kurallar (CLAUDE.md, tam metin)",
  read("CLAUDE.md").trimEnd(),
];

function shortText() {
  const github = { prs: prs(), issues: issueLine() };
  const { text, note } = shortPackage({ root: ROOT, id: sliceId, sh, ...github });
  return `${text}\n${note}`;
}

const payload = sliceId && !full ? shortText() : `${fullLines().join("\n")}\n`;
// Count newlines of the text handed over (as `wc -l` does); entries of fullLines hold whole files.
const count = payload.split("\n").length - 1;
const copied = !print && spawnSync("pbcopy", { input: payload }).status === 0;
if (copied) {
  console.log(`HAZIR: ${count} satırlık devir paketi panoya (pbcopy) kopyalandı.`);
} else {
  process.stdout.write(payload);
  console.error(`HAZIR: ${count} satırlık devir paketi stdout'a yazıldı.`);
}
