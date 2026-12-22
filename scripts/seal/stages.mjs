// Slice 24 seal drill: the stages (AC24.1–AC24.5). Each one builds what it needs from the archive,
// so a stage can run alone; the shared steps run once. Only the AC24.1 measurements read the
// restored and the upgraded database; everything that writes runs on a TEMPLATE copy of them.
import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { BACKUP, configDigest, copyArchive, renameImage, verifyArchive } from "./archive.mjs";
import { mask } from "./guard.mjs";
import { refusalProblems, restoreProblems } from "./judge.mjs";
import {
  NET_HOST,
  NET_INTERNAL,
  PG,
  POSTGRES_IMAGE,
  REPO,
  RUN_LABEL,
  V2,
  V2_IMAGE,
} from "./names.mjs";
import { assertPortsFree } from "./ports.mjs";
import { STATE_FORMAT } from "./rules.mjs";

const V2_COMMIT = "565100de994d482b7b6dc5a829a92581dea1aa93";
/** The image that was loaded in experiment 1; the digest is the same in every docker store. */
const V2_CONFIG = "391eaf76df5e76ea89955ba1076071f69581cfb1439fc9c348bca7b4b287e869";
const RESTORED = "spendgate_restore_drill";
const UPGRADED = "spendgate_seal_up";
const SERVER = "postgres://spendgate@127.0.0.1:15432";
const RESTORED_FILES = "var/storage/restore_drill";
const WAIT_MS = 90_000;
const HEALTHZ =
  "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))";

const labels = (service) => [
  ...["--label", `com.docker.compose.project=${RUN_LABEL}`],
  ...["--label", `com.docker.compose.service=${service}`],
];

/** Every part ends before a failure is reported: cleanup must not race a running command. */
async function together(...steps) {
  const results = await Promise.allSettled(steps.map((step) => step()));
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}

