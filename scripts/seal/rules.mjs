// Slice 24 seal drill: the allow list of docker commands. A command runs only when the subcommand,
// every flag and every name match a line below; everything else is refused before a process starts.
// Plain docker commands are exact templates (a string must be equal, a Set must contain the value,
// a function must return the value to use). Compose commands have a small flag grammar, and the
// project, directory, .env and files are always put in here, never taken from the caller.
import { join, resolve } from "node:path";
import {
  COMPOSE_RUN,
  NET_HOST,
  NET_INTERNAL,
  PG,
  POSTGRES_IMAGE,
  PROBE,
  PROBE_IMAGE,
  PRODUCTION_CONTAINERS,
  PRODUCTION_IMAGES,
  PROJECT,
  RUN_LABEL,
  SEAL_CONTAINERS,
  SEAL_IMAGES,
  SEAL_NETWORKS,
  SEAL_VOLUMES,
  SERVICES,
  SMOKE_PROJECT,
  V2,
  V2_IMAGE,
} from "./names.mjs";
import { isInside } from "./root.mjs";

/** The command, path or name is not on the list: nothing was started. */
export class Refused extends Error {}

export const PRODUCTION_FORMAT = "{{.Id}} {{.State.StartedAt}} {{.RestartCount}}";
export const STATE_FORMAT = "{{.State.Status}} {{.State.ExitCode}}";
const HEALTHZ =
  "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))";
const LDD = 'ldd /usr/local/bin/node | grep "not found"';
const ROOT_CERT = "proxy:/data/caddy/pki/authorities/local/root.crt";

// ---- matchers ------------------------------------------------------------------------------------
const oneOf = (values) => new Set(values);
/** An absolute, normalized path inside the drill root that no symlink leads out of. */
const rootFile = (value, places) =>
  value === resolve(value) && isInside(places.root, value) ? value : null;
const contextDot = (value, places) => (value === "." ? places.install : null);
const V2_DATABASES = ["spendgate_restore_drill", "spendgate_seal_up"].map(
  (db) => `DATABASE_URL=postgres://spendgate@pg:5432/${db}`,
);

const labels = (service) => [
  ...["--label", `com.docker.compose.project=${RUN_LABEL}`],
  ...["--label", `com.docker.compose.service=${service}`],
];
const detached = (name, service) => [
  ...["run", "--detach", "--pull", "never", "--name", name, ...labels(service)],
];
const inspect = (kind, format, names) => [kind, "inspect", "--format", format, oneOf(names)];
const byLabel = (projects) => [
  "--filter",
  oneOf(projects.map((p) => `label=com.docker.compose.project=${p}`)),
];

const read = (id, argv, more) => ({ id, write: false, argv, ...more });
const write = (id, argv, more) => ({ id, write: true, argv, ...more });

