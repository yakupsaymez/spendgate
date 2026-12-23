// Slice 24 seal drill: the compose stack of the RUNBOOK runs, for what the drill itself does around
// the RUNBOOK's commands: preparing an installation, waiting, and measuring.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { healthy } from "./api.mjs";
import { envGroups, envOf, writeEnv } from "./layers.mjs";
import { REPO } from "./names.mjs";
import { cleanInstall } from "./root.mjs";

export const SERVER = "postgres://spendgate@127.0.0.1:15433";
const PORTS = {
  ...{ SPENDGATE_HTTP_PORT: "13200", SPENDGATE_PG_PORT: "15433", SPENDGATE_MAILPIT_PORT: "18125" },
};
const BUCKET = "local/spendgate-smoke";
/** Placeholders of docker-compose.smoke.yml; the reader's are typed into the RUNBOOK's blocks. */
const WRITER = ["smoke-writer", "smoke-writer-placeholder"];
export const READER = ["smoke-reader", "smoke-reader-placeholder"];
export const S3 = {
  ...{ BACKUP_S3_ENDPOINT: "http://minio:9000", BACKUP_S3_REGION: "us-east-1" },
  ...{ BACKUP_S3_BUCKET: "spendgate-smoke" },
  ...{ BACKUP_S3_ACCESS_KEY_ID: WRITER[0], BACKUP_S3_SECRET_ACCESS_KEY: WRITER[1] },
};
const V2_NAMES = [
  ...["POSTGRES_PASSWORD", "SPENDGATE_ADMIN_EMAIL", "SPENDGATE_ADMIN_PASSWORD"],
  ...["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"],
];

