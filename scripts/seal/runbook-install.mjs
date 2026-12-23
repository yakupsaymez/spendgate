// Slice 24 seal drill, RUNBOOK run K (AC24.6): an empty machine. Installation, the everyday
// commands, TLS, and the way back from the off-site backup, which ops uploads to the drill's MinIO.
// The person's part (writing .env, copying the key into a password manager) is done here in code.
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { addDepartment, login } from "./api.mjs";
import { PRODUCTION_COMMIT, REPO } from "./names.mjs";
import { READER, S3 } from "./stack.mjs";

const ROOT_CERT = "/data/caddy/pki/authorities/local/root.crt";
const AFTER_BACKUP = "Dış yedekten sonra";
const DEPARTMENTS = `SELECT count(*) FROM departments WHERE name = '${AFTER_BACKUP}'`;
const DATED = "SELECT datname FROM pg_database WHERE datname ~ '^spendgate_yukseltilmis_[0-9]+$'";

/** A missing value never equals another missing one: a misspelt field must not pass. */
const equal = (what, actual, expected) => {
  if (actual === undefined || actual !== expected) {
    throw new Error(`K ${what}: ${actual}, beklenen ${expected}`);
  }
};

/** The identity file the RUNBOOK block just made in the shell's temporary folder. */
function readIdentity(temp) {
  const files = readdirSync(temp).map((folder) => join(temp, folder, "identity.txt"));
  const [file] = files.filter((path) => existsSync(path));
  const identity = /^AGE-SECRET-KEY-1\w+$/m.exec(readFileSync(file ?? "", "utf8"))?.[0];
  if (!identity) throw new Error("K N1: age-keygen X25519 kimliği üretmedi");
  return identity;
}

/** K1–K4 in one terminal, as on a new machine; gives the age identity made on the way. */
async function install(run, stack, places, password) {
  let identity = "";
  const steps = async () => {
    await run.block("K1", { typed: { DEPO_ADRESI: `file://${REPO}`, KLASOR: "kurulum" } });
    await run.block("K2");
    await stack.tagRelease(run);
    await run.block("K3");
    equal("node_modules", existsSync(join(places.install, "node_modules")), false);
    const { stdout, stderr } = await run.block("N1");
    identity = readIdentity(places.temp);
    const recipient = /Public key: (age1\w+)/.exec(`${stdout}\n${stderr}`)?.[1];
    equal("X25519 alıcısı", recipient?.startsWith("age1pq"), false);
    equal("kimlik silindi", (await run.block("R6")).stdout.trim(), "identity removed");
    stack.installEnv({ ...S3, BACKUP_AGE_RECIPIENT: recipient });
    await stack.startMinio();
    await run.block("O1", { typed: { PGPASSWORD: password } });
    await run.block("K4");
    await run.block("Z1");
  };
  await run.section("kurulum", steps, { fromRoot: true });
  return identity;
}

async function everyday(run, password) {
  await run.section("günlük komutlar", async () => {
    await run.inline("temel");
    for (const id of ["S1", "S2", "S3", "S4"]) await run.block(id);
    await run.block("O1", { typed: { PGPASSWORD: password } });
    await run.block("S5");
    await run.block("E1");
    await run.block("Z1");
    await run.inline("tarama");
    await run.block("P1");
    await run.block("P2");
    await run.block("D1");
    equal("eksik kütüphane", (await run.block("D2", { code: 1 })).stdout, "");
  });
}

async function tls(run, stack) {
  stack.addEnv({
    ...{ SPENDGATE_TLS_HOST: "localhost", SPENDGATE_TRUST_PROXY: "true" },
    ...{ SPENDGATE_APP_ORIGIN: "https://localhost:10443", CERT_CHECK_URL: "https://localhost" },
  });
  await run.section("TLS", async () => {
    await run.block("T1");
    const ls = ["--profile", "tls", "exec", "-T", "proxy", "ls", ROOT_CERT];
    const made = async () => (await stack.compose(ls, { check: false })).code === 0;
    await stack.until("vekilin kökü", made, 60);
    await run.inline("tls");
    const first = await stack.until("ilk cert.json", () => stack.opsFile("cert.json"), 90);
    await run.inline("sertifika");
    const again = async () => {
      const now = await stack.opsFile("cert.json");
      return now && now.checkedAt !== first.checkedAt ? now : null;
    };
    const cert = await stack.until("yeni cert.json", again, 90);
    equal("sertifika denetimi", cert.status, "OK");
    await run.inline("yeniden");
    const kept = await stack.opsFile("cert.json");
    equal("yeniden başlatmada cert.json", kept?.checkedAt, cert.checkedAt);
  });
}

