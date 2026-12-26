import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { shortPackage } from "../scripts/handoff/short.mjs";

// The short slice package (ADR-0027 §2): at most 200 lines without the note, paths instead of file
// texts, every Durum line next to an ADR path, and the newest handoff note last.
const SCRIPT = join(process.cwd(), "scripts/handoff.mjs");
const LIMIT = 200;
const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const lineCount = (text: string) => text.split("\n").length - 1;

const BASE: Record<string, string> = {
  "docs/ROADMAP.md": [
    "# Plan\n\nIntro cites ADR-0003.\n",
    "## Savak dilimlerinde ortak (25–46)\n\nShared rule, ADR-0004.\n",
    "## Dilim 9 — Fixture\n\n- **AC9.1** cites ADR-0001\n",
    "## Dilim 10 — Other\n\n- **AC10.1** other slice\n",
  ].join("\n"),
  "docs/PRODUCT.md": "# Product\n\nPRODUCT BODY\n",
  "docs/MILESTONES.md": "# Map\n\n| Dilim | Konu |\n| :--- | :--- |\n| 9 | MILESTONE ROW |\n",
  "docs/DESIGN.md": "- screens/screens.css frozen\n",
  "CLAUDE.md": "# Rules\n\nCLAUDE BODY\n",
  "package.json": '{"scripts":{}}\n',
  "docs/adr/0001-first.md":
    "# ADR-0001: first\n\n- Durum: Accepted\n- Durum: Kısmen değiştirildi (ADR-0002 §1)\n\nADR ONE BODY\n",
  "docs/adr/0002-second.md": "# ADR-0002: second\n\n- Durum: Accepted\n\nADR TWO BODY\n",
  "docs/adr/0003-third.md": "# ADR-0003: third\n\n- Durum: Accepted\n",
  "docs/adr/0004-fourth.md": "# ADR-0004: fourth\n\n- Durum: Accepted\n",
  "docs/archive/ROADMAP-v3.md": "# Old plan\n\n## Dilim 8 — Archived\n\nARCHIVED BODY\n",
  ".claude/settings.json": '{"permissions":{"deny":["Bash(rm -rf *)"]}}\n',
  ".claude/settings.local.json":
    '{"permissions":{"allow":["Bash(DATABASE_URL=postgres://u:pw@h/db npm run x)"]}}\n',
  ".gitignore": "var/\n.claude/settings.local.json\n",
};
const COMMIT_TIME = "2026-12-20T10:00:00Z";
// A pre-commit run exports GIT_* names that would point these commands at the real repository.
const cleanEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

type Notes = Record<string, [text: string, time: string]>;

/** A committed throwaway repository; `files` stay uncommitted, `notes` go under var/reports/9. */
function repo(files: Record<string, string> = {}, notes: Notes = {}) {
  const root = mkdtempSync(join(tmpdir(), "sg-short-"));
  roots.push(root);
  const write = (rel: string, content: string) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  };
  for (const [rel, content] of Object.entries(BASE)) write(rel, content);
  const env = { ...cleanEnv(), GIT_AUTHOR_DATE: COMMIT_TIME, GIT_COMMITTER_DATE: COMMIT_TIME };
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
      cwd: root,
      env,
      stdio: "ignore",
    });
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "--no-gpg-sign", "-m", "fixture");
  for (const [rel, content] of Object.entries(files)) write(rel, content);
  for (const [name, [content, time]] of Object.entries(notes)) {
    write(`var/reports/9/${name}`, content);
    utimesSync(join(root, `var/reports/9/${name}`), new Date(time), new Date(time));
  }
  return root;
}

function run(root: string, args: string[], env: Record<string, string> = {}) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args, "--print"], {
    cwd: root,
    encoding: "utf8",
    env: { ...cleanEnv(), HOME: root, ...env },
  });
  expect(res.status, res.stderr).toBe(0);
  return res.stdout;
}
const handoff = (root: string, ...args: string[]) => run(root, [...args, "--offline"]);