export function createStack({ guard, password, say }, runbook, home) {
  const { places } = guard;
  const finance = { email: "finance@seal.local", password: randomBytes(18).toString("hex") };
  guard.secrets.push(finance.password);
  /** What a person would write into .env, by name; which names is read from the RUNBOOK. */
  const answers = {
    ...{ POSTGRES_PASSWORD: password, COMPANY_TAX_ID: "1234567890" },
    ...{ SPENDGATE_ADMIN_EMAIL: finance.email, SPENDGATE_ADMIN_PASSWORD: finance.password },
    ...{ ANTHROPIC_API_KEY: "seal-placeholder", ANTHROPIC_MODEL: "seal-placeholder" },
  };
  const values = {
    ...{ PGPASSWORD: password, PG_BASE_URL: SERVER, DATABASE_URL: `${SERVER}/spendgate` },
    TEST_DATABASE_URL: `${SERVER}/spendgate_hedefsiz_test`,
  };
  let env = {};

  function setEnv(next) {
    env = next;
    writeEnv(places, guard.runId, env);
  }
  const listed = (heading, more) => envOf(envGroups(runbook, heading), { ...answers, ...more });

  const compose = (args, options) => guard.docker(["compose", ...args], options);

  async function until(what, probe, seconds = 120) {
    const deadline = Date.now() + seconds * 1000;
    for (;;) {
      const found = await probe();
      if (found) return found;
      if (Date.now() > deadline) throw new Error(`${what}: ${seconds} sn içinde olmadı`);
      await sleep(1_000);
    }
  }

  async function query(sql, db = "spendgate") {
    const args = [`${SERVER}/${db}`, "-X", "-v", "ON_ERROR_STOP=1", "-At", "-c", sql];
    const res = await guard.tool("psql", args, { values, cwd: places.root, check: false });
    return res.code === 0 ? res.stdout.trim() : null;
  }

  /** A JSON file ops keeps in its volume, or null while it is not there. */
  async function opsFile(name) {
    const args = ["exec", "-T", "ops", "cat", `/app/var/ops/${name}`];
    const { code, stdout } = await compose(args, { check: false });
    try {
      return code === 0 ? JSON.parse(stdout) : null;
    } catch {
      return null; // read while it was being written
    }
  }

  /** The first run of ops: a fresh installation backs up and uploads at once. */
  const firstBackup = () =>
    until(
      "ops koşusu",
      async () => {
        const run = await opsFile("run.json");
        if (run?.status === "failed" || run?.status === "config_error") {
          throw new Error(`ops koşusu ${run.status}: ${run.reason ?? run.missing}`);
        }
        return run?.status === "ok" && run.versionId ? run : null;
      },
      240,
    );

  /** MinIO with the bucket, retention and users that scripts/smoke-offsite.mjs makes. */
  async function startMinio() {
    await compose(["--profile", "setup", "up", "-d", "minio"]);
    const mc = (args, options) =>
      compose(["--profile", "setup", "run", "--rm", "-T", "--no-deps", "mc", ...args], options);
    await until("MinIO", async () => (await mc(["ls", "local"], { check: false })).code === 0, 60);
    await mc(["mb", "--with-lock", BUCKET]);
    await mc(["retention", "set", "--default", "GOVERNANCE", "1d", BUCKET]);
    for (const [user, secret] of [WRITER, READER]) {
      const policy = `/policies/${user.replace("smoke-", "")}-policy.json`;
      await mc(["admin", "policy", "create", "local", user, policy]);
      await mc(["admin", "user", "add", "local", user, secret]);
      await mc(["admin", "policy", "attach", "local", user, "--user", user]);
    }
  }

  /** sha256 by path of every file in the store. */
  function storeDigests() {
    const folder = join(places.install, "var/compose/storage");
    const files = readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
    return Object.fromEntries(
      files.map((file) => {
        const digest = createHash("sha256").update(readFileSync(file)).digest("hex");
        return [relative(folder, file), digest];
      }),
    );
  }

  /** `down -v`, then the same names again by hand: v2's compose file does not know every volume. */
  async function clear() {
    if (existsSync(places.envFile) && existsSync(places.layer)) {
      await compose(["--profile", "tls", "--profile", "setup", "down", "-v", "--remove-orphans"]);
    }
    const problems = await guard.removeOwned({ keepImages: true });
    if (problems.length > 0) throw new Error(problems.join("; "));
    cleanInstall(home);
  }

  return {
    ...{ finance, values, answers, compose, until, query, opsFile, firstBackup, startMinio },
    ...{ storeDigests, clear },
    currentEnv: () => env,
    /** The names the RUNBOOK lists for an installation, and the drill's ports. */
    installEnv: (more = {}) => setEnv({ ...listed("Kurulumun zorunlu adları", more), ...PORTS }),
    /** v2.0.0's .env: what its own compose file reads. */
    v2Env: () => setEnv({ ...Object.fromEntries(V2_NAMES.map((n) => [n, answers[n]])), ...PORTS }),
    /** What the RUNBOOK tells an upgrade to add. */
    upgradeEnv: () => setEnv({ ...env, ...listed("v3.0.0'ın yeni zorunlu adları") }),
    addEnv: (more) => setEnv({ ...env, ...more }),
    ready: () => until("/healthz", healthy),
    imageOfApi: async () => {
      const args = ["container", "inspect", "--format", "{{.Image}}", "spendgate-seal-api-1"];
      return (await guard.docker(args)).stdout.trim();
    },
    /** A clone made by the drill, not by RUNBOOK K2, at `ref`. */
    async prepareClone(run, ref) {
      const clone = ["clone", "--quiet", "--no-hardlinks", REPO, places.install];
      await guard.tool("git", clone, { values, cwd: places.root });
      await run.followHead(); // the first HEAD is the commit under test
      await guard.tool("git", ["checkout", "--quiet", ref], { values, cwd: places.install });
      await run.followHead();
      if (existsSync(join(places.install, "var/compose/commit.txt"))) {
        throw new Error("hazırlanan kurulumda commit.txt var");
      }
      say(`${run.name}: kurulum ${ref.slice(0, 7)} hazırlanıyor`);
    },
    /**
     * The tag exists in kurulum/ only, never in the real repository. It is on the commit under test,
     * whatever is checked out. After the merge the clone already has it: then it must be there too.
     */
    async tagRelease(run) {
      const commit = run.release();
      const git = async (...args) =>
        guard.tool("git", args, { values, cwd: places.install, check: false });
      const made = await git("tag", "v3.0.0", commit);
      if (made.code !== 0 && !made.stderr.includes("already exists")) {
        throw new Error(`v3.0.0 etiketi konamadı: ${made.stderr.trim()}`);
      }
      const at = (await git("rev-parse", "v3.0.0^{commit}")).stdout.trim();
      if (at !== commit) throw new Error(`v3.0.0 etiketi ${at}, denenen commit ${commit}`);
      const how = made.code === 0 ? "yalnız kurulum/ klonunda" : "depoda zaten var";
      say(`${run.name}: v3.0.0 etiketi ${how}, ${commit.slice(0, 7)}`);
    },
  };
}
