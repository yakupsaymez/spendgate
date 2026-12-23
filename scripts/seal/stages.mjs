// Slice 24 seal drill: the stages (AC24.1–AC24.5). A stage says what it proves; how the pieces are
// built is in steps.mjs, how an output is read in judge.mjs.
import { verifyArchive } from "./archive.mjs";
import { e2eProblems, gateSummary, refusalProblems, v2CheckProblems } from "./judge.mjs";
import { createRun, githubRepository, readBook } from "./runbook.mjs";
import { runK } from "./runbook-install.mjs";
import { runA, runB } from "./runbook-upgrade.mjs";
import { createStack } from "./stack.mjs";
import { createSteps, RESTORED, UPGRADED } from "./steps.mjs";

/** AC24.1 step 1 and AC24.5: the backup restores, and the archived image opens it. */
async function v2(run) {
  await run.together(run.steps.restored, run.steps.image);
  await run.startV2(RESTORED);
  const label = "v2-imaj-v2-sema";
  await run.until("v2 /healthz", async () => {
    if ((await run.v2State()).startsWith("running")) return run.v2Healthy();
    const { state } = await run.stopV2(label);
    throw new Error(`v2 imajı kendi şemasında durdu (${state})`);
  });
  const { state } = await run.stopV2(label);
  run.pass(label, state === "running 0" ? [] : [`durum ${state}`]);
  run.say("OK AC24.5 v2 imajı v2 verisinde: kapı geçti, /healthz 200");
  await run.verifyRestored("v2-manifest-acilistan-sonra");
  run.say("OK AC24.5 manifest açılıştan sonra yeniden doğrulandı");
}

/** AC24.1 steps 2–3 and AC24.4: v3 carries the data over, and the old image refuses it. */
async function upgrade(run) {
  await run.together(run.steps.upgraded, run.steps.image);
  await run.startV2(UPGRADED);
  await run.until("v2 imajının durması", async () => !(await run.v2State()).startsWith("running"));
  const label = "v2-imaj-v3-sema";
  run.pass(label, refusalProblems(await run.stopV2(label)));
  run.say("OK AC24.4 v2 imajı v3 şemasında: çıkış 1, 14 bilinmeyen migration");
}

/** AC24.2: the same RESERVED document on two copies, before and after its deadline. */
async function data(run) {
  await run.steps.upgraded();
  const copies = { approve: "spendgate_seal_approve", expire: "spendgate_seal_expire" };
  for (const copy of Object.values(copies)) await run.copyDatabase(UPGRADED, copy);
  await run.together(
    ...Object.entries(copies).map(([command, db]) => async () => {
      const { stdout } = await run.v3Data(command, db, [run.restoredFiles]);
      run.say(`OK AC24.2 ${stdout.trim().split("\n").at(-1)}`); // after the app's request log
    }),
  );
}

/** AC24.3: v3's gates on a copy of the upgraded database, then smoke on its own empty stack. */
async function gates(run) {
  await run.watchSmoke();
  await run.steps.upgraded();
  const db = "spendgate_seal_gate_test";
  await run.copyDatabase(UPGRADED, db);
  const on = run.gateValues(db);
  const check = await run.tool("v3-check", run.places.v3, ["npm", "run", "check"], on);
  run.say(`OK AC24.3 v3 check: ${gateSummary(check.text)}`);
  const e2e = await run.tool("v3-e2e", run.places.v3, ["npm", "run", "test:e2e"], on);
  run.pass("v3-e2e", e2eProblems(e2e.text));
  run.say(`OK AC24.3 v3 test:e2e: ${gateSummary(e2e.text)}`);
  const smoke = await run.tool("v3-smoke", run.places.v3, ["npm", "run", "smoke"], on);
  run.pass("v3-smoke", /^smoke: OK$/m.test(smoke.text) ? [] : ["`smoke: OK` yok"]);
}

/** AC24.5: v2.0.0's own gate on a copy of the restored database, with experiment 2's counts. */
async function v2Check(run) {
  await run.steps.restored();
  const db = "spendgate_seal_v2_test";
  await run.copyDatabase(RESTORED, db);
  const { text } = await run.tool(
    "v2-check",
    run.places.v2,
    ["npm", "run", "check"],
    run.gateValues(db),
  );
  run.pass("v2-check", v2CheckProblems(text));
  run.say(`OK AC24.5 v2 check: ${gateSummary(text)}`);
}

/** AC24.5 and AC24.6: docs/RUNBOOK.md as written, from three starting points, one after the other. */
async function runbook(run) {
  await run.steps.source();
  const book = readBook();
  const stack = createStack(run, book.text, process.env.HOME);
  const commits = { run: null };
  const shellValues = { GH_REPO: githubRepository() };
  const context = { ...run, book, commits, values: stack.values, shellValues };
  for (const [name, start] of Object.entries({ K: runK, A: runA, B: runB })) {
    await stack.clear();
    await start(createRun(name, context), stack, context);
    run.say(`OK AC24.6 RUNBOOK ${name} koşusu, commit ${commits.run}`);
  }
  await stack.clear();
}

/** Everything the seal needs, in the order of the plan; shared steps run once. */
async function all(run) {
  for (const stage of [v2, upgrade, data, gates, v2Check, runbook]) await stage(run);
}

const STAGES = { v2, upgrade, data, gates, "v2-check": v2Check, runbook, all };
export const STAGE_NAMES = Object.keys(STAGES);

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
