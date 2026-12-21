// AC22.3, K4 (ADR-0015 §4, plan answer 8): `node scripts/secret-scan.mjs [--root <dir>]
// [--env-file <path>] [--no-docker]`. Two scans, and the report names only places and variables:
//   1. the age private key pattern in the tree under --root (repository, backups/, var/; not
//      node_modules or .git), the host environment, and, unless --no-docker, every container's
//      environment and file system and every volume (mounted read-only into a networkless tar);
//   2. inside each plain backup (backups/<stamp>, backups/ops/<stamp>,
//      var/restore-offsite/<stamp>: db.dump through
//      `pg_restore -f -`, *.tar.gz through `tar -xzO`, other files as they are), the key pattern
//      and the .env values of SECRET_NAMES that have at least 8 characters.
// The test PKI's leaf keys (ADR-0016 §9) are looked for in the same places: at their fixture path
// they are named "test fixture"; anywhere else, in a backup, an image or a volume, they are found.
// Exit 0 clean, 1 something found, 2 the scan itself failed. /Volumes and the keychain are out of
// scope (K4, E1).
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseDotenv } from "./livecheck-env.mjs";

const KEY = { label: "private key", re: /AGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58}/ };
const KEY_LENGTH = 74;
const SECRET_NAMES = [
  "POSTGRES_PASSWORD",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "SMTP_PASS",
  "ALERT_SMTP_PASS",
  "BACKUP_S3_SECRET_ACCESS_KEY",
  "SPENDGATE_ADMIN_PASSWORD",
  "HEARTBEAT_URL",
  // Review D-d: the live check's own Healthchecks address (.env.example marks it a secret).
  "LIVECHECK_HEARTBEAT_URL",
];
const MIN_VALUE_LENGTH = 8;
const SKIP_DIRS = new Set(["node_modules", ".git"]);
// Review 2(a): ops writes its own copies to backups/ops/<stamp>, beside the hand-taken ones.
const BACKUP_DIRS = ["backups", "backups/ops", "var/restore-offsite"];
// The Dockerfile's ops base: has tar, and is already on this machine after a build.
const TAR_IMAGE =
  "postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328";

// ADR-0016 §9 (decision 1c): the test PKI's two leaf keys are repository fixtures. They are
// recognised at that path only; anywhere else (a file, a backup, an image, a volume) is a finding.
const TEST_KEY_LABEL = "test signing key";
const TEST_KEY_DIR = "tests/fixtures/einvoice/signing";
const TEST_KEY_FILES = ["test-leaf-rsa.key", "test-leaf-ec.key"];
/** One base64 line of each key, read from this checkout (not --root); absent keys are skipped. */
const TEST_KEYS = TEST_KEY_FILES.map((f) => new URL(`../${TEST_KEY_DIR}/${f}`, import.meta.url))
  .filter((url) => existsSync(url))
  .map((url) => needle(TEST_KEY_LABEL, readFileSync(url, "utf8").split("\n")[1] ?? ""))
  .filter((n) => n.text.length >= 32);
const TEST_KEY_PATHS = new Set(TEST_KEY_FILES.map((f) => `${TEST_KEY_DIR}/${f}`));

/** Needles are compared on latin1 text, so every byte stays one character. */
function needle(label, value) {
  return { label, text: Buffer.from(value, "utf8").toString("latin1") };
}

/** The labels of the needles found in a byte stream; a chunk keeps the previous one's tail. */
function scanStream(stream, needles) {
  const tail = Math.max(...needles.map((n) => n.text?.length ?? KEY_LENGTH)) - 1;
  const found = new Set();
  let carry = "";
  return new Promise((resolve, reject) => {
    stream.on("data", (chunk) => {
      const text = carry + chunk.toString("latin1");
      for (const n of needles) {
        if (n.re ? n.re.test(text) : text.includes(n.text)) found.add(n.label);
      }
      carry = text.slice(-tail);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve(found));
  });
}

/** Streams a command's stdout through scanStream; a non-zero exit fails the scan. */
async function scanCommand(cmd, args, needles, env = process.env) {
  const child = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  // AC23B.7: stderr may quote a path; only its length is ever printed (names only, AC22.3).
  let stderrBytes = 0;
  child.stderr.on("data", (d) => {
    stderrBytes += d.length;
  });
  const exited = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  const found = await scanStream(child.stdout, needles);
  const code = await exited;
  if (code !== 0) throw new Error(`${cmd} ${args[0]} exited ${code}, stderr ${stderrBytes} bytes`);
  return found;
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(join(dir, entry.name));
    } else if (entry.isFile()) yield join(dir, entry.name);
  }
}

