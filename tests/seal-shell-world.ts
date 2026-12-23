import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { createGuard } from "../scripts/seal/guard.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { prepareRoot } from "../scripts/seal/root.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { openShell } from "../scripts/seal/shell.mjs";
import { type Behaviour, world } from "./seal-fake-docker.ts";

// The RUNBOOK shell in a throwaway HOME (Slice 24 C5a). docker, git, npm, psql, curl and nc are
// recorders; the file tools are the real ones.

type Result = { code: number; stdout: string; stderr: string };
type Shell = {
  run(block: string, typed?: Record<string, string>): Promise<Result>;
  refused: string[];
  codes: number[];
  close(): Promise<void>;
};

export const KINDS = ["zsh", "bash"].filter((kind) => existsSync(`/bin/${kind}`));
const RECORDERS = ["git", "npm", "psql", "curl", "nc"];
const FILE_TOOLS = ["rm", "mv", "cp", "chmod", "mkdir", "touch", "mktemp", "rmdir"];

export function shellWorld(behaviour: Behaviour[] = []) {
  const logs = { match: "container logs", stdout: "log satiri\n" };
  const w = world([...behaviour, logs], ["spendgate-seal:v3"]);
  const log = join(w.home, "tools");
  for (const name of RECORDERS) {
    // npm's one also calls docker, as `npm run smoke` would.
    const nested = name === "npm" ? '\ncase "$*" in *db:check) docker system prune -f ;; esac' : "";
    const line = `echo "${name} $* [$DATABASE_URL] [$PGPASSWORD]" >> '${log}'`;
    writeFileSync(join(w.bin, name), `#!/bin/sh\n${line}${nested}\n`);
    chmodSync(join(w.bin, name), 0o755);
  }
  for (const name of FILE_TOOLS) {
    const file = [`/bin/${name}`, `/usr/bin/${name}`].find(existsSync) as string;
    symlinkSync(file, join(w.bin, name));
  }
  prepareRoot(w.home);
  mkdirSync(join(w.root, "kurulum/.git"), { recursive: true });
  const guard = createGuard({ env: { PATH: w.bin, HOME: w.home }, runId: "kosu" });
  let shell: Shell | undefined;

  return {
    ...w,
    guard,
    install: (name = "") => join(w.root, "kurulum", name),
    async open(kind = KINDS[0] as string, snapshot = true): Promise<Shell> {
      if (snapshot) await guard.snapshot();
      shell = await openShell(guard, { kind });
      return shell as Shell;
    },
    close: () => shell?.close(),
    /** What the recorders saw. */
    calls: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []),
    dockerLines: () => w.lines().filter((line) => !line.includes(" inspect --format")),
    /** Runs a block that must be refused; gives what it printed. */
    async refusal(block: string, typed = {}): Promise<Result> {
      const err = await (shell as Shell).run(block, typed).then(
        () => null,
        (e: Error & { result: Result }) => e,
      );
      expect(err?.message, block).toContain("blokta reddedilen komut");
      return (err as { result: Result }).result;
    },
  };
}
