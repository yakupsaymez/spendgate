// Slice 24 seal drill: what the RUNBOOK shell finds under the names docker, git, npm, npx, bash and
// the PostgreSQL tools. It starts nothing: it hands the command to the running drill, which checks
// it in guard.mjs, and passes the answer on. Started by the small scripts shell.mjs writes.
import { connect } from "node:net";
import { BRIDGE, VALUE_NAMES } from "./tools.mjs";

const REFUSED = 126;
const [tool, ...args] = process.argv.slice(2);
const [port, token] = (process.env[BRIDGE] ?? "").split(":");
const env = Object.fromEntries(
  VALUE_NAMES.filter((name) => process.env[name] !== undefined).map((n) => [n, process.env[n]]),
);

try {
  if (!token) throw new Error(`${BRIDGE} yok`);
  const socket = connect({ host: "127.0.0.1", port: Number(port) });
  socket.write(`${JSON.stringify({ token, tool, args, cwd: process.cwd(), env })}\n`);
  let answer = "";
  for await (const chunk of socket.setEncoding("utf8")) answer += chunk;
  const { code, stdout, stderr } = JSON.parse(answer);
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code ?? REFUSED;
} catch (err) {
  console.error(`seal-drill: ${tool} tatbikata ulaşamadı: ${err.message}`);
  process.exitCode = REFUSED;
}
