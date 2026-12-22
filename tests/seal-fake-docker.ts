import { type ChildProcess, spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// A pretend docker for the seal drill (Slice 24 C2). `npm run check` runs on the machine that runs
// production, so the drill under test gets a PATH holding ONLY the fake's folder and a throwaway
// HOME. The fake is a /bin/sh script that uses absolute paths, so it needs nothing else on PATH.

export type Behaviour = {
  /** Part of the joined arguments. */
  match: string;
  code?: number;
  stdout?: string;
  stderr?: string;
  /** Never answers; the call is recorded first. */
  hang?: boolean;
  /** Changes what the production names answer from here on. */
  production?: Record<string, string>;
  /** A container of `npm run smoke` that exists from here on. */
  smoke?: string;
};
type Call = { args: string[]; env: Record<string, string>; self: string };

const PRODUCTION: Record<string, string> = {
  ...Object.fromEntries(
    ["postgres", "migrate", "api", "ops", "mailpit"].map((s) => [
      `spendgate-${s}-1`,
      `id-${s} 2026-12-21T10:01:03Z 0`,
    ]),
  ),
  "spendgate:2.0.0": "sha256:app",
  "spendgate:pre-24": "sha256:app",
  "spendgate-ops:2.0.0": "sha256:ops",
  "spendgate-ops:pre-24": "sha256:ops",
};

const quote = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

/** One `case` branch per behaviour; the first match wins and decides the exit unless it is silent. */
function branch(b: Behaviour, state: string): string {
  const steps = Object.entries(b.production ?? {}).map(
    ([name, value]) => `printf '%s\\n' ${quote(value)} > ${quote(join(state, "known", name))}`,
  );
  if (b.smoke) steps.push(`echo ${quote(b.smoke)} > ${quote(join(state, "smoke"))}`);
  if (b.hang) steps.push("exec /bin/sleep 60");
  if (b.stdout !== undefined) steps.push(`printf '%s' ${quote(b.stdout)}`);
  if (b.stderr !== undefined) steps.push(`printf '%s' ${quote(b.stderr)} >&2`);
  if (b.code !== undefined || b.stdout !== undefined) steps.push(`exit ${b.code ?? 0}`);
  return `*${quote(b.match)}*) ${steps.join("; ")} ;;`;
}

/** `state/known/<name>` is an object the daemon has; the file is what `inspect` prints. */
const fake = (state: string, behaviour: Behaviour[]) => `#!/bin/sh
{
  echo "S$0"
  for a; do echo "A$a"; done
  /usr/bin/env | /usr/bin/sed 's/^/E/'
  echo "."
} >> ${quote(join(state, "calls"))}
case "$*" in
  ${behaviour.map((b) => branch(b, state)).join("\n  ")}
  "container ls"*=spendgate-smoke\\ *) /bin/cat ${quote(join(state, "smoke"))} 2>/dev/null; exit 0 ;;
  "") ;;
esac
for name; do :; done
known=${quote(join(state, "known"))}
absent() { echo "Error response from daemon: No such $1: $name" >&2; exit 1; }
case "$2" in
  inspect) [ -f "$known/$name" ] || absent "$1"; /bin/cat "$known/$name" ;;
  rm) [ -f "$known/$name" ] || absent "$1"; /bin/rm "$known/$name" ;;
  create) echo "$name" > "$known/$name" ;;
esac
`;

const scratch: string[] = [];
export function cleanScratch() {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
}

type Running = {
  child: ChildProcess;
  done: Promise<{ code: number | null; output: string }>;
};
export type World = {
  home: string;
  bin: string;
  root: string;
  calls: () => Call[];
  lines: () => string[];
  start: (stage: string | null, options?: string) => Running;
  script: (args: string[], path?: string) => Running;
};

const DRILL = resolve("scripts/seal-drill.mjs");
const LIFECYCLE = pathToFileURL(resolve("scripts/seal/lifecycle.mjs")).href;

/** What a shell might carry; none of it may reach docker. */
export const HOSTILE = {
  COMPOSE_FILE: "/hostile.yml",
  COMPOSE_PROJECT_NAME: "spendgate",
  COMPOSE_PROFILES: "tls",
  DOCKER_HOST: "tcp://127.0.0.1:1",
  DOCKER_CONTEXT: "hostile",
  DOCKER_CONFIG: "/hostile",
  POSTGRES_PASSWORD: "hostile",
};

function parseCalls(text: string): Call[] {
  const calls: Call[] = [];
  let call: Call = { args: [], env: {}, self: "" };
  for (const line of text.split("\n")) {
    const rest = line.slice(1);
    if (line === ".") {
      calls.push(call);
      call = { args: [], env: {}, self: "" };
    } else if (line[0] === "S") call.self = rest;
    else if (line[0] === "A") call.args.push(rest);
    else if (line[0] === "E") {
      const eq = rest.indexOf("=");
      if (eq > 0) call.env[rest.slice(0, eq)] = rest.slice(eq + 1);
    }
  }
  return calls;
}

export function world(behaviour: Behaviour[] = [], objects: string[] = []): World {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "spendgate-seal-")));
  scratch.push(dir);
  const home = join(dir, "home");
  const bin = join(dir, "bin");
  const state = join(dir, "state");
  for (const d of [home, bin, join(state, "known")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(bin, "docker"), fake(state, behaviour));
  chmodSync(join(bin, "docker"), 0o755);
  const known = { ...PRODUCTION, ...Object.fromEntries(objects.map((o) => [o, o])) };
  for (const [name, value] of Object.entries(known)) {
    writeFileSync(join(state, "known", name), `${value}\n`);
  }

  const calls = () => {
    const file = join(state, "calls");
    return existsSync(file) ? parseCalls(readFileSync(file, "utf8")) : [];
  };
  const run = (args: string[], path = bin): Running => {
    const child = spawn(process.execPath, args, {
      env: { ...HOSTILE, PATH: path, HOME: home },
      cwd: dir,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) {
      stream.on("data", (d) => {
        output += d;
      });
    }
    const done = new Promise<{ code: number | null; output: string }>((ok) => {
      child.on("close", (code) => ok({ code, output }));
    });
    return { child, done };
  };
  return {
    home,
    bin,
    root: join(home, "spendgate-tatbikat"),
    calls,
    lines: () => calls().map((c) => c.args.join(" ")),
    // The stage is code: C2 has no real stage yet, and a test must never run one anyway.
    start: (stage, options = "") =>
      run([
        "--input-type=module",
        "-e",
        `import { runDrill } from ${JSON.stringify(LIFECYCLE)};
         process.exitCode = await runDrill({ env: process.env, ${options}
           stage: ${stage === null ? "null" : `async (guard, places) => { ${stage} }`} });`,
      ]),
    script: (args, path) => run([DRILL, ...args], path),
  };
}

/** Waits until the fake has recorded a call containing `text`. */
export async function called(w: World, text: string) {
  for (let i = 0; i < 400; i += 1) {
    if (w.lines().some((l) => l.includes(text))) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`docker was never called with: ${text}`);
}
