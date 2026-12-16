// `node scripts/smoke.mjs --livecheck …`: the empty installation for live checks (project
// `spendgate-livecheck`). Split out of smoke.mjs (Slice 21, 350-line cap). smoke.mjs imports this
// module dynamically, only on the host and only for `--livecheck`, so the in-network smoke client
// (docker-compose.smoke.yml mounts smoke.mjs and smoke-chain.mjs only) never loads it.
// The compose helpers come in as an argument: this module never runs smoke.mjs's main.

/**
 * ADR-0013 §3 (Slice 20): `--livecheck retention <mark|clean> [--apply] [--days N]
 * [--grace-hours N]` runs the job in a one-off `api` container: same image, same interpolated
 * environment (composeEnv) and the same `storage` volume as the running API.
 */
function retentionArgs(argv) {
  const [job, ...rest] = argv;
  if (job !== "mark" && job !== "clean") throw new Error("--livecheck retention <mark|clean>");
  const run = ["run", "--rm", "--no-deps"];
  const tail = [job];
  for (let i = 0; i < rest.length; i += 1) {
    const flag = rest[i];
    if (flag === "--apply") tail.push("--apply");
    else if (flag === "--days" || flag === "--grace-hours") {
      i += 1;
      const value = rest[i];
      if (!/^\d+$/.test(value ?? "")) throw new Error(`${flag} needs a whole number`);
      const name = flag === "--days" ? "DISCARDED_RETENTION_DAYS" : "FILE_CLEANUP_GRACE_HOURS";
      run.push("-e", `${name}=${value}`);
    } else if (flag === "--port") i += 1;
    else throw new Error(`unknown retention argument: ${flag}`);
  }
  return [...run, "api", "node", "dist-server/file-retention.mjs", ...tail];
}

/** `tools`: `{ STACKS, composeEnv, compose, appOrigin }` from smoke.mjs. */
export function livecheck(argv, port, tools) {
  const { STACKS, composeEnv, compose, appOrigin } = tools;
  const [action] = argv;
  const stack = STACKS.livecheck;
  const env = composeEnv(stack, process.env, port);
  if (action === "down") {
    compose(stack, env, ["down", "-v", "--remove-orphans"]);
    return;
  }
  if (action === "retention") {
    compose(stack, env, retentionArgs(argv.slice(1)));
    return;
  }
  // AC20.2 live check: the API's whole log, for a grep on the host (same compose files and env).
  if (action === "logs") {
    process.stdout.write(compose(stack, env, ["logs", "--no-color", "api"], { capture: true }));
    return;
  }
  if (action !== "up") throw new Error("--livecheck up|down|retention|logs");
  compose(stack, env, ["up", "--build", "-d"]);
  compose(stack, env, ["run", "--rm", "seed"]);
  console.log(`livecheck: ${appOrigin(stack, env)}`);
  console.log(`livecheck: FINANCE ${stack.admin.email} / ${stack.admin.password} (placeholder)`);
  console.log("livecheck: stop with `npm run smoke -- --livecheck down`");
}
