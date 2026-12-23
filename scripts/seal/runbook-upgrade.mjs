// Slice 24 seal drill, RUNBOOK runs A and B (AC24.5): the same upgrade and rollback blocks from two
// starting points. A is production's own commit, whose schema v3 does not change: path a, and what
// was written after the upgrade stays. B is v2.0.0 with the archived backup: path b, back to the
// backup the upgrade took, and what was written after it is lost.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import * as api from "./api.mjs";
import { BACKUP } from "./archive.mjs";
import { PRODUCTION_COMMIT, V2_COMMIT } from "./names.mjs";
import { SERVER } from "./stack.mjs";

/** The accounts tests/restore-drill-fixture.test.ts left in the archived backup. */
const V2_FINANCE = { email: "finance@test.local", password: "finance-pass-123" };
const INVOICE = "tests/fixtures/einvoice/temel-satis.xml";
const COUNTS = `SELECT (SELECT count(*) FROM documents) || ' ' ||
  (SELECT count(*) FROM audit_events) || ' ' || (SELECT count(*) FROM admin_events)`;
const OID = "SELECT oid FROM pg_database WHERE datname = 'spendgate'";
const NEW_IN_V3 = 14;

const equal = (what, actual, expected) => {
  const [a, b] = [actual, expected].map((value) => JSON.stringify(value));
  if (a === undefined || a !== b) throw new Error(`${what}: ${a}, beklenen ${b}`);
};

/** "Ortak başlangıç" to Y7. `beforeLast` runs between the new .env and Y7. */
async function upgrade(run, stack, password, { first, added, beforeLast = async () => {} }) {
  await run.section("yükseltme", async () => {
    await run.block("O1", { typed: { PGPASSWORD: password } });
    await run.block("YT");
    await stack.tagRelease(run);
    if (first) await run.block("Y0");
    const { stdout } = await run.block("Y1");
    equal(`${run.name} yeni migration`, stdout.split("\n").filter(Boolean).length, added);
    await run.block("Y2", { code: 1 }); // no TLS name in this .env
    for (const id of ["Y3", "Y4", "Y5", "Y6"]) await run.block(id);
    stack.upgradeEnv();
    await beforeLast();
    await run.block("Y7");
    await run.block("Z1");
  });
}

export async function runA(run, stack, { guard, places, password, say }) {
  await stack.prepareClone(run, PRODUCTION_COMMIT);
  stack.installEnv();
  await stack.compose(["build"]);
  await stack.compose(["up", "-d"]);
  await stack.compose(["run", "--rm", "seed"]);
  await stack.ready();
  let finance = await api.login(stack.finance);
  const before = { Önce: await api.addDepartment(finance, "Önce") };
  const operator = await api.addOperator(finance);
  guard.secrets.push(operator.password);
  await api.setEnvelope(finance, before.Önce, "2026-11");
  const image = await stack.imageOfApi();
  const oid = await stack.query(OID);

  await upgrade(run, stack, password, { first: true, added: 0 });
  equal("A yeni imaj", (await stack.imageOfApi()) !== image, true);
  finance = await api.login(stack.finance);
  const after = { ...before, Sonra: await api.addDepartment(finance, "Sonra") };
  const bytes = readFileSync(join(places.install, INVOICE));
  const uploaded = await api.uploadXml(await api.login(operator), before.Önce, bytes);
  const written = { counts: await stack.query(COUNTS), files: stack.storeDigests() };
  const digest = createHash("sha256").update(bytes).digest("hex");
  equal("A yüklenen dosya depoda", Object.values(written.files), [digest]);

  await run.section("geri dönüş, yol a", async () => {
    await run.block("O1", { typed: { PGPASSWORD: password } });
    await run.block("G1");
    await run.block("G2");
    const { stdout, stderr } = await run.block("G3");
    equal("A yol", `${stdout}${stderr}`.includes("database matches the journal"), true);
    await run.block("G5");
    await run.block("Z1");
  });
  await stack.ready();
  equal("A satır sayıları", await stack.query(COUNTS), written.counts);
  equal("A dosyalar", stack.storeDigests(), written.files);
  equal("A veritabanı", await stack.query(OID), oid);
  equal("A imaj", await stack.imageOfApi(), image);
  const cookie = await api.login(operator);
  equal("A belge", await api.readDocument(cookie, uploaded.id), uploaded);
  const names = await api.departments(cookie);
  equal("A departmanlar", { Önce: names.Önce, Sonra: names.Sonra }, after);
  say(`OK A eski kod ve imaj, aynı veritabanı (oid ${oid}); sonradan yazılan kayıt kaldı`);
  say(`OK A documents/audit_events/admin_events ${written.counts}; dosya ${digest.slice(0, 12)}`);
  run.finish();
}

