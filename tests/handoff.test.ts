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

  it("slice mode adds the section, the whole PRODUCT.md and the cited ADRs incl. the scope ADR", () => {
    const out = handoff("13b");
    expect(out).toContain("## Dilim 13B — Süreç Mekanizmaları");
    expect(out).toContain(readFileSync("docs/PRODUCT.md", "utf8").trimEnd());
    expect(out).toContain("### docs/adr/0006-migration-safety.md");
    expect(out).toContain("### docs/adr/0008-v3-scope-and-contract-consolidation.md");
    expect(out).toContain(
      readFileSync("docs/adr/0008-v3-scope-and-contract-consolidation.md", "utf8").trimEnd(),
    );
    expect(handoff()).not.toContain("## Dilim 13B — Süreç Mekanizmaları");
  });

  it("never prints docs/archive content in either mode", () => {
    const outputs = [handoff(), handoff("13B")];
    for (const file of readdirSync("docs/archive")) {
      const first = readFileSync(join("docs/archive", file), "utf8").split("\n")[0] as string;
      for (const out of outputs) expect(out, file).not.toContain(first);
    }
  });

  it("reports the line count of the text it hands over, as wc -l counts it", () => {
    for (const mode of [[], ["13b"]]) {
      const { out, err } = handoffWithReport(...mode);
      const reported = /HAZIR: (\d+) satırlık/.exec(err)?.[1];
      expect(reported, err).toBe(String(out.split("\n").length - 1));
    }
  });
});
