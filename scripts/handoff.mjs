#!/usr/bin/env node
// Handoff package (AC13B.11): the whole project state for a new session or an outside reviewer.
// Usage: npm run handoff [-- <slice id>] [--print] [--offline]
//   no slice id: general state; with a slice id (e.g. 13B) also that ROADMAP section, the whole
//   PRODUCT.md and the full text of every ADR the section or the ROADMAP introduction cites.
//   --print writes to stdout instead of the clipboard; --offline skips GitHub calls.
// docs/archive/ is never printed.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { projectClaudeSummary, userLevelSummary } from "./handoff/claude.mjs";

const ROOT = process.cwd();
const args = process.argv.slice(2);
const print = args.includes("--print");
const offline = args.includes("--offline");
const sliceId = args.find((a) => !a.startsWith("--"))?.toUpperCase() ?? null;

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
const sh = (cmd, cmdArgs, timeout = 5000) => {
  const res = spawnSync(cmd, cmdArgs, { cwd: ROOT, encoding: "utf8", timeout });
  return res.status === 0 ? res.stdout.trimEnd() : null;
};
const gh = (ghArgs) => (offline ? null : sh("gh", ghArgs, 8000));
const unseen = (what) => `${what} görülemedi${offline ? " (--offline)" : ""}.`;

/** `## ` sections of a Markdown file, keyed by heading line. */
const sections = (text) => text.split(/^(?=## )/m);
const adrFiles = readdirSync(join(ROOT, "docs/adr"))
  .filter((f) => /^\d{4}-.*\.md$/.test(f))
  .sort();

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

function adrList() {
  return adrFiles.map((f) => {
    const text = read(`docs/adr/${f}`);
    const title = /^# (.*)$/m.exec(text)?.[1] ?? f;
    const states = [...text.matchAll(/^- Durum: (.*)$/gm)].map((m) => m[1]);
    return `- ${f} — ${title} | Durum: ${states.join(" ; ") || "?"}`;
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
  const all = sections(roadmap);
  const section = all.find((s) => new RegExp(`^## Dilim ${id}\\b`).test(s));
  if (!section) return [`## Dilim ${id}`, `docs/ROADMAP.md içinde "## Dilim ${id}" bölümü yok.`];
  // A range such as "ADR-0001..0007" is a blanket statement, not a citation; the introduction names
  // the scope ADR by path (docs/adr/0008-…).
  const cites = (text) =>
    [...text.matchAll(/docs\/adr\/(\d{4})-|ADR-(\d{4})(?!\.\.)/g)].map((m) => m[1] ?? m[2]);
  const cited = new Set([...cites(all[0]), ...cites(section)]);
  // AC23B.4 (#78): an ADR named in a `- Durum:` line of a selected ADR is selected too, until the
  // chain ends (ADR-0008 → ADR-0010 …).
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of adrFiles.filter((name) => cited.has(name.slice(0, 4)))) {
      const states = [...read(`docs/adr/${f}`).matchAll(/^- Durum: (.*)$/gm)].map((m) => m[1]);
      for (const ref of states.flatMap(cites)) {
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
  for (const f of adrFiles.filter((name) => cited.has(name.slice(0, 4)))) {
    out.push(`### docs/adr/${f}`, read(`docs/adr/${f}`).trimEnd(), "");
  }
  return out;
}

const branch = sh("git", ["branch", "--show-current"]) || "detached";
const status = sh("git", ["status", "--porcelain"]) ?? "";
const lines = [
  "/devir",
  "",
  "# CANLI REPO DEVİR PAKETİ (OTOMATİK ÜRETİLDİ)",
  `- Tarih (UTC): ${new Date().toISOString().replace(/\.\d+Z$/, "Z")}`,
  `- Aktif dal: ${branch} @ ${sh("git", ["rev-parse", "--short", "HEAD"])}`,
  `- Çalışma ağacı: ${status === "" ? "0 diff (temiz)" : `kirli\n${status}`}`,
  `- Kip: ${sliceId ? `dilim ${sliceId}` : "genel durum"}`,
  "",
  "## Son 10 commit",
  sh("git", ["log", "--oneline", "-10"]) ?? "",
  "",
  "## Açık PR'lar",
  gh(["pr", "list", "--state", "open"]) || (offline ? unseen("PR listesi") : "Açık PR yok."),
  "",
  "## Açık issue'lar",
  gh(["issue", "list", "--state", "open", "--limit", "100"]) ||
    (offline ? unseen("Issue listesi") : "Açık issue yok."),
  "",
  sections(read("docs/ROADMAP.md"))
    .find((s) => s.startsWith("## Özet"))
    ?.trimEnd() ?? "## Özet\nROADMAP'te özet tablosu yok.",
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

const payload = `${lines.join("\n")}\n`;
// Count newlines of the text handed over (as `wc -l` does); entries of `lines` hold whole files.
const count = payload.split("\n").length - 1;
const copied = !print && spawnSync("pbcopy", { input: payload }).status === 0;
if (copied) {
  console.log(`HAZIR: ${count} satırlık devir paketi panoya (pbcopy) kopyalandı.`);
} else {
  process.stdout.write(payload);
  console.error(`HAZIR: ${count} satırlık devir paketi stdout'a yazıldı.`);
}
