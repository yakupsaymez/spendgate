// Slice 24 (AC24.6, ADR-0021 §3): how docs/RUNBOOK.md is read, and the rules its commands keep.
// Pure text in, problems out: tests/runbook-coverage.test.ts applies them in `check`, runbook.mjs
// runs the same blocks. A block is an `sh` fence under `<!-- blok: <id> -->`; an inline command is
// a code span that starts with a tool name and has arguments.

const TOOLS = [
  ...["age", "age-keygen", "bash", "brew", "caffeinate", "cat", "chmod", "cp", "createdb", "curl"],
  ...["docker", "dropdb", "gh", "git", "grep", "ls", "mktemp", "mv", "nc", "node", "npm", "npx"],
  ...["openssl", "pg_dump", "pg_restore", "pmset", "psql", "read", "rm", "shasum", "sh", "sudo"],
  ...["tar", "unset", "xargs"],
];
/** `NAME=value ` in front of a command; the value may be quoted or a `$(…)`. */
const ASSIGNMENTS = /^(?:\w+=(?:"[^"]*"|\$\([^)]*\)|\S*)\s+)*/;
/** Sections in which every command must really run, with everything under them (ADR-0021 §3). */
export const NO_EXCEPTION = [
  "Kurulum, yükseltme ve geri dönüş (ADR-0007, ADR-0021 §4)",
  "Dış yedekten geri dönüş (B4, AC22.5)",
];
/** `ini` is a piece of .env. Commands in any other fence would escape every rule here. */
const FENCES = ["sh", "ini"];

const isCommand = (span) => {
  const [tool, ...args] = span.replace(ASSIGNMENTS, "").split(" ");
  return args.length > 0 && TOOLS.includes(tool);
};

/** `{ blocks: [{ id, text, sections, line }], inline: [{ text, sections, line }], unread: [line] }` */
export function parseRunbook(text) {
  const blocks = [];
  const inline = [];
  const unread = [];
  let sections = [];
  let fence = null;
  let id = null;
  for (const [i, line] of text.split("\n").entries()) {
    const open = /^( *)```(\w*)$/.exec(line);
    if (fence) {
      if (!open) fence.lines.push(line.slice(fence.indent));
      else {
        const { lines, ...block } = fence;
        if (fence.lang === "sh") blocks.push({ ...block, text: lines.join("\n") });
        fence = null;
      }
      continue;
    }
    if (open) {
      const [, indent, lang] = open;
      if (!FENCES.includes(lang)) unread.push(i + 1);
      fence = { id, lang, indent: indent.length, sections, line: i + 1, lines: [] };
      id = null;
      continue;
    }
    id = /^ *<!-- blok: (\w+) -->$/.exec(line)?.[1] ?? null;
    const [, marks, title] = /^(#{2,4}) (.+)$/.exec(line) ?? [];
    if (marks) sections = [...sections.slice(0, marks.length - 2), title];
    for (const [, span] of line.matchAll(/`([^`]+)`/g)) {
      if (isCommand(span)) inline.push({ text: span, sections, line: i + 1 });
    }
  }
  return { blocks, inline, unread };
}

const count = (text, pattern) => [...text.matchAll(pattern)].length;
const NPM = "npm run (?:--silent )?";
/** PostgreSQL's own tools and where each names its server; without it they take a local default. */
const TARGETS = {
  ...{ psql: "", createdb: "--maintenance-db=", dropdb: "--maintenance-db=" },
  pg_restore: "--dbname=",
};
/** `$DB`, a URL made from it, or a URL. */
const TARGET = '(?:"\\$\\{?DB\\b|"?postgres://)';

/** Rules for every command, in a block or inline: the target is named and is never production's. */
export function commandProblems(text, sections = []) {
  const out = [];
  const add = (bad, why) => bad && out.push(why);
  for (const [, args] of text.matchAll(new RegExp(`${NPM}backup\\b([^|&)\\n]*)`, "g"))) {
    add(!/^ -- \S+ \S+ \S+ *$/.test(args), "backup üç argüman ister");
  }
  const named = (name, commands, why) => {
    const all = count(text, new RegExp(commands, "g"));
    const good = new RegExp(`\\b${name}=\\S+ (?:\\w+=\\S+ )*(?:${commands})`, "g");
    add(all !== count(text, good), why);
  };
  const jobs = `${NPM}(?:db:check|db:migrate|retention:mark|retention:clean)\\b`;
  named("DATABASE_URL", jobs, "DATABASE_URL= yok");
  const restore = `bash scripts/restore-drill\\.sh|${NPM}drill:restore\\b`;
  named("PG_BASE_URL", restore, "PG_BASE_URL= yok");
  for (const [tool, flag] of Object.entries(TARGETS)) {
    const good = new RegExp(`\\b${tool} (?:--[\\w-]+ )*${flag}${TARGET}`, "g");
    add(count(text, new RegExp(`\\b${tool} `, "g")) !== count(text, good), `${tool} hedefsiz`);
  }
  add(/spendgate_dev\b/.test(text), "hedef spendgate_dev");
  add(/:\/\/[^/\s"@]*:[^/\s"@]*@/.test(text), "URL'de parola");
  add(/PGPASSWORD=/.test(text), "PGPASSWORD=<değer>");
  add(/\b(5433|3200|8125)\b/.test(text.replace(/\$\{[^}]*\}/g, "")), "üretimin portu düz yazılmış");
  // The tool may come after `!`, an assignment or a quote.
  const absolute = /(^|&&|\||;|\(|!|\bxargs)\s*(\w+=("[^"]*"|\S*)\s+)*["']?\//m;
  add(absolute.test(text), "mutlak yolla araç");
  const outside = />\s*["']?(\/|~|\$(?!D\/)|[^\s"')&|]*\.\.)/;
  add(outside.test(text), "yönlendirme klasörün dışına çıkabilir");
  const renames = count(text, /\bRENAME\b/g) > 1;
  add(renames && !text.includes("--single-transaction"), "RENAME tek işlemde değil");
  const up = /docker compose (?:--profile \w+ )?up\b(?![^&]*--pull never)/;
  add(sections.includes("Geri dönüş") && up.test(text), "geri dönüşte --pull never yok");
  return out;
}

const isRead = (step) => /^read -rs? \w+$/.test(step);

/** Rules for a pasted block: one `&&` chain that stops at the first error by itself. */
export function blockProblems(text) {
  const out = [];
  const add = (bad, why) => bad && out.push(why);
  const plain = text.replace(/\\\n/g, " ").replace(/'[^']*'/g, "''");
  add(/(^|\s)#/.test(plain), "# açıklaması");
  const lines = plain.split("\n");
  add(!lines.slice(0, -1).every((line) => line.endsWith("&&")), "&& ile bağlanmamış satır");
  add(/;/.test(plain) || lines.at(-1).endsWith("&&"), "zincir ; ile kopuyor ya da yarım");
  const piped = /[^|]\|[^|]/.test(plain);
  add(piped && !plain.includes("set -o pipefail &&"), "boru hattında pipefail yok");
  add(/export \w+="?\$\(/.test(plain), "export komutun hatasını yutar");
  const steps = plain.split("&&").map((step) => step.trim());
  const stop = steps.findIndex((step) => isRead(step) || /^git (checkout|switch)\b/.test(step));
  const last = stop === steps.length - 1 || steps.slice(stop).every(isRead);
  add(stop !== -1 && !last, "read, git checkout ya da git switch blokta son değil");
  return out;
}

/**
 * The map (runbook-map.json) against the RUNBOOK. `lineOf("file:line")` gives that line or null;
 * `tracked(file)` says whether git has the file.
 */
export function mapProblems({ blocks, inline, unread }, map, { lineOf, tracked }) {
  const out = unread.map((line) => `satır ${line}: çit sh ya da ini değil, okunmuyor`);
  const ids = blocks.map((block) => block.id);
  for (const { id, line } of blocks) {
    if (!id) out.push(`satır ${line}: bloğun kimliği yok`);
    else if (!map.bloklar[id]?.length) out.push(`${id}: hiçbir koşu koşmuyor`);
  }
  if (new Set(ids).size !== ids.length) out.push("aynı blok kimliği iki kez");
  for (const id of Object.keys(map.bloklar)) if (!ids.includes(id)) out.push(`${id}: blok yok`);

  const texts = new Set(inline.map(({ text }) => text));
  const known = new Map(map.komutlar.map((entry) => [entry.komut, entry]));
  for (const { komut } of map.komutlar) if (!texts.has(komut)) out.push(`RUNBOOK'ta yok: ${komut}`);
  for (const { text, sections, line } of inline) {
    const entry = known.get(text);
    const ways = ["kosu", "blok", "betik", "istisna"].filter((way) => entry?.[way]);
    if (ways.length !== 1) out.push(`satır ${line}: haritada yok: ${text}`);
    if (entry?.istisna !== undefined && sections.some((name) => NO_EXCEPTION.includes(name))) {
      out.push(`satır ${line}: bu bölümde istisna olamaz: ${text}`);
    }
  }
  for (const entry of map.komutlar) {
    const { komut, blok, betik, iz, istisna, kanit } = entry;
    if (blok && !blocks.find((b) => b.id === blok)?.text.includes(komut)) {
      out.push(`${komut}: ${blok} bloğunda yok`);
    }
    if (betik && !(iz && lineOf(betik)?.includes(iz))) out.push(`${komut}: ${betik} bunu koşmuyor`);
    if (istisna === undefined) continue;
    if (!istisna.trim()) out.push(`${komut}: gerekçe yok`);
    const known = kanit === "KANIT YOK" || (kanit && lineOf(kanit) && tracked(kanit.split(":")[0]));
    if (!known) out.push(`${komut}: kanıt git'te yok: ${kanit}`);
  }
  return out;
}