const PLAIN = [
  // The only two lines that accept a production name: read only, fixed format, no environment.
  read(
    "container inspect (production)",
    inspect("container", PRODUCTION_FORMAT, PRODUCTION_CONTAINERS),
  ),
  read("image inspect (production)", inspect("image", "{{.Id}}", PRODUCTION_IMAGES)),

  read("container inspect", inspect("container", STATE_FORMAT, SEAL_CONTAINERS)),
  read("container image", inspect("container", "{{.Image}}", [`${PROJECT}-api-1`])),
  read("image inspect", inspect("image", "{{.Id}}", SEAL_IMAGES)),
  read("image inspect (runbook)", inspect("image", "{{.Id}} {{.RepoTags}}", SEAL_IMAGES), {
    many: true,
  }),
  read("network inspect", inspect("network", "{{.Name}}", SEAL_NETWORKS)),
  read("volume inspect", inspect("volume", "{{.Name}}", SEAL_VOLUMES)),
  // SMOKE_PROJECT may be listed only: what `npm run smoke` leaves is reported, never deleted.
  read("container ls", [
    ...["container", "ls", "--all", ...byLabel([PROJECT, RUN_LABEL, SMOKE_PROJECT])],
    ...["--format", "{{.Names}}"],
  ]),
  read("network ls", [
    ...["network", "ls", ...byLabel([PROJECT, SMOKE_PROJECT]), "--format", "{{.Name}}"],
  ]),
  read("volume ls", [
    ...["volume", "ls", ...byLabel([PROJECT, SMOKE_PROJECT]), "--format", "{{.Name}}"],
  ]),
  read("container logs", ["container", "logs", oneOf([PG, V2])]),
  read("exec healthz", ["exec", V2, "node", "-e", HEALTHZ]),
  read("image save", ["image", "save", "--output", rootFile, V2_IMAGE]),
  read("imagetools inspect", [
    ...["buildx", "imagetools", "inspect"],
    oneOf([
      "cgr.dev/chainguard/minio:latest",
      "cgr.dev/chainguard/minio-client:latest",
      "axllent/mailpit:v1.34.1",
    ]),
  ]),

  write("load", ["load", "--input", rootFile]),
  write("network create (internal)", ["network", "create", "--internal", NET_INTERNAL]),
  write("network create (host)", ["network", "create", NET_HOST]),
  write("network connect", ["network", "connect", "--alias", "pg", NET_INTERNAL, PG]),
  write("run pg", [
    ...detached(PG, "pg"),
    ...["--network", NET_HOST, "--publish", "127.0.0.1:15432:5432"],
    ...["--env", "POSTGRES_USER=spendgate", "--env", "POSTGRES_PASSWORD", POSTGRES_IMAGE],
  ]),
  // AC24.4 and AC24.5 use this one line; only the database differs.
  write("run v2", [
    ...detached(V2, "v2"),
    ...["--network", NET_INTERNAL],
    ...["--env", "WORKER_ENABLED=false", "--env", "SMTP_HOST=smtp.invalid"],
    ...["--env", "APP_ORIGIN=http://localhost:3000"],
    ...["--env", "ANTHROPIC_API_KEY=seal-placeholder"],
    ...["--env", "ANTHROPIC_MODEL=seal-placeholder"],
    ...["--env", oneOf(V2_DATABASES), "--env", "PGPASSWORD", V2_IMAGE],
  ]),
  write("build probe", ["build", "--target", "ops", "-t", PROBE_IMAGE, contextDot]),
  write("run probe", ["run", "--rm", "--entrypoint", "", PROBE_IMAGE, "sh", "-c", LDD], {
    insert: ["--pull", "never", "--name", PROBE, ...labels("probe")],
  }),
  write("container rm", ["container", "rm", "--force", "--volumes", oneOf(SEAL_CONTAINERS)]),
  write("network rm", ["network", "rm", oneOf(SEAL_NETWORKS)]),
  write("volume rm", ["volume", "rm", oneOf(SEAL_VOLUMES)]),
  write("image rm", ["image", "rm", oneOf(SEAL_IMAGES)]),
];

// ---- compose -------------------------------------------------------------------------------------
const services = (rest) => rest.every((name) => Object.hasOwn(SERVICES, name));
const none = (rest) => rest.length === 0;
const READERS = new Set(["cat", "ls", "df"]);

function execTail([service, ...command]) {
  if (!Object.hasOwn(SERVICES, service ?? "")) return false;
  if (command.join(" ") === "rm /app/var/ops/cert.json") return service === "ops";
  return READERS.has(command[0]);
}

/** One-off containers: the seed, `mc` against the drill's MinIO, and the retention job. */
function runTail([service, ...command]) {
  if (service === "seed") return command.length === 0;
  if (service === "mc") return command.length > 0;
  return service === "api" && /^node dist-server\/file-retention\.mjs( |$)/.test(command.join(" "));
}

const COMPOSE = {
  config: { flags: ["--services", "--images"], values: { "--format": ["json"] }, rest: none },
  ps: { flags: ["-a", "--all"], values: { "--format": ["json"] }, rest: services },
  logs: { flags: ["--no-color", "--no-log-prefix"], rest: services },
  build: { write: true, rest: services },
  up: {
    write: true,
    flags: ["-d", "--no-build", "--no-deps", "--remove-orphans"],
    values: { "--pull": ["never"] },
    required: "-d",
    rest: services,
  },
  stop: { write: true, rest: services },
  restart: { write: true, rest: services },
  down: { write: true, flags: ["-v", "--remove-orphans"], rest: none },
  cp: { write: true, rest: null },
  exec: { write: true, flags: ["-T"], rest: execTail },
  run: { write: true, flags: ["--rm", "-T", "--no-deps"], required: "--rm", rest: runTail },
};
const PROFILES = new Set(["tls", "setup"]);

export const RULE_IDS = [
  ...PLAIN.map((rule) => rule.id),
  ...Object.keys(COMPOSE).map((sub) => `compose ${sub}`),
];

