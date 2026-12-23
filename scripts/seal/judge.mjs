// Slice 24 seal drill: how a finished command is read. Pure text in, problems out, so
// tests/seal-judge.test.ts can show that a wrong ending with the right exit code is still a FAIL.

/** 32 migrations in v3 minus the 18 of v2.0.0. */
const NEW_MIGRATIONS = 14;
/** v2.0.0's own `check` on this machine (docs/discovery/slice-24.md, experiment 2). */
const V2_CHECK = {
  files: "57 passed | 1 skipped",
  tests: "464 passed | 1 skipped",
  replay: "34 passed",
};

const expectEqual = (what, actual, expected) =>
  actual === expected ? [] : [`${what}: ${actual ?? "yok"}, beklenen ${expected}`];

/** AC24.4: the old image must stop at its own migration gate, and for that reason only. */
export function refusalProblems({ state, logs }) {
  const line = logs.split("\n").find((l) => l.includes("unknown in database")) ?? "";
  return [
    ...expectEqual("v2 konteyneri", state, "exited 1"),
    ...(line ? [] : ["logda `unknown in database` yok"]),
    ...expectEqual("bilinmeyen migration", line.split("created_at=").length - 1, NEW_MIGRATIONS),
    ...(/pending|skipped gap|modified after apply/.test(logs)
      ? ["kapı başka bir fark da buldu"]
      : []),
  ];
}

/** AC24.1 step 1: the report v2.0.0's own restore-drill.sh prints. */
export function restoreProblems(report) {
  return [
    ["manifest", "restore verify: OK"],
    ["dosya özeti", "blobs verified: 6\n"],
    ["migration ve kapı", "migrations: journal=18 applied=18 gate=OK"],
    ["/healthz", "healthz: 200"],
  ].flatMap(([what, text]) => (report.includes(text) ? [] : [`${what}: \`${text.trim()}\` yok`]));
}

/** What vitest printed, one entry per run: `{ files, tests }`. */
function vitestCounts(output) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: vitest may colour its summary
  const plain = output.replace(/\u001b\[[\d;]*m/g, "");
  const all = (label) =>
    [...plain.matchAll(new RegExp(`^ *${label} +(.*?) \\(\\d+\\)$`, "gm"))].map(([, n]) => n);
  const tests = all("Tests");
  return all("Test Files").map((files, i) => ({ files, tests: tests[i] }));
}

const playwrightPassed = (output) => /^ +(\d+) passed \(/m.exec(output)?.[1];

/** AC24.3: something ran, and nothing failed or was flaky (the exit code is checked before). */
export function e2eProblems(output) {
  const bad = /^ +\d+ (failed|flaky|interrupted|did not run)/m.exec(output)?.[0].trim();
  return [...(playwrightPassed(output) ? [] : ["geçen test sayısı yok"]), ...(bad ? [bad] : [])];
}

/** One line of counts for the report. */
export function gateSummary(output) {
  const runs = vitestCounts(output).map(({ files, tests }) => `dosya ${files}, test ${tests}`);
  const e2e = playwrightPassed(output);
  return [...runs, ...(e2e ? [`Playwright ${e2e} passed`] : [])].join(" + ") || "sayı yok";
}

/** AC24.5: v2.0.0's `check` is green with exactly the counts of experiment 2. */
export function v2CheckProblems(output) {
  const [suite, replay] = vitestCounts(output);
  return [
    ...expectEqual("v2 test dosyası", suite?.files, V2_CHECK.files),
    ...expectEqual("v2 testi", suite?.tests, V2_CHECK.tests),
    ...expectEqual("v2 test:replay", replay?.tests, V2_CHECK.replay),
  ];
}
