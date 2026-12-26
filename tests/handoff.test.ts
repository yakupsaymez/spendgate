import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/handoff.mjs");
let home = "";

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "sg-home-"));
  const files: Record<string, string> = {
    ".claude/agents/gate-runner.md":
      "---\nname: gate-runner\nmodel: secret-user-model\n---\nUSER-ONLY BODY\n",
    ".claude/agents/solo-helper.md": "---\nname: solo-helper\n---\n",
    ".claude/skills/caveman/SKILL.md": "---\nname: caveman\n---\nUSER SKILL BODY\n",
    ".claude/skills/lean-build/SKILL.md": "---\nname: lean-build\n---\n",
    ".claude/skills/synced/0a1b-synced-entry/SKILL.md": "---\nname: x\n---\n",
  };
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(home, rel)), { recursive: true });
    writeFileSync(join(home, rel), content);
  }
});

afterAll(() => rmSync(home, { recursive: true, force: true }));

function handoff(...args: string[]) {
  return handoffWithReport(...args).out;
}

function handoffWithReport(...args: string[]) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args, "--print", "--offline"], {
    encoding: "utf8",
    env: { ...process.env, HOME: home },
  });
  expect(res.status, res.stderr).toBe(0);
  return { out: res.stdout, err: res.stderr };
}

describe("handoff (AC13B.11)", () => {
  it("prints every general section", () => {
    const out = handoff();
    for (const heading of [
      "## Son 10 commit",
      "## Açık PR'lar",
      "## Açık issue'lar",
      "## Özet",
      "## ADR'ler (başlık + tüm Durum satırları)",
      "## Atlama izin listesi (tests/skip-allowlist.json)",
      "## package.json betikleri",
      "## CI işleri (.github/workflows)",
      "## Ruleset zorunlu durum denetimleri",
      "### Komutlar (.claude/skills)",
      "### Ajanlar (.claude/agents)",
      "### Hook'lar (.claude/settings.json)",
      "### İzin kuralları: deny",
      "### İzin kuralları: ask",
      "### İzin kuralları: allow",
      "## Tasarım kilidi (docs/DESIGN.md özeti)",
      "## Kök kurallar (CLAUDE.md, tam metin)",
    ]) {
      expect(out, heading).toContain(heading);
    }
    expect(out).toContain("pr-meta.yml: product-sync");
    expect(out).toContain("Ruleset zorunlu denetimleri görülemedi (--offline).");
    expect(out).toContain("tests/healthz.test.ts");
    expect(out).toContain("- check:process: ");
  });

  it("prints every Durum line of an ADR (ADR-0004 carries two)", () => {
    expect(handoff()).toMatch(
      /0004-v2-scope-and-ui-governance\.md — .* \| Durum: Accepted ; Kısmen değiştirildi \(ADR-0008 §2\)/,
    );
  });

  it("prints agent models but no fixed version, 'Gün' or reviewer name in the header", () => {
    const out = handoff();
    expect(out).toContain("- gate-runner: model claude-haiku-5-5; araçlar Bash, Read, Grep");
    const header = out.split("## Son 10 commit")[0] as string;
    expect(header).not.toMatch(/\bv\d+\.\d+/);
    expect(header).not.toContain("Gün");
    expect(header).not.toMatch(/Gemini|GPT|Claude|Opus|Sonnet|Haiku/);
  });

  it("keeps the DESIGN summary and the whole CLAUDE.md", () => {
    const out = handoff();
    expect(out).toContain("scripts/boundaries/design-lock.mjs");
    expect(out).toContain(readFileSync("CLAUDE.md", "utf8").trimEnd());
  });

  it("lists user-level agent and skill names only, synced entries apart", () => {
    const out = handoff();
    expect(out).toContain("- gate-runner: açık; aynı adlı proje ajanı önde");
    expect(out).toContain("- solo-helper: açık");
    expect(out).toContain("- caveman: bu projede kapalı");
    expect(out).toContain("- lean-build: açık");
    expect(out).not.toContain("secret-user-model");
    expect(out).not.toContain("USER-ONLY BODY");
    expect(out).not.toContain("USER SKILL BODY");
    const [skills, synced] = out.split("### Eşitlenmiş skill klasörü") as [string, string];
    expect(skills).not.toContain("0a1b-synced-entry");
    expect(synced.split("\n## ")[0]).toContain("- 0a1b-synced-entry");
  });

  it("takes the slice table from MILESTONES.md in every full package (ADR-0027 §1)", () => {
    const table = readFileSync("docs/MILESTONES.md", "utf8").split("\n");
    const rows = table.filter((l) => l.startsWith("|")).join("\n");
    expect(rows).toContain("| 46 |");
    for (const out of [handoff(), handoff("46", "--full")]) {
      expect(out).toContain(`## Özet (docs/MILESTONES.md)\n${rows}\n`);
    }
  });

  it("--full adds the section, the whole PRODUCT.md and the cited ADRs incl. the scope ADR", () => {
    const out = handoff("46", "--full");
    expect(out).toContain("## Dilim 46 — Ad: Veri");
    expect(out).toContain(readFileSync("docs/PRODUCT.md", "utf8").trimEnd());
    expect(out).toContain("### docs/adr/0006-migration-safety.md");
    expect(out).toContain("### docs/adr/0008-v3-scope-and-contract-consolidation.md");
    expect(out).toContain(
      readFileSync("docs/adr/0008-v3-scope-and-contract-consolidation.md", "utf8").trimEnd(),
    );
    expect(handoff()).not.toContain("## Dilim 46 — Ad: Veri");
  });

  it("never prints docs/archive content in any mode", () => {
    const outputs = [handoff(), handoff("46", "--full"), handoff("46"), handoff("5")];
    for (const file of readdirSync("docs/archive")) {
      const first = readFileSync(join("docs/archive", file), "utf8").split("\n")[0] as string;
      for (const out of outputs) expect(out, file).not.toContain(first);
    }
  });

  it("AC23B.5/6: the real repository prints the local settings line and every rule file", () => {
    const out = handoff();
    expect(out).toContain("### Yerel izin kuralları (.claude/settings.local.json)");
    for (const file of readdirSync(".claude/rules").filter((f) => f.endsWith(".md"))) {
      expect(out, file).toContain(`#### .claude/rules/${file}`);
      expect(out, file).toContain(readFileSync(join(".claude/rules", file), "utf8").trimEnd());
    }
  });

  it("reports the line count of the text it hands over, as wc -l counts it", () => {
    for (const mode of [[], ["46"], ["46", "--full"]]) {
      const { out, err } = handoffWithReport(...mode);
      const reported = /HAZIR: (\d+) satırlık/.exec(err)?.[1];
      expect(reported, err).toBe(String(out.split("\n").length - 1));
    }
  });
});