const refuse = (args, why = "izin listesinde yok") => {
  throw new Refused(`${why}: docker ${args.slice(0, 4).join(" ")}`);
};

/** `docker compose` with the drill's own project, directory, .env and files. */
export const composeBase = (places) => [
  ...["compose", "--project-name", PROJECT, "--project-directory", places.install],
  ...["--env-file", places.envFile, "--file", join(places.install, "docker-compose.yml")],
  ...["--file", places.layer],
];

function checkCompose(args, places) {
  let i = 1;
  while (args[i] === "--profile") {
    if (!PROFILES.has(args[i + 1])) refuse(args);
    i += 2;
  }
  const profiles = args.slice(1, i);
  const sub = args[i] ?? "";
  if (!Object.hasOwn(COMPOSE, sub)) refuse(args);
  const spec = COMPOSE[sub];
  const flags = [];
  for (i += 1; args[i]?.startsWith("-"); i += 1) {
    flags.push(args[i]);
    if (spec.flags?.includes(args[i])) continue;
    const allowed = Object.hasOwn(spec.values ?? {}, args[i]) ? spec.values[args[i]] : [];
    i += 1;
    if (!allowed.includes(args[i])) refuse(args);
    flags.push(args[i]);
  }
  if (spec.required && !flags.includes(spec.required)) refuse(args);
  let rest = args.slice(i);
  if (sub === "cp") {
    const target = resolve(places.install, rest[1] ?? "");
    if (rest.length !== 2 || rest[0] !== ROOT_CERT || !isInside(places.install, target)) {
      refuse(args);
    }
    rest = [ROOT_CERT, target];
  } else if (!spec.rest(rest)) refuse(args);
  const fixed = sub === "run" ? ["--name", COMPOSE_RUN] : [];
  return {
    id: `compose ${sub}`,
    write: spec.write === true,
    compose: true,
    argv: [...composeBase(places), ...profiles, sub, ...fixed, ...flags, ...rest],
  };
}

// ---- the check -----------------------------------------------------------------------------------
/** The value to use for one argument, or null when it does not match. */
function match(expected, value, places) {
  if (typeof expected === "string") return expected === value ? value : null;
  if (expected instanceof Set) return expected.has(value) ? value : null;
  return expected(value, places);
}

function applyRule(rule, args, places) {
  const template = [...rule.argv];
  if (rule.many) while (template.length < args.length) template.push(rule.argv.at(-1));
  if (template.length !== args.length) return null;
  const argv = template.map((expected, i) => match(expected, args[i], places));
  if (argv.includes(null)) return null;
  if (rule.insert) argv.splice(1, 0, ...rule.insert);
  return { id: rule.id, write: rule.write, compose: false, argv };
}

/** `{ id, write, compose, argv }` to run, or throws Refused. `args` is what follows `docker`. */
export function checkDocker(args, places) {
  if (!Array.isArray(args) || !args.every((a) => typeof a === "string")) {
    throw new Refused("docker argümanları dizi olmalı");
  }
  if (args[0] === "compose") return checkCompose(args, places);
  for (const rule of PLAIN) {
    const plan = applyRule(rule, args, places);
    if (plan) return plan;
  }
  return refuse(args);
}

// ---- image archives ------------------------------------------------------------------------------
/**
 * `docker load` tags whatever the archive says, so an archive that still carries `spendgate:2.0.0`
 * would move production's tag. Both places that hold a name must hold only the drill's.
 */
export function assertArchiveNames(manifestText, indexText) {
  let tags;
  let annotations;
  try {
    tags = JSON.parse(manifestText).flatMap((image) => image.RepoTags ?? []);
    annotations = JSON.parse(indexText).manifests.map((m) => m.annotations ?? {});
  } catch {
    throw new Refused("imaj arşivinin adları okunamadı");
  }
  const name = (a) => a["io.containerd.image.name"];
  const ref = (a) => a["org.opencontainers.image.ref.name"];
  const ok =
    tags.length === 1 &&
    tags[0] === V2_IMAGE &&
    annotations.length === 1 &&
    annotations.every((a) => name(a) === `docker.io/library/${V2_IMAGE}` && ref(a) === "v2.0.0");
  if (!ok) throw new Refused(`imaj arşivi yalnız ${V2_IMAGE} adını taşımalı`);
}
