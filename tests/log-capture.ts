import { type ChildProcess, spawn } from "node:child_process";
import { Console } from "node:console";
import { join } from "node:path";
import { assertTestDatabaseName } from "./db-guard";

/**
 * AC20.2: log capture at the process stream level, so it holds for `console.*` and for any
 * writer that goes straight to `process.stdout`/`process.stderr` (Slice 21 structured logs).
 * Vitest replaces `console` with its own; for the duration of `run` the real one, bound to the
 * patched process streams, is put back.
 */
export async function captureOutput<T>(
  run: () => Promise<T>,
): Promise<{ result: T; text: string }> {
  const chunks: string[] = [];
  const out = process.stdout.write;
  const err = process.stderr.write;
  const saved = globalThis.console;
  const sink = ((chunk: unknown) => {
    chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk as Uint8Array).toString());
    return true;
  }) as typeof process.stdout.write;
  process.stdout.write = sink;
  process.stderr.write = sink;
  globalThis.console = new Console({ stdout: process.stdout, stderr: process.stderr });
  try {
    const result = await run();
    return { result, text: chunks.join("") };
  } finally {
    globalThis.console = saved;
    process.stdout.write = out;
    process.stderr.write = err;
  }
}

/**
 * ADR-0014: every line the API process writes is one JSON object. Parses all non-blank lines and
 * fails on the first one that is not JSON, so a plain-text line can never slip past a negative
 * grep unnoticed (the format change would otherwise make "not.toContain" pass vacuously).
 */
export function jsonLines(text: string): Record<string, unknown>[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        throw new Error(`not a JSON log line: ${line.slice(0, 200)}`);
      }
    });
}

export type ApiProcess = {
  child: ChildProcess;
  /** Everything the process wrote to stdout and stderr so far. */
  output: () => string;
  exited: Promise<number | null>;
  stop: () => Promise<void>;
};

/**
 * Starts `src/server/index.ts` as its own process. The environment is built from scratch (PATH
 * and HOME only are inherited) and nothing loads `.env`; `tests/db-guard.ts` does not reach a
 * child, so the database name is checked here before the spawn.
 */
export function startApiProcess(env: Record<string, string>): ApiProcess {
  assertTestDatabaseName(env.DATABASE_URL ?? "");
  const chunks: string[] = [];
  const child = spawn(join("node_modules", ".bin", "tsx"), ["src/server/index.ts"], {
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (c: Buffer) => chunks.push(c.toString()));
  child.stderr?.on("data", (c: Buffer) => chunks.push(c.toString()));
  const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
  return {
    child,
    output: () => chunks.join(""),
    exited,
    stop: async () => {
      if (child.exitCode === null) child.kill("SIGTERM");
      await exited;
    },
  };
}

/** Polls until `check` is true or the deadline passes; the API's own output is in the error. */
export async function waitFor(
  check: () => boolean | Promise<boolean>,
  what: string,
  api?: ApiProcess,
  timeoutMs = 30_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out waiting for ${what}\n${api?.output() ?? ""}`);
}
