// Host side of the off-site smoke (ADR-0015 §4, B4, B14; Slice 22 C7 part 3). Node built-ins only;
// smoke.mjs imports it dynamically on the host, so the in-network smoke client never needs it.
// The age key pair is made per run inside the ops image (CI has no npm ci on the host); the
// identity stays in this process's memory and reaches the check only through `compose run -e`.
import { setTimeout as sleep } from "node:timers/promises";

const BUCKET = "local/spendgate-smoke";
const RUN_DEADLINE_MS = 240_000;
const KEYGEN = [
  'const a = await import("age-encryption");',
  "const id = await a.generateX25519Identity();",
  "console.log(id);",
  "console.log(await a.identityToRecipient(id));",
].join(" ");

/** Before `up`: the key pair, then MinIO with its bucket, retention, users and policies. */
export async function prepareOffsite(stack, env, compose) {
  compose(stack, env, ["build"]);
  const keys = compose(
    stack,
    env,
    ["run", "--rm", "--no-deps", "-T", "ops", "node", "--input-type=module", "-e", KEYGEN],
    { capture: true },
  );
  const [identity, recipient] = keys.trim().split("\n");
  if (!identity?.startsWith("AGE-SECRET-KEY-1") || !recipient?.startsWith("age1")) {
    throw new Error("the ops image did not make an age key pair");
  }
  env.BACKUP_AGE_RECIPIENT = recipient;
  console.log("smoke-offsite: age key pair made for this run (identity kept in memory)");

  compose(stack, env, ["up", "-d", "minio"]);
  const mc = (args, opts) => compose(stack, env, ["run", "--rm", "-T", "mc", ...args], opts);
  const started = Date.now();
  for (;;) {
    try {
      mc(["ls", "local"], { capture: true });
      break;
    } catch (err) {
      if (Date.now() - started > 60_000) throw new Error(`MinIO not ready: ${err.message}`);
      await sleep(1_000);
    }
  }
  mc(["mb", "--with-lock", BUCKET]);
  mc(["retention", "set", "--default", "GOVERNANCE", "1d", BUCKET]);
  for (const [user, secret] of [
    ["smoke-writer", "smoke-writer-placeholder"],
    ["smoke-reader", "smoke-reader-placeholder"],
  ]) {
    const policy = user.replace("smoke-", "");
    mc(["admin", "policy", "create", "local", user, `/policies/${policy}-policy.json`]);
    mc(["admin", "user", "add", "local", user, secret]);
    mc(["admin", "policy", "attach", "local", user, "--user", user]);
  }
  console.log("smoke-offsite: MinIO bucket with Object Lock, GOVERNANCE 1d, writer and reader");
  return { identity };
}

/** After the smoke chain: the ops run must have uploaded; then the in-network check. */
export async function checkOffsite(stack, env, compose, { identity }) {
  const read = (path) => compose(stack, env, ["exec", "-T", "ops", "cat", path], { capture: true });
  const started = Date.now();
  let run = null;
  for (;;) {
    try {
      run = JSON.parse(read("/app/var/ops/run.json"));
    } catch {
      run = null; // not written yet
    }
    if (run?.status === "ok" && run.versionId) break;
    if (run?.status === "failed" || run?.status === "config_error") {
      throw new Error(`ops run ${run.status}: ${run.reason ?? run.missing?.join(",")}`);
    }
    if (Date.now() - started > RUN_DEADLINE_MS) throw new Error("ops uploaded no backup in time");
    await sleep(2_000);
  }
  const line = read("/app/backups/OFFSITE-SHA256SUMS")
    .split("\n")
    .find((l) => l.endsWith(`  ${run.stamp}.tar.age`));
  if (!line) throw new Error(`OFFSITE-SHA256SUMS has no line for ${run.stamp}`);
  console.log(`smoke-offsite: ops uploaded ${run.stamp} as version ${run.versionId}`);
  const checkEnv = {
    ...env,
    RESTORE_AGE_IDENTITY: identity,
    SMOKE_OFFSITE_VERSION: run.versionId,
    SMOKE_OFFSITE_SHA256: line.split("  ")[0],
  };
  const pass = ["RESTORE_AGE_IDENTITY", "SMOKE_OFFSITE_VERSION", "SMOKE_OFFSITE_SHA256"];
  compose(stack, checkEnv, [
    "run",
    "--rm",
    "-T",
    ...pass.flatMap((k) => ["-e", k]),
    "offsite-check",
  ]);
}
