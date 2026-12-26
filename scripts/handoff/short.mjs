// Short slice package (ADR-0027 §2), for an agent that can open the repository: the state, the slice
// and the shared Savak section, then paths instead of file texts. At most 200 lines; the newest
// handoff note follows in full and does not count. The helpers above it also serve --full.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const MAX_FILES = 20;
const MAX_PRS = 10;
const SHARED = "## Savak dilimlerinde ortak";

/** `## ` sections of a Markdown file, each starting with its heading line. */
export const sections = (text) => text.split(/^(?=## )/m);
export const sliceSection = (text, id) =>
  sections(text).find((s) => new RegExp(`^## Dilim ${id}\\b`).test(s));

// A range such as "ADR-0001..0007" is a blanket statement, not a citation; the introduction names
// the scope ADR by path (docs/adr/0008-…).
export const cites = (text) =>
  [...text.matchAll(/docs\/adr\/(\d{4})-|ADR-(\d{4})(?!\.\.)/g)].map((m) => m[1] ?? m[2]);

export const adrFiles = (root) =>
  readdirSync(join(root, "docs/adr"))
    .filter((f) => /^\d{4}-.*\.md$/.test(f))
    .sort();
export const adrStates = (text) => [...text.matchAll(/^- Durum: (.*)$/gm)].map((m) => m[1]);

const isoTime = (time) => new Date(time).toISOString().replace(/\.\d+Z$/, "Z");

function cut(text, max) {
  const lines = text.trimEnd().split("\n");
  if (lines.length <= max) return lines;
  return [...lines.slice(0, max), `… ve ${lines.length - max} satır daha`];
}

/** Title, branch, tree and mode, as both packages print them. */
export function stateLines(sh, mode, maxFiles = Number.POSITIVE_INFINITY) {
  const branch = sh("git", ["branch", "--show-current"]) || "detached";
  const status = sh("git", ["status", "--porcelain"]) ?? "";
  return [
    "/devir",
    "",
    "# CANLI REPO DEVİR PAKETİ (OTOMATİK ÜRETİLDİ)",
    `- Tarih (UTC): ${isoTime(Date.now())}`,
    `- Aktif dal: ${branch} @ ${sh("git", ["rev-parse", "--short", "HEAD"])}`,
    `- Çalışma ağacı: ${status === "" ? "0 diff (temiz)" : ["kirli", ...cut(status, maxFiles)].join("\n")}`,
    `- Kip: ${mode}`,
  ];
}

/** The slice's section and the shared one; an archived slice gives only the path of its archive. */
function sliceLines(root, id) {
  const roadmap = readFileSync(join(root, "docs/ROADMAP.md"), "utf8");
  const section = sliceSection(roadmap, id);
  if (section) {
    const shared = sections(roadmap).find((s) => s.startsWith(SHARED));
    return [section.trimEnd(), "", ...(shared ? [shared.trimEnd(), ""] : [])];
  }
  const dir = join(root, "docs/archive");
  const archive = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => /^ROADMAP-.*\.md$/.test(f))
    .find((f) => sliceSection(readFileSync(join(dir, f), "utf8"), id));
  const where = archive
    ? `Dilim ${id} arşivdedir: docs/archive/${archive}`
    : `docs/ROADMAP.md içinde "## Dilim ${id}" bölümü yok.`;
  return [`## Dilim ${id}`, "", where, ""];
}

/** The newest var/reports/<id>/devir*.md in full, with a warning when a commit came after it. */
function noteLines(root, id, sh) {
  const rel = `var/reports/${id.toLowerCase()}`;
  const dir = join(root, rel);
  const [newest] = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((name) => /^devir.*\.md$/.test(name))
    .map((name) => ({ name, time: statSync(join(dir, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
  if (!newest) return ["## Devir notu", "", `Yok (${rel}/).`];
  const commit = Date.parse(sh("git", ["log", "-1", "--format=%cI"]) ?? "");
  const stale =
    newest.time < commit
      ? [
          `> UYARI: ${newest.name} (${isoTime(newest.time)}) son commit'ten (${isoTime(commit)}) eski; bu nottan sonra commit var.`,
          "",
        ]
      : [];
  const text = readFileSync(join(dir, newest.name), "utf8").trimEnd();
  return [`## Devir notu (${rel}/${newest.name})`, "", ...stale, text];
}

/** `text` is the counted part, `note` the handoff note printed after it. */
export function shortPackage({ root, id, sh, prs, issues }) {
  const lines = sliceLines(root, id);
  const discovery = `docs/discovery/slice-${id.toLowerCase()}.md`;
  const cited = new Set(cites(lines.join("\n")));
  const adrs = adrFiles(root)
    .filter((f) => cited.has(f.slice(0, 4)))
    .map((f) => {
      const states = adrStates(readFileSync(join(root, "docs/adr", f), "utf8"));
      return `- docs/adr/${f} | Durum: ${states.join(" ; ") || "?"}`;
    });
  const text = [
    ...stateLines(sh, `dilim ${id}, kısa (uzun paket: npm run handoff -- ${id} --full)`, MAX_FILES),
    "- Okuyan: depoyu açabilirsin. Burada yalnız yolu verilen dosyayı kendin oku, metnini isteme.",
    "",
    "## Son 10 commit",
    sh("git", ["log", "--oneline", "-10"]) ?? "",
    "",
    "## Açık PR'lar",
    ...cut(prs, MAX_PRS),
    "",
    issues,
    "",
    ...lines,
    "## Yollar",
    "- Kurallar: CLAUDE.md; komut ve mekanizma ayrıntısı: docs/PROCESS.md",
    "- Şartname: docs/PRODUCT.md; tasarım: docs/DESIGN.md; dilim tablosu: docs/MILESTONES.md",
    `- Keşif: ${existsSync(join(root, discovery)) ? discovery : `henüz yok (${discovery})`}`,
    "- Eleştirmenin usulü (kural kaynağı değildir): docs/ELESTIRMEN.md",
    "",
    "## Dilimin ve ortak bölümün andığı ADR'ler",
    ...(adrs.length > 0 ? adrs : ["Yok."]),
  ];
  return { text: `${text.join("\n")}\n`, note: `${noteLines(root, id, sh).join("\n")}\n` };
}