// AC23B.4–6 against a throwaway project root: the chain, the local settings and the rule files
// are set up exactly, independent of the repository's own ADRs and .claude/ contents.
const ADR = (n: string, durum: string[]) =>
  `# ADR-${n}: fixture ${n}\n\n${durum.map((d) => `- Durum: ${d}`).join("\n")}\n\nBody of ADR-${n}.\n`;
const LOCAL_SECRET = "local-env-secret-value-xyz";

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "sg-handoff-root-"));
  const base: Record<string, string> = {
    "docs/ROADMAP.md":
      "# Plan\n\n## Özet\n| x |\n\n## Dilim 9 — Fixture\n- **AC9.1** cites ADR-0001\n",
    "docs/PRODUCT.md": "# Product\n",
    "docs/DESIGN.md": "- screens/screens.css frozen\n- Renk yalnız tokens\n",
    "CLAUDE.md": "# Rules\n",
    "package.json": '{"scripts":{}}\n',
    "docs/adr/0001-first.md": ADR("0001", ["Accepted", "Kısmen değiştirildi (ADR-0002 §1)"]),
    "docs/adr/0002-second.md": ADR("0002", ["Accepted", "Kısmen değiştirildi (ADR-0003 §2, §4)"]),
    "docs/adr/0003-third.md": ADR("0003", ["Accepted"]),
    "docs/adr/0004-unrelated.md": ADR("0004", ["Accepted", "Kısmen değiştirildi (ADR-0001 §9)"]),
    ".claude/settings.json": '{"permissions":{"deny":["Bash(rm -rf *)"]}}\n',
  };
  for (const [rel, content] of Object.entries({ ...base, ...files })) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}