function createSteps(name, guard, archive, say) {
  const { places } = guard;
  const password = randomBytes(24).toString("hex");
  const evidence = join(places.evidence, `${name}-${guard.runId}`);
  mkdirSync(evidence, { recursive: true });
  const url = (db) => `${SERVER}/${db}`;

  const steps = {};
  /** A step that runs once, however many stages or steps ask for it. */
  const once = (key, run) => {
    let result;
    steps[key] = () => {
      result ??= run();
      return result;
    };
  };

  /** Keeps masked output in kanit/; a problem names the file. */
  function record(label, text) {
    writeFileSync(join(evidence, `${label}.log`), mask(text));
  }
  function pass(label, problems) {
    if (problems.length > 0) {
      throw new Error(`${label}: ${problems.join("; ")} (${join(evidence, `${label}.log`)})`);
    }
    say(`OK ${label}`);
  }

  /** One tool with its output recorded. `db` is DATABASE_URL, `test` is TEST_DATABASE_URL. */
  async function tool(
    label,
    cwd,
    command,
    { db = RESTORED, test = "spendgate_seal_gate_test" } = {},
  ) {
    const [file, ...args] = command;
    const started = Date.now();
    const values = {
      ...{ PGPASSWORD: password, PG_BASE_URL: SERVER },
      ...{ DATABASE_URL: url(db), TEST_DATABASE_URL: url(test) },
    };
    const res = await guard.tool(file, args, { values, cwd, check: false });
    const seconds = Math.round((Date.now() - started) / 1000);
    const text = `${res.stdout}\n${res.stderr}`;
    record(label, `$ ${command.join(" ")}\nçıkış ${res.code}, ${seconds} sn\n${text}`);
    if (res.code !== 0) {
      throw new Error(`${label} çıkış ${res.code} (${join(evidence, `${label}.log`)})`);
    }
    return { ...res, text };
  }

  /** One value or one column, never written to the evidence. */
  async function query(db, sql) {
    const values = {
      ...{ PGPASSWORD: password, PG_BASE_URL: SERVER },
      ...{ DATABASE_URL: url(db), TEST_DATABASE_URL: url("spendgate_seal_gate_test") },
    };
    const args = [url(db), "-X", "-v", "ON_ERROR_STOP=1", "-At", "-c", sql];
    const res = await guard.tool("psql", args, { values, cwd: places.root, check: false });
    return res.code === 0 ? res.stdout.trim() : null;
  }

  const copyDatabase = (from, to) =>
    tool(`createdb-${to}`, places.root, [
      ...["createdb", `--maintenance-db=${url("postgres")}`, `--template=${from}`, to],
    ]);

  async function until(what, probe) {
    const deadline = Date.now() + WAIT_MS;
    while (!(await probe())) {
      if (Date.now() > deadline) throw new Error(`${what}: ${WAIT_MS / 1000} sn içinde olmadı`);
      await sleep(500);
    }
  }

  once("source", async () => {
    say(`arşiv başta: ${await verifyArchive(archive)}`);
    await assertPortsFree();
    return copyArchive(archive, places);
  });

  once("v2", async () => {
    const clone = ["git", "clone", "--quiet", "--no-hardlinks", REPO, places.v2];
    await tool("v2-clone", places.root, clone);
    await tool("v2-checkout", places.v2, ["git", "checkout", "--quiet", "v2.0.0"]);
    const head = (await tool("v2-head", places.v2, ["git", "rev-parse", "HEAD"])).stdout.trim();
    if (head !== V2_COMMIT) throw new Error(`v2.0.0 etiketi ${head}, beklenen ${V2_COMMIT}`);
    await tool("v2-npm-ci", places.v2, ["npm", "ci"]);
  });

  once("v3", async () => {
    const clone = ["git", "clone", "--quiet", "--no-hardlinks", REPO, places.v3];
    await tool("v3-clone", places.root, clone);
    const head = (await tool("v3-head", places.v3, ["git", "rev-parse", "HEAD"])).stdout.trim();
    say(`koşulan commit: ${head}`);
    // The running drill must be the committed one, or the report would name the wrong commit.
    const files = ["../seal-drill.mjs", ...readdirSync(join(REPO, "scripts/seal"))];
    for (const file of files) {
      const path = join("scripts/seal", file);
      const [mine, theirs] = [REPO, places.v3].map((root) => readFileSync(join(root, path)));
      if (!mine.equals(theirs)) throw new Error(`commit'lenmemiş betik: ${path}`);
    }
    await tool("v3-npm-ci", places.v3, ["npm", "ci"]);
  });

  once("postgres", async () => {
    await guard.docker(["network", "create", "--internal", NET_INTERNAL]);
    await guard.docker(["network", "create", NET_HOST]);
    const run = ["run", "--detach", "--pull", "never", "--name", PG, ...labels("pg")];
    run.push("--network", NET_HOST, "--publish", "127.0.0.1:15432:5432");
    run.push("--env", "POSTGRES_USER=spendgate", "--env", "POSTGRES_PASSWORD", POSTGRES_IMAGE);
    await guard.docker(run, { secrets: { POSTGRES_PASSWORD: password } });
    await guard.docker(["network", "connect", "--alias", "pg", NET_INTERNAL, PG]);
    await until("postgres", async () => (await query("postgres", "SELECT 1")) === "1");
  });

  /** AC24.1 step 1: v2.0.0's own drill script restores and verifies the backup. */
  once("restored", async () => {
    const { backup } = await steps.source();
    await together(steps.v2, steps.postgres);
    const restore = ["bash", "scripts/restore-drill.sh", "--from", backup];
    const { stdout } = await tool("v2-restore", places.v2, restore);
    pass("v2-restore", restoreProblems(stdout));
    const bodies = (await query(RESTORED, "SELECT body FROM outbox_messages")) ?? "";
    guard.tokens.push(...[...bodies.matchAll(/\/approve\/([\w-]+)/g)].map(([, token]) => token));
    if (guard.tokens.length !== 4) throw new Error(`${guard.tokens.length} token, beklenen 4`);
  });

  /** The archived image under the drill's name; its config digest is the archive's (experiment 1). */
  once("image", async () => {
    const { image } = await steps.source();
    const folders = ["imaj", "imaj-yuklenen"].map((folder) => join(places.root, folder));
    for (const folder of folders) mkdirSync(folder);
    const [unpacked, saved] = folders;
    await tool("imaj-ac", places.root, ["tar", "-xzf", image, "-C", unpacked]);
    renameImage(unpacked);
    const renamed = join(places.root, "v2.tar");
    const pack = ["tar", "--no-mac-metadata", "-cf", renamed, "-C", unpacked];
    await tool("imaj-paketle", places.root, [...pack, ...readdirSync(unpacked)]);
    await guard.docker(["load", "--input", renamed]);
    const copy = join(places.root, "v2-yuklenen.tar");
    await guard.docker(["image", "save", "--output", copy, V2_IMAGE]);
    await tool("imaj-yuklenen-ac", places.root, ["tar", "-xzf", copy, "-C", saved]);
    const digests = [configDigest(unpacked), configDigest(saved)];
    if (digests.some((digest) => digest !== V2_CONFIG)) {
      throw new Error(`v2 imajının config özeti ${digests.join(", ")}, beklenen ${V2_CONFIG}`);
    }
    say(`OK imaj: ${V2_IMAGE}, config ${V2_CONFIG.slice(0, 12)}`);
  });

  /** AC24.1 steps 2 and 3: v3's migrations on a copy, then the comparison with the v2 manifest. */
  once("upgraded", async () => {
    await together(steps.restored, steps.v3);
    await copyDatabase(RESTORED, UPGRADED);
    const on = { db: UPGRADED };
    await tool("v3-db-migrate", places.v3, ["npm", "run", "--silent", "db:migrate"], on);
    await tool("v3-db-check", places.v3, ["npm", "run", "--silent", "db:check"], on);
    const applied = await query(UPGRADED, "SELECT count(*) FROM drizzle.__drizzle_migrations");
    pass("v3-db-check", applied === "32" ? [] : [`${applied} migration, beklenen 32`]);
    const { stdout } = await v3Data("carried", UPGRADED, [
      ...[join(places.source, BACKUP, "manifest.json"), join(places.v2, RESTORED_FILES)],
    ]);
    say(`OK AC24.1 taşınan veri: ${stdout.trim()}`);
  });

  const v3Data = (command, db, args) =>
    tool(
      `v3-data-${command}`,
      places.v3,
      ["npx", "tsx", "scripts/seal/v3-data.ts", command, ...args],
      {
        db,
      },
    );

  /** The archived image on one database: the same line for AC24.4 and AC24.5. */
  async function startV2(db) {
    const run = ["run", "--detach", "--pull", "never", "--name", V2, ...labels("v2")];
    run.push("--network", NET_INTERNAL);
    for (const value of [
      ...["WORKER_ENABLED=false", "SMTP_HOST=smtp.invalid", "APP_ORIGIN=http://localhost:3000"],
      ...["ANTHROPIC_API_KEY=seal-placeholder", "ANTHROPIC_MODEL=seal-placeholder"],
      ...[`DATABASE_URL=postgres://spendgate@pg:5432/${db}`, "PGPASSWORD"],
    ]) {
      run.push("--env", value);
    }
    await guard.docker([...run, V2_IMAGE], { secrets: { PGPASSWORD: password } });
  }
  const v2State = async () =>
    (await guard.docker(["container", "inspect", "--format", STATE_FORMAT, V2])).stdout.trim();
  async function stopV2(label) {
    const { stdout, stderr } = await guard.docker(["container", "logs", V2]);
    const state = await v2State();
    record(label, `durum: ${state}\n${stdout}\n${stderr}`);
    await guard.docker(["container", "rm", "--force", "--volumes", V2]);
    return { state, logs: `${stdout}\n${stderr}` };
  }

  return {
    ...{ steps, places, say, tool, copyDatabase, v3Data, pass, record, together },
    ...{ startV2, v2State, stopV2, until },
    v2Healthy: async () =>
      (await guard.docker(["exec", V2, "node", "-e", HEALTHZ], { check: false })).code === 0,
    verifyRestored: (label) =>
      tool(label, places.v2, [
        ...["npx", "tsx", "src/db/backup-manifest.ts", "verify"],
        ...[join(places.source, BACKUP, "manifest.json"), url(RESTORED), RESTORED_FILES],
      ]),
  };
}

