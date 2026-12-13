import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// AC17.7: under eval/ only eval/synthetic/ is tracked; eval/private/ is in .gitignore and
// .dockerignore.

const SCRIPT = join(process.cwd(), "scripts/check-eval-tracked.mjs");
const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

const IGNORES = { ".gitignore": "eval/private/\n", ".dockerignore": "eval/\n" };

/** A throwaway git repository; `tracked` files are `git add`ed, the rest only written. */
function repo(files: Record<string, string>, tracked: string[]): string {
  const root = mkdtempSync(join(tmpdir(), "sg-eval-tracked-"));
  roots.push(root);
  execFileSync("git", ["init", "-q"], { cwd: root });
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  if (tracked.length > 0) execFileSync("git", ["add", "-f", "--", ...tracked], { cwd: root });
  return root;
}

const run = (root: string) => {
  const res = spawnSync(process.execPath, [SCRIPT, "--root", root], { encoding: "utf8" });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
};

describe("check-eval-tracked (AC17.7)", () => {
  it("passes on the real repository", () => {
    expect(run(process.cwd()).status).toBe(0);
  });

  it("passes when only eval/synthetic/ is tracked", () => {
    const root = repo({ ...IGNORES, "eval/synthetic/m.json": "{}" }, ["eval/synthetic/m.json"]);
    expect(run(root)).toMatchObject({ status: 0 });
  });

  it("fails on any other tracked file under eval/, with its path", () => {
    const files = { ...IGNORES, "eval/private/fatura.pdf": "x", "eval/notes.md": "x" };
    const res = run(repo(files, ["eval/private/fatura.pdf", "eval/notes.md"]));
    expect(res.status).toBe(1);
    expect(res.output).toContain("eval/private/fatura.pdf: only eval/synthetic/ may be tracked");
    expect(res.output).toContain("eval/notes.md: only eval/synthetic/ may be tracked");
  });

  it('fails on a "!" line that re-includes eval/ or eval/private/, in either file', () => {
    for (const [file, line] of [
      [".gitignore", "!eval/private/keep.pdf"],
      [".gitignore", "!/eval/private/"],
      [".gitignore", "!*.pdf"],
      [".dockerignore", "!eval/private"],
      [".dockerignore", "!eval/**"],
      [".dockerignore", "!eval/*"],
      [".dockerignore", "!private"],
    ] as const) {
      const files = { ...IGNORES, [file]: `${IGNORES[file]}${line}\n` };
      const res = run(repo(files, []));
      expect(res.status, line).toBe(1);
      expect(res.output).toContain(`${file}:2: "${line}" re-includes eval/private/`);
    }
    const synthetic = { ...IGNORES, ".dockerignore": "eval/\n!eval/synthetic/\n!.env.example\n" };
    expect(run(repo(synthetic, [])).status).toBe(0);
  });

  it("fails when .gitignore or .dockerignore does not cover eval/private/", () => {
    const noGit = run(repo({ ".dockerignore": "eval/\n" }, []));
    expect(noGit.status).toBe(1);
    expect(noGit.output).toContain(".gitignore: eval/private/ is not ignored");
    const noDocker = run(repo({ ".gitignore": "eval/private/\n", ".dockerignore": "var/\n" }, []));
    expect(noDocker.status).toBe(1);
    expect(noDocker.output).toContain(".dockerignore: eval/private/ is not excluded");
  });
});
