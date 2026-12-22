// Slice 24 seal drill: the shell that runs the RUNBOOK blocks (C5). One process per section, as when
// a person pastes the blocks into one terminal: an exported name reaches the next block. Its PATH
// holds folders written here and nothing else: plain system tools by absolute path, and the guarded
// ones, which are shim.mjs. So a block's only way to docker, a database, the network or a file tool
// is the guard's allow list; that includes a docker call made by an npm script the block starts.
//
// Limit: a tool named by absolute path and `> file` are the shell's own work and not caught here;
// tests/runbook-coverage.test.ts refuses such a block.
import { randomBytes } from "node:crypto";
import {
  accessSync,
  chmodSync,
  constants,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FILE_TOOLS } from "./file-tools.mjs";
import { mask } from "./guard.mjs";
import { Refused } from "./rules.mjs";
import { BRIDGE } from "./tools.mjs";

const SHIM = fileURLToPath(new URL("./shim.mjs", import.meta.url));
const GUARDED = [
  ...["git", "npm", "npx", "bash", "tar", "psql", "createdb", "dropdb", "pg_restore"],
  ...Object.keys(FILE_TOOLS),
];
/** Tools that only read or print. A missing one is left out. */
const PLAIN = [
  ...["basename", "cat", "date", "dirname", "echo", "false", "grep", "head", "ls", "shasum"],
  ...["sleep", "sort", "tail", "test", "tr", "true", "uniq", "xargs"],
];
const SYSTEM_FOLDERS = ["/usr/bin", "/bin"];
const REFUSED = 126;
/** Without these a block would use the defaults in the RUNBOOK, which are production's ports. */
const PORTS = {
  SPENDGATE_HTTP_PORT: "13200",
  SPENDGATE_PG_PORT: "15433",
  SPENDGATE_MAILPIT_PORT: "18125",
};
/** What a block that names no database or password gets: something that does not exist. */
const SERVER = "postgres://spendgate@127.0.0.1:15433";
const NOWHERE = {
  ...{ PGPASSWORD: "hedefsiz", PG_BASE_URL: SERVER },
  DATABASE_URL: `${SERVER}/spendgate_hedefsiz`,
  TEST_DATABASE_URL: `${SERVER}/spendgate_hedefsiz_test`,
};

/**
 * Reads a block and its stdin from fd 3, runs it in this process, then marks the end on both
 * outputs and writes the exit code to fd 4. `$1` is the mark. The stdin text goes through a pipe
 * from a builtin, so a typed value is never an argument or a file.
 */
const DRIVER = `while IFS= read -r -d '' __blok <&3 && IFS= read -r -d '' __girdi <&3; do
eval "$__blok" < <(printf '%s' "$__girdi") 3<&- 4>&-
__kod=$?
unset __girdi
printf '%s' "$1"
printf '%s' "$1" >&2
printf '%s\\n' "$__kod" >&4
done`;

const quote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;

/** `folder/name` leads to `file`; a link left by an earlier section is replaced. */
function link(folder, name, file) {
  rmSync(join(folder, name), { force: true });
  symlinkSync(file, join(folder, name));
}