/** AC24.1 step 1 and AC24.5: the backup restores, and the archived image opens it. */
async function v2({ steps, together, startV2, v2State, v2Healthy, stopV2, until, ...run }) {
  await together(steps.restored, steps.image);
  await startV2(RESTORED);
  await until("v2 /healthz", async () => {
    if (!(await v2State()).startsWith("running")) {
      const { state } = await stopV2("v2-imaj-v2-sema");
      throw new Error(`v2 imajı kendi şemasında durdu (${state})`);
    }
    return v2Healthy();
  });
  const { state } = await stopV2("v2-imaj-v2-sema");
  run.pass("v2-imaj-v2-sema", state === "running 0" ? [] : [`durum ${state}`]);
  run.say("OK AC24.5 v2 imajı v2 verisinde: kapı geçti, /healthz 200");
  await run.verifyRestored("v2-manifest-acilistan-sonra");
  run.say("OK AC24.5 manifest açılıştan sonra yeniden doğrulandı");
}

/** AC24.1 steps 2–3 and AC24.4: v3 carries the data over, and the old image refuses it. */
async function upgrade({ steps, together, startV2, v2State, stopV2, until, ...run }) {
  await together(steps.upgraded, steps.image);
  await startV2(UPGRADED);
  await until("v2 imajının durması", async () => !(await v2State()).startsWith("running"));
  run.pass("v2-imaj-v3-sema", refusalProblems(await stopV2("v2-imaj-v3-sema")));
  run.say("OK AC24.4 v2 imajı v3 şemasında: çıkış 1, 14 bilinmeyen migration");
}

const STAGES = { v2, upgrade };
export const WRITTEN = Object.keys(STAGES);

/** One stage; the original archive is verified again at the end, also after a failure. */
export async function runStage(name, guard, archive, say) {
  const problems = [];
  try {
    await STAGES[name](createSteps(name, guard, archive, say));
  } catch (err) {
    problems.push(err.message);
  }
  try {
    say(`arşiv sonda: ${await verifyArchive(archive)}`);
  } catch (err) {
    problems.push(err.message);
  }
  if (problems.length > 0) throw new Error([...new Set(problems)].join("\n"));
}
