import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GIT_LOCAL_ENV_VARS, withoutGitLocalEnv } from "./setup-git-env";

// AC23B.3 (#69): `.githooks/pre-commit` runs the full gate with git's hook environment. The tests
// that build temporary repositories must not inherit it, or they act on the real repository.
const VITEST = join(process.cwd(), "node_modules/vitest/vitest.mjs");
// Every test file that runs `git` in a temporary directory (directly or through a script):
// check-skips, check-eval-tracked and guard-bash build temporary repositories; handoff runs
// scripts/handoff.mjs (`git status`, `git log`) in a temporary root that is not a repository.
// backup-script runs `git` only in the real repository (scripts/backup.sh `git bundle --all`, read
// only); it stays to show that the hook's GIT_DIR does not redirect a script's git either.
const TEMP_REPO_TESTS = [
  "tests/check-skips.test.ts",
  "tests/check-eval-tracked.test.ts",
  "tests/guard-bash.test.ts",
  "tests/handoff.test.ts",
  "tests/backup-script.test.ts",
];
const roots: string[] = [];

const clean = () => withoutGitLocalEnv(process.env);
const git = (cwd: string, ...args: string[]) => {
  const res = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    env: clean(),
    encoding: "utf8",
  });
  expect(res.status, `git ${args.join(" ")}: ${res.stderr}`).toBe(0);
  return res.stdout.trim();
};
const sha = (path: string) =>
  existsSync(path) ? createHash("sha256").update(readFileSync(path)).digest("hex") : "missing";

/**
 * What a stray `git` could change in a repository: config, index, refs and HEAD. For the real
 * repository ("project") the index is compared by content (`ls-files --stage`): a harmless
 * `git status` from the editor or a hook may rewrite the file's bytes (stat cache) while the staged
 * entries stay the same; and only refs/heads and refs/tags are compared, because a background
 * `git fetch` (editor) may move refs/remotes during the nested run. Temporary repositories keep all.
 */
function snapshot(cwd: string, kind: "temp" | "project") {
  const common = resolve(cwd, git(cwd, "rev-parse", "--git-common-dir"));
  const own = resolve(cwd, git(cwd, "rev-parse", "--git-dir"));
  const bare = spawnSync("git", ["--git-dir", common, "config", "--get", "core.bare"], {
    env: clean(),
    encoding: "utf8",
  }).stdout.trim();
  return {
    config: sha(join(common, "config")),
    bare,
    index: kind === "temp" ? sha(join(own, "index")) : git(cwd, "ls-files", "--stage"),
    head: readFileSync(join(own, "HEAD"), "utf8"),
    refs: git(
      cwd,
      "for-each-ref",
      "--format=%(refname) %(objectname)",
      ...(kind === "project" ? ["refs/heads", "refs/tags"] : []),
    ),
  };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("git hook environment (AC23B.3)", () => {
  it("AC23B.3: the scrubbed list equals git rev-parse --local-env-vars", () => {
    const listed = git(process.cwd(), "rev-parse", "--local-env-vars").split("\n");
    expect([...GIT_LOCAL_ENV_VARS].sort()).toEqual(listed.sort());
    for (const name of GIT_LOCAL_ENV_VARS) expect(process.env[name]).toBeUndefined();
  });

  it("AC23B.3: the real repository's snapshot ignores refs/remotes (a background fetch), not heads or tags", () => {
    const repo = mkdtempSync(join(tmpdir(), "sg-hook-refs-"));
    roots.push(repo);
    git(repo, "init", "-q", "-b", "main");
    writeFileSync(join(repo, "README.md"), "x\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "base");
    const before = snapshot(repo, "project");
    git(repo, "update-ref", "refs/remotes/origin/main", "HEAD");
    expect(snapshot(repo, "project")).toEqual(before);
    expect(snapshot(repo, "temp").refs).toContain("refs/remotes/origin/main");
    git(repo, "tag", "t1");
    expect(snapshot(repo, "project")).not.toEqual(before);
  });

  it("AC23B.3: under a linked worktree's hook GIT_DIR/GIT_INDEX_FILE the temp-repo tests pass and the real repository's .git/config (no core.bare), index and refs are unchanged", {
    timeout: 60_000,
  }, () => {
    // The stand-in for the real repository: a main checkout with one linked worktree, as in #69.
    const root = mkdtempSync(join(tmpdir(), "sg-hook-env-"));
    roots.push(root);
    const main = join(root, "main");
    git(root, "init", "-q", "-b", "main", main);
    writeFileSync(join(main, "README.md"), "x\n");
    git(main, "add", ".");
    git(main, "commit", "-q", "-m", "base");
    git(main, "worktree", "add", "-q", "-b", "wt", join(root, "wt"));
    const wt = join(root, "wt");
    const hookGitDir = git(wt, "rev-parse", "--absolute-git-dir");
    expect(hookGitDir).toContain("/worktrees/");

    const project = process.cwd();
    const snapAll = () => ({
      main: snapshot(main, "temp"),
      wt: snapshot(wt, "temp"),
      project: snapshot(project, "project"),
    });
    const before = snapAll();
    const env: NodeJS.ProcessEnv = { ...clean(), GIT_DIR: hookGitDir };
    env.GIT_INDEX_FILE = join(hookGitDir, "index");
    for (const name of Object.keys(env)) if (name.startsWith("VITEST")) delete env[name];
    // No --outputFile: the nested run writes no var/reports file and no skip report.
    // Measured (slice 23B): the whole nested run takes 12.8–13.0 s locally; in CI the four files
    // take 5.9–8.0 s together. 55 s leaves about four times the local run.
    const run = spawnSync(
      process.execPath,
      [VITEST, "run", "--reporter=default", ...TEMP_REPO_TESTS],
      { cwd: project, env, encoding: "utf8", timeout: 55_000 },
    );
    const after = snapAll();

    expect(run.status, `${run.stdout}${run.stderr}`.slice(-4000)).toBe(0);
    expect(after).toEqual(before);
    expect(after.main.bare).toBe("false");
    expect(after.project.bare).toBe("false");
  });
});
