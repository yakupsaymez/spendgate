// Slice 24 seal drill: what exists in docker, through guard.mjs's checked `docker` only. Production
// is read with one fixed format; the drill's own objects are removed by fixed name; what `npm run
// smoke` leaves is listed, never deleted.
import {
  PRODUCTION_CONTAINERS,
  PRODUCTION_IMAGES,
  PROJECT,
  RUN_LABEL,
  SEAL_CONTAINERS,
  SEAL_IMAGES,
  SEAL_NETWORKS,
  SEAL_VOLUMES,
  SMOKE_PROJECT,
} from "./names.mjs";
import { PRODUCTION_FORMAT, STATE_FORMAT } from "./rules.mjs";

const ABSENT = "yok";
const OWNED = [
  ["container", SEAL_CONTAINERS, ["--force", "--volumes"], STATE_FORMAT],
  ["network", SEAL_NETWORKS, [], "{{.Name}}"],
  ["volume", SEAL_VOLUMES, [], "{{.Name}}"],
  ["image", SEAL_IMAGES, [], "{{.Id}}"],
];
const missing = (res, name) => res.stderr.includes(name) && /no such|not found/i.test(res.stderr);

export function createInventory(docker) {
  let smokeWatched = false;

  /** `{ name: value | "yok" }` of six containers and four images. Any other answer throws. */
  async function readProduction() {
    const state = {};
    const ask = async (kind, format, name) => {
      const args = [kind, "inspect", "--format", format, name];
      const res = await docker(args, { check: false });
      const value = res.stdout.trim();
      if (res.code === 0 && value) state[name] = value;
      else if (/No such (container|image)/i.test(res.stderr)) state[name] = ABSENT;
      else throw new Error(`üretim okunamadı (${name}): ${res.stderr.trim()}`);
    };
    for (const name of PRODUCTION_CONTAINERS) await ask("container", PRODUCTION_FORMAT, name);
    // Production lives on this machine: seeing none of it means docker answers for another one.
    if (Object.values(state).every((value) => value === ABSENT)) {
      throw new Error("üretim okunamadı: altı konteynerin hiçbiri görünmüyor");
    }
    for (const name of PRODUCTION_IMAGES) await ask("image", "{{.Id}}", name);
    return state;
  }

  /**
   * Removes the fixed names. An absent one is fine; one that cannot be removed is a problem.
   * `keepImages`: between two RUNBOOK runs, so the next one need not build or load them again.
   */
  async function removeOwned({ keepImages = false } = {}) {
    const problems = [];
    for (const [kind, names, flags] of OWNED.filter(([k]) => !(keepImages && k === "image"))) {
      for (const name of names) {
        const res = await docker([kind, "rm", ...flags, name], { check: false });
        if (res.code !== 0 && !missing(res, name)) {
          problems.push(`silinemedi: ${kind} ${name}: ${res.stderr.trim()}`);
        }
      }
    }
    return problems;
  }

  /** `<kind> <name>` of everything that carries a compose project label. */
  async function listed(project, kinds = ["container", "network", "volume"]) {
    const filter = ["--filter", `label=com.docker.compose.project=${project}`];
    const found = [];
    for (const kind of kinds) {
      const how = kind === "container" ? ["--all", "{{.Names}}"] : ["{{.Name}}"];
      const format = how.pop();
      const res = await docker([kind, "ls", ...how, ...filter, "--format", format]);
      const names = res.stdout.split("\n").filter(Boolean);
      found.push(...names.map((name) => `${kind} ${name}`));
    }
    return found;
  }

  /** What is still there: every fixed name, and anything carrying the drill's project labels. */
  async function leftovers() {
    const left = new Set();
    for (const [kind, names, , format] of OWNED) {
      for (const name of names) {
        const res = await docker([kind, "inspect", "--format", format, name], { check: false });
        if (res.code === 0 || !missing(res, name)) left.add(`${kind} ${name}`);
      }
    }
    for (const name of await listed(PROJECT)) left.add(name);
    for (const name of await listed(RUN_LABEL, ["container"])) left.add(name);
    return [...left];
  }

  /** Before `npm run smoke`: none of its stack may exist. The life cycle looks again at the end. */
  async function watchSmoke() {
    const found = await listed(SMOKE_PROJECT);
    if (found.length > 0) throw new Error(`smoke yığını zaten var: ${found.join(", ")}`);
    smokeWatched = true;
  }

  /** What smoke left, or null when no stage ran it. */
  const smokeLeft = async () => (smokeWatched ? listed(SMOKE_PROJECT) : null);

  return { readProduction, removeOwned, leftovers, watchSmoke, smokeLeft };
}
