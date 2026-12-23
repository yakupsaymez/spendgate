// Slice 24 seal drill: the order around every stage. Production is read first; the stage runs; then,
// whatever happened (an error, SIGINT, SIGTERM), cleanup runs and production is read again.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createGuard, mask } from "./guard.mjs";
import { cleanRoot, filesWithTokens, prepareRoot } from "./root.mjs";

const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };

/** Differences between two readings of production, as `name: before → after`. */
const differences = (before, after) =>
  Object.keys(before)
    .filter((name) => before[name] !== after[name])
    .map((name) => `${name}: ${before[name]} → ${after[name]}`);

/**
 * Runs `stage(guard, places)`, or only cleans up when it is null (`--stage down`). Returns the exit
 * code: 0, 1 on any problem, or the signal's.
 */
export async function runDrill({ env, stage, keep = false, log = console.log }) {
  const lines = [];
  const say = (text) => {
    lines.push(mask(text));
    log(`seal-drill: ${mask(text)}`);
  };
  const problems = [];
  const attempt = async (step) => {
    try {
      await step();
    } catch (err) {
      problems.push(err.message);
    }
  };
  let signal = null;
  let cleaning = false;
  const guard = createGuard({ env, runId: randomBytes(8).toString("hex") });
  for (const name of Object.keys(SIGNALS)) {
    process.on(name, () => {
      signal ??= name;
      say(cleaning ? `${name}: temizlik ve karşılaştırma sürüyor` : `${name}: aşama durduruluyor`);
      if (!cleaning) guard.abort(name);
    });
  }

  let before = null;
  await attempt(async () => {
    before = await guard.snapshot();
    for (const [name, value] of Object.entries(before)) say(`üretim önce: ${name} = ${value}`);
    if (!stage) return;
    prepareRoot(env.HOME);
    await stage(guard, guard.places, say);
  });

  // From here on a signal is only noted. Without the first reading nothing was written.
  cleaning = true;
  guard.resume();
  if (before) {
    await attempt(async () => {
      const left = await guard.smokeLeft();
      if (!left) return;
      say(`smoke'tan kalan: ${left.length}`);
      problems.push(...left.map((name) => `smoke'tan kaldı: ${name} (silinmedi)`));
    });
    if (keep) say("--keep: temizlik atlandı, `--stage down` ile yapılır");
    else {
      await attempt(async () => problems.push(...(await guard.removeOwned())));
      await attempt(async () => {
        const left = await guard.leftovers();
        say(`geride kalan: ${left.length}`);
        problems.push(...left.map((name) => `geride kaldı: ${name}`));
      });
      await attempt(() => cleanRoot(env.HOME));
    }
    await attempt(async () => {
      const changed = differences(before, await guard.readProduction());
      say(changed.length === 0 ? "üretim: AYNI" : "üretim: FARKLI");
      problems.push(...changed.map((line) => `üretim değişti: ${line}`));
    });
  } else say("üretim okunamadığı için hiçbir docker nesnesi yazılmadı, silinmedi");
  const wanted = { "ham token": guard.tokens, "gizli değer": guard.secrets };
  if (Object.values(wanted).some((values) => values.length > 0)) {
    await attempt(() => {
      // This run's own lines are searched too, problems included: they are what gets printed.
      const summary = join(guard.places.evidence, `ozet-${guard.runId}.txt`);
      writeFileSync(summary, `${[...lines, ...problems.map(mask)].join("\n")}\n`);
      for (const [what, values] of Object.entries(wanted)) {
        if (values.length === 0) continue;
        const found = filesWithTokens(guard.places.evidence, values);
        say(`${what}: ${values.length} arandı, ${found.length} dosyada bulundu`);
        problems.push(...found.map((file) => `${what} kanıt dosyasında: ${file}`));
      }
    });
  }

  for (const problem of problems) say(`FAIL ${problem}`);
  if (signal) return SIGNALS[signal];
  say(problems.length === 0 ? "PASS" : `FAIL (${problems.length})`);
  return problems.length === 0 ? 0 : 1;
}