function handoffIn(root: string, ...args: string[]) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args, "--print", "--offline"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, HOME: home },
  });
  rmSync(root, { recursive: true, force: true });
  expect(res.status, res.stderr).toBe(0);
  return res.stdout;
}

describe("handoff (AC23B.4–6)", () => {
  it("AC23B.4: --full follows every Durum chain of a cited ADR to its end, in full text", () => {
    const out = handoffIn(project({}), "9", "--full");
    for (const [file, n] of [
      ["0001-first.md", "0001"],
      ["0002-second.md", "0002"],
      ["0003-third.md", "0003"],
    ]) {
      expect(out, file).toContain(`### docs/adr/${file}`);
      expect(out, file).toContain(`Body of ADR-${n}.`);
    }
    // 0004 points at 0001, not the other way round: it is not part of the chain.
    expect(out).not.toContain("### docs/adr/0004-unrelated.md");
    expect(out).not.toContain("Body of ADR-0004.");
  });

  it("AC23B.5: prints only allow/deny/ask of settings.local.json, or that the file is absent", () => {
    const local = {
      permissions: { allow: ["Bash(git pull*)"], deny: ["Read(./x)"], ask: ["Bash(gh api *)"] },
      env: { SECRET_TOKEN: LOCAL_SECRET },
      model: "local-model-name",
    };
    const out = handoffIn(project({ ".claude/settings.local.json": JSON.stringify(local) }));
    const section = out.split("### Yerel izin kuralları (.claude/settings.local.json)")[1] ?? "";
    expect(section.split("\n### ")[0]).toMatch(
      /^\n- Dosya var; yalnız allow\/deny\/ask basılır\.\n- deny: Read\(\.\/x\)\n- ask: Bash\(gh api \*\)\n- allow: Bash\(git pull\*\)\n/,
    );
    for (const hidden of [LOCAL_SECRET, "SECRET_TOKEN", "local-model-name"]) {
      expect(out).not.toContain(hidden);
    }
    const absent = handoffIn(project({}));
    expect(absent).toContain(
      "### Yerel izin kuralları (.claude/settings.local.json)\n- Dosya yok.",
    );
  });

  it("AC23B.5: masks every NAME=value in a local rule and survives invalid JSON", () => {
    const allow = [
      "Bash(DATABASE_URL=postgres://u:pw@h/db npm run db:migrate)",
      "Bash(LOAD_PASSWORD='two words' FOO=\"q v\" npm run load:xml)",
    ];
    const out = handoffIn(
      project({ ".claude/settings.local.json": JSON.stringify({ permissions: { allow } }) }),
    );
    expect(out).toContain("- allow: Bash(DATABASE_URL=<gizli> npm run db:migrate)");
    expect(out).toContain("- allow: Bash(LOAD_PASSWORD=<gizli> FOO=<gizli> npm run load:xml)");
    for (const hidden of ["u:pw@h", "two words", "q v"]) expect(out).not.toContain(hidden);
    const broken = handoffIn(project({ ".claude/settings.local.json": '{"permissions": {' }));
    expect(broken).toContain(
      "### Yerel izin kuralları (.claude/settings.local.json)\n- settings.local.json okunamadı (geçersiz JSON)",
    );
  });

  it("AC23B.6: prints every .claude/rules file with its name and full text", () => {
    const rules = {
      ".claude/rules/alpha.md": "# Alpha\n\n- rule one\n- rule two\n",
      ".claude/rules/beta.md": "---\npaths: src/**\n---\n# Beta\nline\n",
    };
    const out = handoffIn(project(rules));
    expect(out).toContain("### Kural dosyaları (.claude/rules, tam metin)");
    for (const [rel, text] of Object.entries(rules)) {
      expect(out).toContain(`#### ${rel}\n${text.trimEnd()}`);
    }
    expect(handoffIn(project({}))).toContain(
      "### Kural dosyaları (.claude/rules, tam metin)\n- Yok.",
    );
  });
});