/** The key is typed, the backup is tried, and then it takes the place of the stack's own data. */
async function restore(run, stack, places, { identity, password, say }) {
  const offsite = join(places.install, "var/restore-offsite");
  await run.section("dış yedekten geri dönüş", async () => {
    await run.block("O1", { typed: { PGPASSWORD: password } });
    const typed = {
      ...{ RESTORE_S3_ENDPOINT: "http://127.0.0.1:19000", RESTORE_S3_REGION: "us-east-1" },
      RESTORE_S3_BUCKET: S3.BACKUP_S3_BUCKET,
    };
    await run.block("R1", { typed });
    await run.block("R2", { typed: { RESTORE_S3_ACCESS_KEY_ID: READER[0] } });
    await run.block("R3", { typed: { RESTORE_S3_SECRET_ACCESS_KEY: READER[1] } });
    await run.block("R4", { typed: { K: identity } });
    // The line for the live check's object needs the identity file, which R5 writes: R5 runs
    // first, and its folder is moved away, because the script refuses to write over it.
    await run.block("R5");
    rmSync(offsite, { recursive: true });
    await run.inline("nesne");
    equal("kimlik silindi", (await run.block("R6")).stdout.trim(), "identity removed");
    const sql = readdirSync(join(places.install, "drizzle")).filter((f) => f.endsWith(".sql"));
    const migration = sql.sort().at(-1)?.replace(".sql", "");
    await run.block("M1");
    const { stdout } = await run.block("M2", { typed: { MIGRATION: migration } });
    equal("yedeğin migration'ı", stdout.includes(`"${migration}"`), true);
    // The commit that brought the last migration is production's: its image is not here yet.
    equal("taşıyan commit", (await run.block("M3")).stdout.trim(), PRODUCTION_COMMIT);
    await run.block("M4");
    await run.block("R7");
    await run.block("R8");
    await replaceData(run, stack, say);
    await run.block("Z1");
    await run.block("Z2");
    await run.block("Z3");
  });
}

/** The backup takes the place of the data twice: the second time an earlier copy is in the way. */
async function replaceData(run, stack, say) {
  await run.block("R9");
  await run.block("G4");
  await run.block("R10");
  equal("yedekten sonraki kayıt", await stack.query(DEPARTMENTS), "0");
  equal("yerinden alınan veri", await stack.query(DEPARTMENTS, "spendgate_yukseltilmis"), "1");
  say("OK K dış yedek üretim verisinin yerinde; yerinden alınan veri adıyla duruyor");
  await run.block("R9");
  const refused = await run.block("G4", { code: 1 });
  equal("ikinci G4", refused.stdout.trim(), "G4 başlamadı: önceki bir kopya duruyor");
  await run.block("G4D");
  const [dated, ...more] = (await stack.query(DATED)).split("\n");
  equal("tarihli kopya", more.length, 0);
  equal("tarihli kopyadaki kayıt", await stack.query(DEPARTMENTS, dated), "1");
  await run.block("G4");
  await run.block("R10");
  equal("ikinci yerine koymadan sonra", await stack.query(DEPARTMENTS), "0");
  say(`OK K önceki kopya dururken G4 başlamadı; kopya ${dated} adına taşındı, G4 geçti`);
}

export async function runK(run, stack, { guard, places, password, say }) {
  const identity = await install(run, stack, places, password);
  guard.secrets.push(identity);
  const backup = await stack.firstBackup();
  say(`OK K ops MinIO'ya yükledi: ${backup.stamp}`);
  await addDepartment(await login(stack.finance), AFTER_BACKUP);
  await everyday(run, password);
  await tls(run, stack);
  await restore(run, stack, places, { identity, password, say });
  run.finish();
}
