import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(process.cwd(), "scripts/check-claude-refs.mjs");
const roots: string[] = [];

function run(skill: string, extra: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "sg-claude-"));
  roots.push(root);
  const files: Record<string, string> = {
    ".claude/skills/slice-finish/SKILL.md": skill,
    ".claude/skills/slice-start/SKILL.md": "Plan.\n",
    ".claude/agents/gate-runner.md": "---\nname: gate-runner\n---\n",
    "package.json": JSON.stringify({ scripts: { check: "x", "test:e2e": "y" } }),
    ...extra,
  };
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  const res = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-claude-refs (AC13B.8)", () => {
  it("passes on the real repository", () => {
    const res = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    expect(res.status, res.stderr).toBe(0);
  });

  it("passes when every agent, command and npm script exists", () => {
    const skill =
      "1. Run `gate-runner` for `npm run check` and npm run test:e2e.\n2. Next: `/slice-start <n>`.\n";
    const res = run(skill);
    expect(res.status, res.output).toBe(0);
  });

  it("fails on a missing agent, command or npm script with file:line", () => {
    const res = run(
      "Run `adversarial-reviewer`.\nThen `/slice-merge 12`.\nThen `npm run handoff -- 13B`.\n",
    );
    expect(res.status).toBe(1);
    expect(res.output).toContain(
      '.claude/skills/slice-finish/SKILL.md:1: agent "adversarial-reviewer"',
    );
    expect(res.output).toContain('.claude/skills/slice-finish/SKILL.md:2: command "/slice-merge"');
    expect(res.output).toContain('.claude/skills/slice-finish/SKILL.md:3: "npm run handoff"');
  });

  it("ignores flags, paths and multi-word code spans", () => {
    const res = run(
      "Never `--admin`; see `scripts/check-skips.mjs` and `gh pr ready` and `check:fast`.\n",
    );
    expect(res.status, res.output).toBe(0);
  });
});