async function scanTree(root, report) {
  for (const file of walk(root)) {
    const path = relative(root, file);
    for (const label of await scanStream(createReadStream(file), [KEY, ...TEST_KEYS])) {
      if (label === TEST_KEY_LABEL && TEST_KEY_PATHS.has(path)) {
        console.log(`secret-scan: test fixture ${path}`);
      } else report(`${label} in file ${path}`);
    }
  }
  for (const [name, value] of Object.entries(process.env)) {
    if (value && KEY.re.test(value)) report(`private key in env ${name}`);
  }
}

function secretValues(envFile) {
  if (!existsSync(envFile)) {
    console.log(`secret-scan: no ${envFile}; backups are checked for the key pattern only`);
    return [];
  }
  const values = parseDotenv(readFileSync(envFile, "utf8"));
  return SECRET_NAMES.filter((name) => (values.get(name) ?? "").length >= MIN_VALUE_LENGTH).map(
    (name) => needle(name, values.get(name)),
  );
}

async function scanBackups(root, envFile, report) {
  const needles = [KEY, ...TEST_KEYS, ...secretValues(envFile)];
  let count = 0;
  for (const base of BACKUP_DIRS) {
    const dir = join(root, base);
    if (!existsSync(dir)) continue;
    for (const stamp of readdirSync(dir, { withFileTypes: true })) {
      if (!stamp.isDirectory() || BACKUP_DIRS.includes(join(base, stamp.name))) continue;
      count += 1;
      const found = new Set();
      for (const file of readdirSync(join(dir, stamp.name), { withFileTypes: true })) {
        if (!file.isFile()) continue;
        const path = join(dir, stamp.name, file.name);
        let labels;
        if (file.name === "db.dump")
          labels = await scanCommand("pg_restore", ["-f", "-", path], needles);
        else if (file.name.endsWith(".tar.gz"))
          labels = await scanCommand("tar", ["-xzOf", path], needles);
        else labels = await scanStream(createReadStream(path), needles);
        for (const label of labels) found.add(label);
      }
      for (const label of found) report(`${label} in backup ${stamp.name}`);
    }
  }
  return count;
}

function docker(args) {
  const res = spawnSync("docker", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`docker ${args[0]} exited ${res.status}`);
  return res.stdout;
}

async function scanDocker(report) {
  const ids = docker(["ps", "-aq"]).split("\n").filter(Boolean);
  if (ids.length > 0) {
    const containers = JSON.parse(docker(["inspect", ...ids]));
    for (const [i, c] of containers.entries()) {
      const name = String(c.Name ?? ids[i]).replace(/^\//, "");
      for (const line of c.Config?.Env ?? []) {
        const at = line.indexOf("=");
        if (KEY.re.test(line.slice(at + 1)))
          report(`private key in container ${name} env ${line.slice(0, at)}`);
      }
      for (const label of await scanCommand("docker", ["export", ids[i]], [KEY, ...TEST_KEYS])) {
        report(`${label} in container ${name} file system`);
      }
    }
  }
  const volumes = docker(["volume", "ls", "-q"]).split("\n").filter(Boolean);
  for (const volume of volumes) {
    const args = [
      "run",
      "--rm",
      "--network",
      "none",
      "-v",
      `${volume}:/v:ro`,
      "--entrypoint",
      "tar",
    ];
    const found = await scanCommand(
      "docker",
      [...args, TAR_IMAGE, "-cf", "-", "-C", "/v", "."],
      [KEY, ...TEST_KEYS],
    );
    for (const label of found) report(`${label} in volume ${volume}`);
  }
  return { containers: ids.length, volumes: volumes.length };
}

async function main(argv) {
  const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
  const root = opt("--root", ".");
  const envFile = opt("--env-file", join(root, ".env"));
  const findings = [];
  const report = (line) => {
    findings.push(line);
    console.log(`secret-scan: ${line}`);
  };
  await scanTree(root, report);
  const backups = await scanBackups(root, envFile, report);
  const seen = argv.includes("--no-docker") ? null : await scanDocker(report);
  const scope = seen
    ? `, ${seen.containers} containers, ${seen.volumes} volumes`
    : ", docker skipped";
  if (findings.length > 0) {
    console.log(`secret-scan: FOUND ${findings.length} (${backups} backups${scope})`);
    process.exitCode = 1;
  } else console.log(`secret-scan: OK (${backups} backups${scope})`);
}

main(process.argv.slice(2)).catch((err) => {
  console.error(`secret-scan: ${err.message}`);
  process.exitCode = 2;
});
