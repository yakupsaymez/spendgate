// AC23B.3 (#69): git exports these to hooks. In a linked worktree GIT_DIR is the absolute
// .git/worktrees/<name> path, so a test that runs `git` in a temporary directory would act on the
// real repository instead (index, refs, even core.bare). Each test worker drops them before any
// test runs, so every child process starts without them. The list is `git rev-parse
// --local-env-vars` (tests/git-hook-env.test.ts keeps it equal).
export const GIT_LOCAL_ENV_VARS = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
] as const;

/** A copy of `env` without the repository-local git variables. */
export function withoutGitLocalEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env };
  for (const name of GIT_LOCAL_ENV_VARS) delete out[name];
  return out;
}

for (const name of GIT_LOCAL_ENV_VARS) delete process.env[name];
