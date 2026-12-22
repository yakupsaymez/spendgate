// Slice 24 seal drill: the shell that will run the RUNBOOK blocks (C5). Its PATH holds two folders
// written here and nothing else: one with plain system tools by absolute path, one where docker and
// the guarded tools are shim.mjs. So a block's only way to docker is the guard's allow list, and
// that includes a docker call made by an npm script the block starts.
//
// Limit: a block that names a tool by absolute path is not caught here; the RUNBOOK coverage test
// (C5) refuses such a block.
import { randomBytes } from "node:crypto";
import { accessSync, chmodSync, constants, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { mask } from "./guard.mjs";
import { Refused } from "./rules.mjs";
import { BRIDGE } from "./tools.mjs";

const SHIM = fileURLToPath(new URL("./shim.mjs", import.meta.url));
const GUARDED = ["git", "npm", "npx", "bash", "psql", "createdb", "dropdb", "pg_restore"];
/** Tools that reach neither docker nor a database. A missing one is left out. */
const PLAIN = [
  ...["awk", "basename", "cat", "chmod", "cp", "curl", "date", "df", "dirname", "echo", "false"],
  ...["grep", "head", "ls", "mkdir", "mktemp", "mv", "nc", "openssl", "rm", "sed", "shasum"],
  ...["sleep", "sort", "tail", "tar", "test", "touch", "tr", "true", "uniq", "xargs"],
];
const SYSTEM_FOLDERS = ["/usr/bin", "/bin"];
const REFUSED = 126;

const quote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;

function script(folder, name, command) {
  const file = join(folder, name);
  writeFileSync(file, `#!/bin/sh\nexec ${command} "$@"\n`);
  chmodSync(file, 0o755);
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

function writeTools(root) {
  const folders = { plain: join(root, "ara/sistem"), docker: join(root, "ara/docker") };
  const guarded = join(root, "ara/arac");
  for (const folder of [...Object.values(folders), guarded]) mkdirSync(folder, { recursive: true });
  for (const name of PLAIN) {
    const file = systemTool(name);
    if (file) script(folders.plain, name, file);
  }
  const shim = (name) => `${quote(process.execPath)} ${quote(SHIM)} ${name}`;
  for (const name of GUARDED) script(guarded, name, shim(name));
  script(folders.docker, "docker", shim("docker"));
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

/**
 * Opens the shell for `guard`. `run(block)` gives `{ code, stdout, stderr }`; `refused` collects
 * what the allow list turned down, so a stage can fail even when a block swallowed the exit code.
 */
export async function openShell(guard, { values, kind = "zsh" }) {
  const { places } = guard;
  const { docker, path } = writeTools(places.root);
  const token = randomBytes(24).toString("hex");
  const refused = [];

  async function handle(request) {
    try {
      if (!request) throw new Refused("ara betik anahtarı yanlış");
      const { tool, args, cwd, env } = request;
      if (tool !== "docker") {
        const options = { values: { ...values, ...env }, cwd, check: false };
        return await guard.tool(tool, args, { ...options, bridged: { docker, bridge } });
      }
      if (cwd !== places.install) throw new Refused(`docker yalnız kurulum/ içinde: ${cwd}`);
      return await guard.docker(args, { check: false });
    } catch (err) {
      refused.push(mask(err.message));
      return { code: REFUSED, stdout: "", stderr: `seal-drill: ${mask(err.message)}\n` };
    }
  }

  const server = await serve(token, handle);
  const bridge = `${server.address().port}:${token}`;
  const run = (block) => guard.shell(kind, block, { PATH: path, [BRIDGE]: bridge });
  const close = () => new Promise((done) => server.close(done));

  // A system-wide startup file could still change PATH: ask the shell itself what it finds.
  const { stdout } = await run("command -v docker git npm psql");
  const expected = ["docker", "arac/git", "arac/npm", "arac/psql"].map((name) =>
    name === "docker" ? join(docker, name) : join(places.root, "ara", name),
  );
  if (stdout.trim() !== expected.join("\n")) {
    await close();
    throw new Error(`kabuk araçları ara betikten bulmuyor: ${stdout.trim()}`);
  }
  return { run, refused, close };
}