function systemTool(name) {
  return SYSTEM_FOLDERS.map((folder) => join(folder, name)).find((file) => {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

function writeTools({ root, shellHome, temp }) {
  const folders = { plain: join(root, "ara/sistem"), docker: join(root, "ara/docker") };
  const guarded = join(root, "ara/arac");
  for (const folder of [...Object.values(folders), guarded, shellHome, temp]) {
    mkdirSync(folder, { recursive: true });
  }
  for (const name of PLAIN) {
    const file = systemTool(name);
    if (file) link(folders.plain, name, file);
  }
  // One script under every guarded name: it passes on the name it was called by.
  const shim = join(root, "ara/shim");
  const command = `${quote(process.execPath)} ${quote(SHIM)}`;
  writeFileSync(shim, `#!/bin/sh\nexec ${command} "\${0##*/}" "$@"\n`);
  chmodSync(shim, 0o755);
  for (const name of GUARDED) link(guarded, name, shim);
  link(folders.docker, "docker", shim);
  return { docker: folders.docker, path: [folders.docker, guarded, folders.plain].join(":") };
}

/** One line of JSON per connection: a command in, `{ code, stdout, stderr }` out. */
function serve(token, handle) {
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    let text = "";
    socket.setEncoding("utf8").on("error", () => socket.destroy());
    socket.on("data", async (chunk) => {
      text += chunk;
      if (!text.endsWith("\n")) return;
      const request = JSON.parse(text);
      text = "";
      const answer = await handle(request.token === token ? request : null);
      socket.end(JSON.stringify(answer));
    });
  });
  return new Promise((done) => {
    server.listen(0, "127.0.0.1", () => done(server));
  });
}

/** Sends blocks to one shell process, one at a time. */
function openSession(child, marker) {
  const out = { stdout: "", stderr: "", code: "" };
  let wake = () => {};
  let closed = false;
  for (const [name, stream] of Object.entries({
    ...{ stdout: child.stdout, stderr: child.stderr, code: child.stdio[4] },
  })) {
    stream.setEncoding("utf8").on("data", (text) => {
      out[name] += text;
      wake();
    });
  }
  child.stdio[3].on("error", () => {}); // the shell is gone; "close" reports it
  const ended = new Promise((done) => {
    for (const event of ["close", "error"]) {
      child.once(event, () => {
        closed = true;
        wake();
        done();
      });
    }
  });
  async function send(block, input) {
    Object.assign(out, { stdout: "", stderr: "", code: "" });
    child.stdio[3].write(`${block}\0${input}\0`);
    while (
      !(out.stdout.endsWith(marker) && out.stderr.endsWith(marker) && out.code.endsWith("\n"))
    ) {
      if (closed) throw new Error("kabuk blok bitmeden kapandı");
      await new Promise((done) => {
        wake = done;
      });
    }
    const text = (name) => out[name].slice(0, -marker.length);
    return { code: Number(out.code), stdout: text("stdout"), stderr: text("stderr") };
  }
  const end = () => {
    child.stdio[3].end();
    return ended;
  };
  return { send, end };
}

/**
 * Opens one RUNBOOK section for `guard`. `run(block, typed)` gives `{ code, stdout, stderr }`;
 * `typed` holds the value of every name the block reads. A command the allow list turned down makes
 * run() throw, whatever exit code the block was expected to have. `codes` lists every block's code.
 */
export async function openShell(guard, { kind = "zsh", values = {}, fromRoot = false } = {}) {
  const { places } = guard;
  const { docker, path } = writeTools(places);
  const token = randomBytes(24).toString("hex");
  const refused = [];
  const codes = [];
  const secrets = new Set();
  const hide = (text) => {
    let hidden = mask(text);
    for (const secret of secrets) hidden = hidden.replaceAll(secret, "***");
    return hidden;
  };

  async function handle(request) {
    try {
      if (!request) throw new Refused("ara betik anahtarı yanlış");
      const { tool, args, cwd, env } = request;
      if (args.some((arg) => [...secrets].some((secret) => arg.includes(secret)))) {
        throw new Refused(`${tool}: gizli değer komut satırında`);
      }
      if (tool !== "docker") {
        const options = { values: { ...NOWHERE, ...values, ...env }, cwd, check: false };
        return await guard.tool(tool, args, { ...options, bridged: { docker, bridge } });
      }
      if (cwd !== places.install) throw new Refused(`docker yalnız kurulum/ içinde: ${cwd}`);
      return await guard.docker(args, { check: false });
    } catch (err) {
      refused.push(hide(err.message));
      return { code: REFUSED, stdout: "", stderr: `seal-drill: ${hide(err.message)}\n` };
    }
  }

  const server = await serve(token, handle);
  const bridge = `${server.address().port}:${token}`;
  const marker = `\n--${randomBytes(12).toString("hex")}--\n`;
  const given = { ...PORTS, PATH: path, [BRIDGE]: bridge };
  const child = guard.shell(kind, [DRIVER, kind, marker], given, { fromRoot });
  const session = openSession(child, marker);
  const close = async () => {
    await session.end();
    await new Promise((done) => server.close(done));
  };

  async function run(block, typed = {}) {
    const names = [...block.matchAll(/\bread -r(s?) (\w+)/g)];
    for (const [, , name] of names) {
      if (!typed[name] || /[\n\0]/.test(typed[name])) throw new Error(`read ${name}: değer yok`);
    }
    for (const [, silent, name] of names) if (silent) secrets.add(typed[name]);
    const input = names.map(([, , name]) => `${typed[name]}\n`).join("");
    const before = refused.length;
    const { code, stdout, stderr } = await session.send(block, input);
    codes.push(code);
    const result = { code, stdout: hide(stdout), stderr: hide(stderr) };
    if (refused.length > before) {
      const why = `blokta reddedilen komut: ${refused.slice(before).join("; ")}`;
      throw Object.assign(new Error(why), { result });
    }
    return result;
  }

  // A system-wide startup file could still change PATH: ask the shell itself what it finds.
  const { stdout } = await session.send("command -v docker git npm psql curl rm", "");
  const expected = ["git", "npm", "psql", "curl", "rm"].map((n) =>
    join(places.root, "ara/arac", n),
  );
  if (stdout.trim() !== [join(docker, "docker"), ...expected].join("\n")) {
    await close();
    throw new Error(`kabuk araçları ara betikten bulmuyor: ${stdout.trim()}`);
  }
  return { run, refused, codes, close };
}
