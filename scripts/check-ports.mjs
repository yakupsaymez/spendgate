#!/usr/bin/env node
// AC14.5: every port a compose set publishes is bound to 127.0.0.1. The only exception is the
// reverse proxy (`proxy`) of the `tls` profile, which may open 80/443 beyond loopback; the API,
// PostgreSQL and Mailpit never are (ADR-0007 §6).
//
// Source: `docker compose config --no-interpolate --format json`, all profiles. It needs the docker
// CLI but no daemon, and no .env: nothing is interpolated (`--env-file /dev/null`), so no secret is
// ever produced, and this script prints only offending port strings, never the config.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const LOOPBACK = "127.0.0.1";
const TLS_PROXY = { service: "proxy", profile: "tls", ports: new Set([80, 443]) };

/** The compose sets the repository ships; each is checked as Compose merges it. */
const REPO_SETS = [
  ["docker-compose.yml"],
  ["docker-compose.yml", "docker-compose.smoke.yml"],
  ["docker-compose.yml", "docker-compose.livecheck.yml"],
  ["docker-compose.yml", "docker-compose.livecheck.yml", "docker-compose.livecheck-tls.yml"],
  ["docker-compose.yml", "docker-compose.seal.yml"],
];

function parseArgs(argv) {
  let root = process.cwd();
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") root = resolve(argv[++i] ?? ".");
    else if (argv[i] === "-f") files.push(argv[++i] ?? "");
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  return { root, sets: files.length > 0 ? [files] : REPO_SETS };
}

function config(root, files) {
  const args = ["compose", "--project-directory", root, "--env-file", "/dev/null"];
  for (const f of files) args.push("-f", resolve(root, f));
  args.push("--profile", "*", "config", "--no-interpolate", "--format", "json");
  const res = spawnSync("docker", args, { encoding: "utf8" });
  if (res.error?.code === "ENOENT") {
    throw new Error(
      "docker CLI not found: AC14.5 reads `docker compose config` (no daemon needed)",
    );
  }
  if (res.status !== 0) {
    // Compose names the file and key on a parse error; it never interpolates here.
    throw new Error(`docker compose config failed for ${files.join(" + ")}: ${res.stderr.trim()}`);
  }
  return JSON.parse(res.stdout);
}

/** Splits on ":" outside `${...}`, so `127.0.0.1:${PORT:-3200}:3000` has three parts. */
function splitColons(text) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "$" && text[i + 1] === "{") depth++;
    else if (c === "}" && depth > 0) depth--;
    if (c === ":" && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);
  return parts;
}

/** `{ hostIp, target }` of one `ports:` entry, short or long syntax; hostIp "" means all interfaces. */
function binding(entry) {
  if (typeof entry === "object" && entry !== null) {
    return { hostIp: String(entry.host_ip ?? ""), target: Number(entry.target) };
  }
  const text = String(entry).replace(/\/(tcp|udp|sctp)$/, "");
  if (text.startsWith("[")) {
    const end = text.indexOf("]");
    const rest = splitColons(text.slice(end + 2));
    return { hostIp: text.slice(0, end + 1), target: Number(rest.at(-1)) };
  }
  const parts = splitColons(text);
  return { hostIp: parts.length === 3 ? (parts[0] ?? "") : "", target: Number(parts.at(-1)) };
}

function violations(project, label) {
  const out = [];
  for (const [name, svc] of Object.entries(project.services ?? {})) {
    if (svc.network_mode === "host") {
      out.push(`${label}: ${name}: network_mode host publishes every port`);
      continue;
    }
    const tlsProxy = name === TLS_PROXY.service && (svc.profiles ?? []).includes(TLS_PROXY.profile);
    for (const entry of svc.ports ?? []) {
      const { hostIp, target } = binding(entry);
      if (hostIp === LOOPBACK) continue;
      if (tlsProxy && TLS_PROXY.ports.has(target) && !hostIp.includes("${")) continue;
      const shown = typeof entry === "string" ? entry : JSON.stringify(entry);
      out.push(`${label}: ${name}: ${shown} is not bound to ${LOOPBACK}`);
    }
  }
  return out;
}

try {
  const { root, sets } = parseArgs(process.argv.slice(2));
  let published = 0;
  const problems = [];
  for (const files of sets) {
    const project = config(root, files);
    for (const svc of Object.values(project.services ?? {})) published += (svc.ports ?? []).length;
    problems.push(...violations(project, files.join(" + ")));
  }
  if (problems.length > 0) {
    for (const p of problems) console.error(`check-ports (AC14.5): ${p}`);
    process.exit(1);
  }
  console.log(`check-ports: ${published} published ports in ${sets.length} compose set(s) OK`);
} catch (err) {
  console.error(`check-ports: ${err.message}`);
  process.exit(1);
}