/** The archived backup as the data of a running v2.0.0 installation. */
async function prepareV2(run, stack, { places, steps, password, collectTokens, say }) {
  await steps.image();
  await stack.prepareClone(run, "v2.0.0");
  stack.v2Env();
  await stack.compose(["up", "-d", "postgres"]);
  await stack.until("postgres", async () => (await stack.query("SELECT 1")) === "1", 90);
  const archive = join(places.source, BACKUP);
  const options = { values: { ...stack.values, PGPASSWORD: password }, cwd: places.install };
  const flags = ["--no-owner", "--no-acl", "--exit-on-error", `--dbname=${SERVER}/spendgate`];
  await run.tool("pg_restore", [...flags, join(archive, "db.dump")], options);
  mkdirSync(join(places.install, "var/compose/storage"), { recursive: true });
  const files = join(archive, "files.tar.gz");
  await run.tool("tar", ["-xzf", files, "-C", "var/compose/storage"], options);
  writeFileSync(join(places.install, "var/compose/commit.txt"), `${V2_COMMIT}\n`);
  collectTokens((await stack.query("SELECT body FROM outbox_messages")) ?? "");
  await stack.compose(["up", "-d", "--no-build"]);
  await stack.ready();
  // The archived approval is past its 72 hours: the worker closes it and must mail nobody.
  const open = "SELECT count(*) FROM documents WHERE status = 'RESERVED'";
  await stack.until("işçinin etkisi", async () => (await stack.query(open)) === "0");
  const closed = `SELECT count(*) FROM outbox_messages
    WHERE last_error = 'TOKEN_INACTIVE' AND next_attempt_at IS NULL AND sent_at IS NULL`;
  await stack.until("kapanan outbox", async () => (await stack.query(closed)) === "4");
  equal("B e-posta", await api.mailCount(), 0);
  say("OK B v2 yığını arşiv verisiyle açık: RESERVED EXPIRED oldu, 4 outbox kapandı, 0 e-posta");
}

/** G4 is left half done before the names change, really, and after it, by moving the folders back. */
async function interruptedG4(run, places, say) {
  const at = (name) => join(places.install, "var/compose", name);
  const answer = async (...expected) => {
    const seen = (await run.block("G4A")).stdout.trim().split("\n");
    equal("B G4A", seen, expected);
  };
  // A broken archive in the backup's place: G4 stops after createdb, pg_restore and mkdir.
  const pointer = readFileSync(at("yedek-onceki.txt"), "utf8");
  const broken = join(places.install, "backups/yarim");
  mkdirSync(broken);
  for (const file of ["db.dump", "manifest.json"]) {
    copyFileSync(resolve(places.install, pointer.trim(), file), join(broken, file));
  }
  writeFileSync(join(broken, "files.tar.gz"), "yarim");
  const digest = createHash("sha256").update("yarim").digest("hex");
  writeFileSync(join(broken, "SHA256SUMS"), `${digest}  files.tar.gz\n`);
  writeFileSync(at("yedek-onceki.txt"), "backups/yarim\n");
  await run.block("G4", { code: 1 });
  await answer("spendgate_geri", "var/compose/storage", "var/compose/storage_geri");
  writeFileSync(at("yedek-onceki.txt"), pointer);
  await run.block("G4B");
  await run.block("G4");
  // As if the first mv had failed: the names have changed, the folders have not.
  renameSync(at("storage"), at("storage_geri"));
  renameSync(at("storage_yukseltilmis"), at("storage"));
  await answer("spendgate_yukseltilmis", "var/compose/storage", "var/compose/storage_geri");
  await run.block("G4C");
  say("OK B G4 yarıda kaldı ve iki durumdan da RUNBOOK adımıyla toparlandı");
}

export async function runB(run, stack, context) {
  const { places, password, say } = context;
  await prepareV2(run, stack, context);
  const image = await stack.imageOfApi();
  const never = async () => {
    await run.extra("hic-olusmamis-ops", "docker compose stop api ops");
    say("OK B `docker compose stop` hiç oluşmamış ops konteynerinde 0 döndü");
  };
  await upgrade(run, stack, password, { first: false, added: NEW_IN_V3, beforeLast: never });
  const name = "Yükseltmeden sonra";
  await api.addDepartment(await api.login(V2_FINANCE), name);
  equal("B sonradan yazılan", name in (await api.departments(await api.login(V2_FINANCE))), true);
  // Mailpit counts from its own start and is replaced with the version: each one is asked.
  equal("B e-posta v3'te", await api.mailCount(), 0);

  await run.section("geri dönüş, yol b", async () => {
    await run.block("O1", { typed: { PGPASSWORD: password } });
    await run.block("G1");
    await run.block("G2");
    const { stdout, stderr } = await run.block("G3", { code: 1 });
    equal("B yol", `${stdout}${stderr}`.includes("unknown in database"), true);
    await interruptedG4(run, places, say);
    await run.block("G5");
    await run.block("Z1");
  });
  await stack.ready();
  equal("B imaj", await stack.imageOfApi(), image);
  equal("B kayıt", name in (await api.departments(await api.login(V2_FINANCE))), false);
  const backup = readFileSync(join(places.install, "var/compose/yedek-onceki.txt"), "utf8").trim();
  const verify = ["tsx", "src/db/backup-manifest.ts", "verify", join(backup, "manifest.json")];
  const target = [`${SERVER}/spendgate`, "var/compose/storage"];
  const options = { values: stack.values, cwd: places.install };
  await run.tool("npx", [...verify, ...target], options);
  equal("B e-posta sonda", await api.mailCount(), 0);
  say("OK B v2 yükseltme öncesi yedekle 0 farkla açık; sonradan yazılan kayıt yok");
  run.finish();
}
