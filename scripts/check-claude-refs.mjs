#!/usr/bin/env node
// Command reference gate (AC13B.8). Every agent, command and npm script a project command
// (.claude/skills/*/SKILL.md) names must exist in the repository:
//   `kebab-name`   → .claude/agents/<name>.md or .claude/skills/<name>/ (closed world)
//   `/command …`   → .claude/skills/<command>/SKILL.md
//   npm run <x>    → package.json "scripts".<x>
// Usage: node scripts/check-claude-refs.mjs [rootDir]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(process.argv[2] ?? process.cwd());
const SKILLS = ".claude/skills";
const AGENTS = ".claude/agents";

const list = (rel) => (existsSync(join(ROOT, rel)) ? readdirSync(join(ROOT, rel)).sort() : []);
const agents = new Set(
  list(AGENTS)
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.slice(0, -3)),
);
const skills = new Set(list(SKILLS).filter((d) => existsSync(join(ROOT, SKILLS, d, "SKILL.md"))));
const pkgPath = join(ROOT, "package.json");
const scripts = new Set(
  Object.keys(existsSync(pkgPath) ? (JSON.parse(readFileSync(pkgPath, "utf8")).scripts ?? {}) : {}),
);

const errors = [];
let refs = 0;
for (const skill of skills) {
  const rel = `${SKILLS}/${skill}/SKILL.md`;
  readFileSync(join(ROOT, rel), "utf8")
    .split("\n")
    .forEach((line, i) => {
      const at = `${rel}:${i + 1}`;
      for (const [, token] of line.matchAll(/`([^`]+)`/g)) {
        if (/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(token)) {
          refs += 1;
          if (!agents.has(token) && !skills.has(token)) {
            errors.push(`${at}: agent "${token}" has no ${AGENTS}/${token}.md`);
          }
        }
        const command = /^\/([a-z][a-z0-9-]*)(\s|$)/.exec(token);
        if (command) {
          refs += 1;
          if (!skills.has(command[1])) {
            errors.push(`${at}: command "/${command[1]}" has no ${SKILLS}/${command[1]}/SKILL.md`);
          }
        }
      }
      for (const [, name] of line.matchAll(/\bnpm run ([\w:.-]*\w)/g)) {
        refs += 1;
        if (!scripts.has(name))
          errors.push(`${at}: "npm run ${name}" is not a package.json script`);
      }
    });
}

if (errors.length > 0) {
  console.error(`check-claude-refs: ${errors.length} missing reference(s)`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`check-claude-refs: ${skills.size} commands, ${refs} references OK`);
