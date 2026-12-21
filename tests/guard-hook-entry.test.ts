import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// #145: a PreToolUse hook that crashes (missing file or module, syntax error, missing node)
// must still block. The commands are read from settings.json, never copied by hand, and run
// the way Claude Code runs a hook command: through a shell, with CLAUDE_PROJECT_DIR set.
type HookEntry = { matcher: string; hooks: { type: string; command: string }[] };
const settings = JSON.parse(readFileSync(join(process.cwd(), ".claude/settings.json"), "utf8"));
const preToolUse: HookEntry[] = settings.hooks.PreToolUse;

function commandFor(matcher: string): string {
  const entry = preToolUse.find((e) => e.matcher === matcher);
  const command = entry?.hooks.find((h) => h.type === "command")?.command;
  if (!command) throw new Error(`no PreToolUse command hook for ${matcher}`);
  return command;
}

const BASH_HOOK = commandFor("Bash");
const EDIT_HOOK = commandFor("Edit|Write");
const dirs: string[] = [];

// A throwaway project dir holding a byte copy of the real hooks, optionally broken.
function stage(breakIt?: (hooks: string) => void): string {
  const dir = mkdtempSync(join(tmpdir(), "sg-hook-entry-"));
  dirs.push(dir);
  cpSync(join(process.cwd(), ".claude/hooks"), join(dir, ".claude/hooks"), { recursive: true });
  breakIt?.(join(dir, ".claude/hooks"));
  return dir;
}

function run(command: string, dir: string, input: string, path = process.env.PATH) {
  const res = spawnSync("/bin/sh", ["-c", command], {
    cwd: dir,
    input,
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, PATH: path },
    encoding: "utf8",
  });
  return { status: res.status, stderr: res.stderr };
}

const bashInput = (dir: string, command: string) =>
  JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: dir });
const editInput = (filePath: string) =>
  JSON.stringify({ tool_name: "Edit", tool_input: { file_path: filePath } });

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("PreToolUse Bash entry fails closed (#145)", () => {
  it("blocks when a rule module is missing", () => {
    const dir = stage((h) => rmSync(join(h, "guard-bash-interp.mjs")));
    expect(run(BASH_HOOK, dir, bashInput(dir, "ls")).status).toBe(2);
  });

  it("blocks when guard-bash.mjs has a syntax error", () => {
    const dir = stage((h) => appendFileSync(join(h, "guard-bash.mjs"), "\nconst = ;\n"));
    expect(run(BASH_HOOK, dir, bashInput(dir, "ls")).status).toBe(2);
  });

  it("blocks when guard-bash.mjs is missing", () => {
    const dir = stage((h) => rmSync(join(h, "guard-bash.mjs")));
    expect(run(BASH_HOOK, dir, bashInput(dir, "ls")).status).toBe(2);
  });

  it("blocks when node cannot be found", () => {
    const dir = stage();
    expect(run(BASH_HOOK, dir, bashInput(dir, "ls"), "/nonexistent").status).toBe(2);
  });

  it("still passes the reason of a normal block to the agent", () => {
    const dir = stage();
    const res = run(BASH_HOOK, dir, bashInput(dir, "git apply x.patch"));
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("ENGELLENDI (guard-bash, #65): git apply ajana kapali");
  });

  it("allows a free command", () => {
    const dir = stage();
    const res = run(BASH_HOOK, dir, bashInput(dir, "ls"));
    expect(res.status, res.stderr).toBe(0);
  });
});

describe("PreToolUse Edit|Write entry fails closed (#145)", () => {
  it("blocks when guard-paths.sh is missing", () => {
    const dir = stage((h) => rmSync(join(h, "guard-paths.sh")));
    expect(run(EDIT_HOOK, dir, editInput(join(dir, "a.ts"))).status).toBe(2);
  });

  it.each([
    ["malformed JSON", "{not json"],
    ["input without file_path", JSON.stringify({ tool_name: "Write", tool_input: {} })],
  ])("blocks %s with a reason", (_name, input) => {
    const dir = stage();
    const res = run(EDIT_HOOK, dir, input);
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("ENGELLENDI: dosya yolu okunamadi (guard-paths, #145)");
  });

  it("still blocks a copy name with its reason", () => {
    const dir = stage();
    const res = run(EDIT_HOOK, dir, editInput(join(dir, "a_v2.ts")));
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("Kopya veya gecici dosya olusturulamaz");
  });

  it("allows an ordinary path", () => {
    const dir = stage();
    const res = run(EDIT_HOOK, dir, editInput(join(dir, "a.ts")));
    expect(res.status, res.stderr).toBe(0);
  });
});
