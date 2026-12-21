// .claude/ and user-level (~/.claude/) summary for the handoff package (AC13B.11).
// User-level files are listed by name only; their contents are never printed.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const list = (dir) => (isDir(dir) ? readdirSync(dir).sort() : []);

/** Key/value pairs of a Markdown file's leading `---` frontmatter block. */
function frontmatter(path) {
  const m = /^---\n([\s\S]*?)\n---/.exec(readFileSync(path, "utf8"));
  const out = {};
  for (const line of (m?.[1] ?? "").split("\n")) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2];
  }
  return out;
}

function readSettings(root) {
  const path = join(root, ".claude/settings.json");
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
}

export function projectClaudeSummary(root) {
  const out = [];
  const skillsDir = join(root, ".claude/skills");
  out.push("### Komutlar (.claude/skills)");
  for (const name of list(skillsDir)) {
    const file = join(skillsDir, name, "SKILL.md");
    if (existsSync(file)) out.push(`- /${name}: ${frontmatter(file).description ?? ""}`);
  }
  const agentsDir = join(root, ".claude/agents");
  out.push("", "### Ajanlar (.claude/agents)");
  for (const file of list(agentsDir).filter((f) => f.endsWith(".md"))) {
    const fm = frontmatter(join(agentsDir, file));
    out.push(`- ${fm.name ?? file}: model ${fm.model ?? "?"}; araçlar ${fm.tools ?? "?"}`);
  }
  const settings = readSettings(root);
  out.push("", "### Hook'lar (.claude/settings.json)");
  for (const [event, groups] of Object.entries(settings.hooks ?? {})) {
    for (const group of groups) {
      for (const hook of group.hooks ?? []) {
        out.push(`- ${event}${group.matcher ? ` [${group.matcher}]` : ""}: ${hook.command}`);
      }
    }
  }
  for (const kind of ["deny", "ask", "allow"]) {
    const rules = settings.permissions?.[kind] ?? [];
    out.push("", `### İzin kuralları: ${kind} (${rules.length})`);
    for (const rule of rules) out.push(`- ${rule}`);
  }
  out.push("", ...localPermissions(root), "", ...ruleFiles(root));
  return out;
}

// A remembered rule keeps the command verbatim, env prefixes included (`DATABASE_URL=… npm …`).
const ASSIGNMENT = /\b([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|'[^']*'|[^\s)]+)/g;
const mask = (rule) => String(rule).replace(ASSIGNMENT, "$1=<gizli>");

/** AC23B.5 (#86): whether settings.local.json exists and only its permission rules (no env). */
function localPermissions(root) {
  const path = join(root, ".claude/settings.local.json");
  const out = ["### Yerel izin kuralları (.claude/settings.local.json)"];
  if (!existsSync(path)) return [...out, "- Dosya yok."];
  let permissions;
  try {
    permissions = JSON.parse(readFileSync(path, "utf8")).permissions ?? {};
  } catch {
    return [...out, "- settings.local.json okunamadı (geçersiz JSON)"];
  }
  out.push("- Dosya var; yalnız allow/deny/ask basılır.");
  for (const kind of ["deny", "ask", "allow"]) {
    for (const rule of permissions[kind] ?? []) out.push(`- ${kind}: ${mask(rule)}`);
  }
  return out;
}

/** AC23B.6 (#142): every .claude/rules file with its name and full text. */
function ruleFiles(root) {
  const dir = join(root, ".claude/rules");
  const files = list(dir).filter((f) => f.endsWith(".md"));
  const out = ["### Kural dosyaları (.claude/rules, tam metin)"];
  if (files.length === 0) return [...out, "- Yok."];
  for (const file of files) {
    out.push(`#### .claude/rules/${file}`, readFileSync(join(dir, file), "utf8").trimEnd(), "");
  }
  return out;
}

export function userLevelSummary(root) {
  const deny = new Set(readSettings(root).permissions?.deny ?? []);
  const base = join(homedir(), ".claude");
  const projectAgents = new Set(
    list(join(root, ".claude/agents")).map((f) => f.replace(/\.md$/, "")),
  );
  const out = ["### Kullanıcı düzeyi ajanlar (~/.claude/agents; yalnız adlar)"];
  for (const file of list(join(base, "agents")).filter((f) => f.endsWith(".md"))) {
    const name = file.slice(0, -3);
    const state = deny.has(`Agent(${name})`)
      ? "kapalı"
      : projectAgents.has(name)
        ? "açık; aynı adlı proje ajanı önde"
        : "açık";
    out.push(`- ${name}: ${state}`);
  }
  const skillsDir = join(base, "skills");
  out.push("", "### Kullanıcı düzeyi skill'ler (~/.claude/skills; yalnız adlar)");
  for (const name of list(skillsDir)) {
    if (!existsSync(join(skillsDir, name, "SKILL.md"))) continue;
    out.push(`- ${name}: ${deny.has(`Skill(${name})`) ? "bu projede kapalı" : "açık"}`);
  }
  const synced = join(skillsDir, "synced");
  if (isDir(synced)) {
    out.push(
      "",
      "### Eşitlenmiş skill klasörü (~/.claude/skills/synced; skill değil, içindeki adlar)",
    );
    for (const name of list(synced)) out.push(`- ${name}`);
  }
  return out;
}