/** Without --offline, against a fake `gh` whose shell body is `script`. */
function online(script: string) {
  const bin = mkdtempSync(join(tmpdir(), "sg-gh-"));
  roots.push(bin);
  writeFileSync(join(bin, "gh"), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return run(repo(), ["9"], { PATH: `${bin}:${process.env.PATH}` });
}

describe("short slice package (ADR-0027 §2)", () => {
  it("carries the state, the section, the shared section and paths, but no file text", () => {
    const out = handoff(repo({ "docs/discovery/slice-9.md": "DISCOVERY BODY\n" }), "9");
    for (const part of [
      "- Aktif dal: ",
      "- Çalışma ağacı: kirli",
      "## Son 10 commit",
      "## Açık PR'lar",
      "## Dilim 9 — Fixture\n\n- **AC9.1** cites ADR-0001",
      "## Savak dilimlerinde ortak (25–46)\n\nShared rule, ADR-0004.",
      "- Keşif: docs/discovery/slice-9.md",
      "CLAUDE.md",
      "docs/PROCESS.md",
      "docs/PRODUCT.md",
      "docs/MILESTONES.md",
      "docs/ELESTIRMEN.md",
      "npm run handoff -- 9 --full",
    ]) {
      expect(out, part).toContain(part);
    }
    expect(out).not.toMatch(/(PRODUCT|CLAUDE|ADR ONE|ADR TWO|DISCOVERY|ARCHIVED) BODY/);
    for (const absent of ["MILESTONE ROW", "Dilim 10", "u:pw@h", "settings.local.json"]) {
      expect(out, absent).not.toContain(absent);
    }
    const clean = handoff(repo(), "9");
    expect(clean).toContain("- Çalışma ağacı: 0 diff (temiz)");
    expect(clean).toContain("- Keşif: henüz yok (docs/discovery/slice-9.md)");
  });

  it("prints every Durum line of the ADRs that the slice and the shared section cite, and only of those", () => {
    const out = handoff(repo(), "9");
    expect(out).toContain(
      "- docs/adr/0001-first.md | Durum: Accepted ; Kısmen değiştirildi (ADR-0002 §1)\n",
    );
    expect(out).toContain("- docs/adr/0004-fourth.md | Durum: Accepted\n");
    for (const other of ["0002-second", "0003-third"]) expect(out, other).not.toContain(other);
  });

  it("gives the number of open issues and the command that lists them in one line", () => {
    const list = "Liste: gh issue list --limit 100\n";
    const count = "issue list --state open --limit 1000 --json number --jq length";
    expect(online(`[ "$*" = "${count}" ] && echo 37; exit 0`)).toContain(
      `\nAçık issue: 37. ${list}`,
    );
    expect(online("exit 1")).toContain(`\nAçık issue sayısı görülemedi. ${list}`);
    expect(handoff(repo(), "9")).toContain(`\nAçık issue sayısı görülemedi (--offline). ${list}`);
  });

  it("ends with the full text of the newest note, chosen by its time and not by its name", () => {
    const text = "# Newest\n\nlast line of the note";
    const notes: Notes = {
      "devir-a.md": [`${text}\n`, "2026-12-21T10:00:00Z"],
      "devir-z.md": ["# Older note\n", "2026-12-20T11:00:00Z"],
      "pr-body.md": ["# Not a note\n", "2026-12-22T10:00:00Z"],
    };
    const out = handoff(repo({}, notes), "9");
    expect(out.endsWith(`\n## Devir notu (var/reports/9/devir-a.md)\n\n${text}\n`)).toBe(true);
    expect(out).not.toMatch(/Older note|Not a note|UYARI/);
    expect(handoff(repo(), "9").endsWith("\n## Devir notu\n\nYok (var/reports/9/).\n")).toBe(true);
  });

  it("warns above a note that is older than the last commit", () => {
    const notes: Notes = { "devir-c3.md": ["# Stale\n", "2026-12-19T09:30:00Z"] };
    expect(handoff(repo({}, notes), "9")).toContain(
      `## Devir notu (var/reports/9/devir-c3.md)\n\n> UYARI: devir-c3.md (2026-12-19T09:30:00Z) son commit'ten (${COMMIT_TIME}) eski; bu nottan sonra commit var.\n\n# Stale\n`,
    );
  });

  it("cuts a long list of changed files, so that a dirty tree stays under the limit", () => {
    const files = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [`new-${String(i).padStart(3, "0")}.txt`, "x\n"]),
    );
    const out = handoff(repo(files), "9");
    expect(out).toContain("?? new-019.txt\n… ve 280 satır daha\n");
    expect(out).not.toContain("new-020.txt");
    expect(lineCount(out)).toBeLessThanOrEqual(LIMIT);
  });

  it("gives only the path for an archived slice and says so for an unknown one", () => {
    const archived = handoff(repo(), "8");
    expect(archived).toContain("Dilim 8 arşivdedir: docs/archive/ROADMAP-v3.md");
    expect(archived).not.toMatch(/ARCHIVED BODY|Savak dilimlerinde ortak/);
    expect(handoff(repo(), "99")).toContain('docs/ROADMAP.md içinde "## Dilim 99" bölümü yok.');
  });

  it("stays within 200 lines for every slice of the real roadmap, at its worst", () => {
    const roadmap = readFileSync("docs/ROADMAP.md", "utf8");
    const ids = [...roadmap.matchAll(/^## Dilim (\w+)/gm)].map((m) => m[1] as string);
    expect(ids).toContain("46");
    const sh = (_cmd: string, [sub]: string[]) =>
      ({ status: "?? file\n".repeat(300), log: "abc1234 subject\n".repeat(10) })[sub as string] ??
      "x";
    const prs = "1\ttitle\tbranch\n".repeat(30);
    for (const id of ids) {
      const { text } = shortPackage({ root: process.cwd(), id, sh, prs, issues: "x" });
      expect(text, id).toContain(`## Dilim ${id} — `);
      expect(text, id).toContain("- docs/adr/0023-product-rename-savak.md | Durum: ");
      expect(lineCount(text), id).toBeLessThanOrEqual(LIMIT);
      const named = [...text.matchAll(/docs\/[A-Z]+\.md/g)].map((m) => m[0]);
      expect(named.filter((path) => !existsSync(path))).toEqual([]);
    }
  });
});
