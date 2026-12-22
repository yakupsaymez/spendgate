import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import * as names from "../scripts/seal/names.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import * as rules from "../scripts/seal/rules.mjs";

// Slice 24 C2: the allow list of the seal drill (docs/discovery/slice-24.md, "Korumalar"). Pure
// checks: no process is started here, so docker is never called.

const home = mkdtempSync(join(tmpdir(), "spendgate-seal-rules-"));
const places = names.placesOf(home);
mkdirSync(join(places.install, "var/compose"), { recursive: true });
afterAll(() => rmSync(home, { recursive: true, force: true }));

const check = (line: string | string[]) =>
  rules.checkDocker(typeof line === "string" ? line.split(" ") : line, places);

const ID = ["--format", "{{.Id}}"];
const NAMES = "{{.Names}}";
const HEALTHZ =
  "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))";
const LDD = 'ldd /usr/local/bin/node | grep "not found"';
const RUN_PG = [
  ...["run", "--detach", "--pull", "never", "--name", "spendgate-seal-pg"],
  ...["--label", "com.docker.compose.project=spendgate-seal-run"],
  ...["--label", "com.docker.compose.service=pg", "--network", "spendgate-seal-host"],
  ...["--publish", "127.0.0.1:15432:5432"],
  ...["--env", "POSTGRES_USER=spendgate", "--env", "POSTGRES_PASSWORD", "postgres:18"],
];
const RUN_V2 = [
  ...["run", "--detach", "--pull", "never", "--name", "spendgate-seal-v2"],
  ...["--label", "com.docker.compose.project=spendgate-seal-run"],
  ...["--label", "com.docker.compose.service=v2", "--network", "spendgate-seal-int"],
  ...["--env", "WORKER_ENABLED=false", "--env", "SMTP_HOST=smtp.invalid"],
  ...["--env", "APP_ORIGIN=http://localhost:3000"],
  ...["--env", "ANTHROPIC_API_KEY=seal-placeholder", "--env", "ANTHROPIC_MODEL=seal-placeholder"],
  ...["--env", "DATABASE_URL=postgres://spendgate@pg:5432/spendgate_seal_up"],
  ...["--env", "PGPASSWORD", "spendgate-seal:v2.0.0"],
];
const swap = (args: string[], from: string, to: string) => args.map((a) => (a === from ? to : a));
const before = (args: string[], at: string, ...extra: string[]) =>
  args.flatMap((a) => (a === at ? [...extra, a] : [a]));

/** Every rule once, with whether it writes. The list is the whole of what the drill may run. */
const ALLOWED: [id: string, write: boolean, args: string | string[]][] = [
  [
    "container inspect (production)",
    false,
    ["container", "inspect", "--format", rules.PRODUCTION_FORMAT, "spendgate-api-1"],
  ],
  ["image inspect (production)", false, ["image", "inspect", ...ID, "spendgate-ops:pre-24"]],
  [
    "container inspect",
    false,
    ["container", "inspect", "--format", rules.STATE_FORMAT, "spendgate-seal-v2"],
  ],
  [
    "container image",
    false,
    ["container", "inspect", "--format", "{{.Image}}", "spendgate-seal-api-1"],
  ],
  ["image inspect", false, ["image", "inspect", ...ID, "spendgate-seal:v3"]],
  [
    "image inspect (runbook)",
    false,
    ["image", "inspect", "--format", "{{.Id}} {{.RepoTags}}", "spendgate-seal:v3"],
  ],
  ["network inspect", false, "network inspect --format {{.Name}} spendgate-seal-int"],
  ["volume inspect", false, "volume inspect --format {{.Name}} spendgate-seal_pgdata"],
  [
    "container ls",
    false,
    `container ls --all --filter label=com.docker.compose.project=spendgate-seal --format ${NAMES}`,
  ],
  [
    "network ls",
    false,
    "network ls --filter label=com.docker.compose.project=spendgate-seal --format {{.Name}}",
  ],
  [
    "volume ls",
    false,
    "volume ls --filter label=com.docker.compose.project=spendgate-seal --format {{.Name}}",
  ],
  ["container logs", false, "container logs spendgate-seal-v2"],
  ["imagetools inspect", false, "buildx imagetools inspect axllent/mailpit:v1.34.1"],
  ["exec healthz", false, ["exec", "spendgate-seal-v2", "node", "-e", HEALTHZ]],
  [
    "image save",
    false,
    ["image", "save", "--output", join(places.root, "v2.tar"), "spendgate-seal:v2.0.0"],
  ],
  ["load", true, ["load", "--input", join(places.root, "v2.tar")]],
  ["network create (internal)", true, "network create --internal spendgate-seal-int"],
  ["network create (host)", true, "network create spendgate-seal-host"],
  ["network connect", true, "network connect --alias pg spendgate-seal-int spendgate-seal-pg"],
  ["run pg", true, RUN_PG],
  ["run v2", true, RUN_V2],
  ["build probe", true, "build --target ops -t spendgate-ops:probe ."],
  ["run probe", true, ["run", "--rm", "--entrypoint", "", "spendgate-ops:probe", "sh", "-c", LDD]],
  ["container rm", true, "container rm --force --volumes spendgate-seal-api-1"],
  ["network rm", true, "network rm spendgate-seal_default"],
  ["volume rm", true, "volume rm spendgate-seal_pgdata"],
  ["image rm", true, "image rm spendgate-ops:probe"],
  ["compose config", false, "compose config --images"],
  ["compose ps", false, "compose ps ops"],
  ["compose logs", false, "compose logs api"],
  ["compose build", true, "compose build"],
  ["compose up", true, "compose --profile tls up -d --no-build --pull never --remove-orphans"],
  ["compose stop", true, "compose stop api ops"],
  ["compose restart", true, "compose restart ops"],
  ["compose down", true, "compose down -v"],
  ["compose cp", true, "compose cp proxy:/data/caddy/pki/authorities/local/root.crt ./root.crt"],
  ["compose exec", true, "compose exec ops cat /app/var/ops/run.json"],
  ["compose run", true, "compose run --rm seed"],
];

describe("seal drill: allowed docker commands", () => {
  it("the table above is the whole list", () => {
    expect([...rules.RULE_IDS].sort()).toEqual(ALLOWED.map(([id]) => id).sort());
  });

  it.each(ALLOWED)("%s", (id, write, args) => {
    expect(check(args)).toMatchObject({ id, write });
  });

  it("compose always gets the drill's project, directory, .env and files", () => {
    expect(check("compose stop api").argv).toEqual([
      ...["compose", "--project-name", "spendgate-seal", "--project-directory", places.install],
      ...["--env-file", places.envFile, "--file", join(places.install, "docker-compose.yml")],
      ...["--file", places.layer, "stop", "api"],
    ]);
  });

  it("compose run gets the fixed container name; the probe gets --pull never, name and labels", () => {
    expect(check("compose run --rm seed").argv.slice(-5)).toEqual(
      "run --name spendgate-seal-run --rm seed".split(" "),
    );
    const probe = check(["run", "--rm", "--entrypoint", "", names.PROBE_IMAGE, "sh", "-c", LDD]);
    expect(probe.argv.join(" ")).toContain("--pull never --name spendgate-seal-probe");
    expect(probe.argv).toContain("com.docker.compose.project=spendgate-seal-run");
    expect(check("build --target ops -t spendgate-ops:probe .").argv.at(-1)).toBe(places.install);
  });

  it("the pinned images are the ones the repository's compose files pin", () => {
    const files = ["docker-compose.yml", "docker-compose.smoke.yml"].map((f) =>
      readFileSync(f, "utf8"),
    );
    for (const service of ["postgres", "mailpit", "proxy", "minio", "mc"]) {
      const [image] = names.SERVICES[service].images;
      expect(
        files.some((text) => text.includes(`image: ${image}\n`)),
        image,
      ).toBe(true);
    }
  });
});

const REFUSED: [why: string, args: string | string[]][] = [
  ["no command", []],
  // production names, by every writing command
  ["production container rm", "container rm --force --volumes spendgate-api-1"],
  ["production container among drill names", "container rm --force --volumes spendgate-postgres-1"],
  ["production image rm", "image rm spendgate:2.0.0"],
  ["production rollback image rm", "image rm spendgate-ops:pre-24"],
  ["production volume rm", "volume rm spendgate_pgdata"],
  ["production network rm", "network rm spendgate_default"],
  ["production logs", "container logs spendgate-api-1"],
  ["production exec", ["exec", "spendgate-api-1", "node", "-e", HEALTHZ]],
  ["production connect", "network connect --alias pg spendgate-seal-int spendgate-postgres-1"],
  ["production environment", "container inspect --format {{.Config.Env}} spendgate-api-1"],
  ["production full inspect", "container inspect spendgate-api-1"],
  ["production container's image", "container inspect --format {{.Image}} spendgate-api-1"],
  ["production image save", "image save --output /tmp/x.tar spendgate:2.0.0"],
  ["smoke name", "container rm --force --volumes spendgate-smoke-api-1"],
  ["livecheck name", "volume rm spendgate-livecheck_pgdata"],
  ["id instead of a name", "container rm --force --volumes 803b32248fe8"],
  ["name with a prefix match", "container rm --force --volumes spendgate-seal-api-10"],
  // subcommands that are not on the list
  ...[
    "system prune -f",
    "volume prune -f",
    "image prune -a",
    "container prune",
    "builder prune",
    "tag spendgate-seal:v3 spendgate:2.0.0",
    "image tag spendgate-seal:v3 spendgate:2.0.0",
    "push spendgate-seal:v3",
    "pull postgres:18",
    "commit spendgate-seal-pg spendgate:2.0.0",
    "cp spendgate-seal-pg:/etc/passwd /tmp/x",
    "stop spendgate-seal-pg",
    "kill spendgate-seal-pg",
    "rm -f spendgate-seal-pg",
    "rmi spendgate-seal:v3",
    "context use other",
    "context inspect",
    "swarm init",
    "plugin ls",
    "info",
    "ps",
  ].map((line): [string, string] => [`subcommand: ${line}`, line]),
  // global flags
  ["-H", "-H tcp://10.0.0.1:2375 container logs spendgate-seal-v2"],
  ["--context", "--context other container logs spendgate-seal-v2"],
  ["--config", "--config /tmp/x container logs spendgate-seal-v2"],
  // flags on an allowed command
  ["run --privileged", before(RUN_PG, "postgres:18", "--privileged")],
  ["run -v socket", before(RUN_PG, "postgres:18", "-v", "/var/run/docker.sock:/s")],
  ["run --mount", before(RUN_V2, "spendgate-seal:v2.0.0", "--mount", "type=bind,src=/,dst=/h")],
  ["run --volumes-from", before(RUN_V2, "spendgate-seal:v2.0.0", "--volumes-from", "x")],
  ["run --env-file", before(RUN_V2, "spendgate-seal:v2.0.0", "--env-file", ".env")],
  ["run without --pull never", swap(RUN_PG, "never", "always")],
  ["run on the host network", swap(RUN_PG, "spendgate-seal-host", "host")],
  ["v2 on the network with a way out", swap(RUN_V2, "spendgate-seal-int", "spendgate-seal-host")],
  ["run on all interfaces", swap(RUN_PG, "127.0.0.1:15432:5432", "15432:5432")],
  ["run on production's port", swap(RUN_PG, "127.0.0.1:15432:5432", "127.0.0.1:5433:5432")],
  ["run production's image", swap(RUN_V2, "spendgate-seal:v2.0.0", "spendgate:2.0.0")],
  ["run with a production name", swap(RUN_V2, "spendgate-seal-v2", "spendgate-api-1")],
  [
    "run in production's compose project",
    swap(
      RUN_V2,
      "com.docker.compose.project=spendgate-seal-run",
      "com.docker.compose.project=spendgate",
    ),
  ],
  ["run without labels", RUN_V2.filter((a) => !/^--label$|^com\./.test(a))],
  ["v2 with the worker on", swap(RUN_V2, "WORKER_ENABLED=false", "WORKER_ENABLED=true")],
  [
    "v2 on another database",
    swap(
      RUN_V2,
      "DATABASE_URL=postgres://spendgate@pg:5432/spendgate_seal_up",
      "DATABASE_URL=postgres://spendgate@host.docker.internal:5433/spendgate",
    ),
  ],
  ["run with a trailing command", [...RUN_PG, "sh"]],
  ["exec with other code", ["exec", "spendgate-seal-v2", "node", "-e", "process.env"]],
  ["image rm --force", "image rm --force spendgate-seal:v3"],
  ["build with a production tag", "build --target ops -t spendgate-ops:2.0.0 ."],
  ["build of another folder", "build --target ops -t spendgate-ops:probe /"],
  ["imagetools on another image", "buildx imagetools inspect example.com/x:latest"],
  ["imagetools create", "buildx imagetools create axllent/mailpit:v1.34.1"],
  ["load from outside the root", "load --input /tmp/v2.tar"],
  ["load with ..", ["load", "--input", `${places.root}/../v2.tar`]],
  // compose
  ["compose alone", "compose"],
  ["compose -p", "compose -p spendgate stop api"],
  ["compose --project-name", "compose --project-name spendgate stop api"],
  ["compose -f", "compose -f docker-compose.yml stop api"],
  ["compose --env-file", "compose --env-file .env stop api"],
  ["compose --project-directory", "compose --project-directory / stop api"],
  ["compose other profile", "compose --profile smoke up -d"],
  ["compose kill", "compose kill"],
  ["compose rm", "compose rm -f"],
  ["compose push", "compose push"],
  ["compose pull", "compose pull"],
  ["compose up attached", "compose up"],
  ["compose up --pull always", "compose up -d --pull always"],
  ["compose up --scale", "compose up -d --scale api=2"],
  ["compose down --rmi", "compose down --rmi all"],
  ["compose build --push", "compose build --push"],
  ["compose stop of an unknown service", "compose stop db"],
  ["compose run without --rm", "compose run seed"],
  ["compose run -v", "compose run --rm -v /:/host seed"],
  ["compose run -e", "compose run --rm -e BACKUP_S3_OBJECT_KEY=x ops"],
  ["compose run --name", "compose run --rm --name spendgate-api-1 seed"],
  ["compose run with another command", "compose run --rm api sh"],
  ["compose run seed with a command", "compose run --rm seed sh"],
  ["compose exec --privileged", "compose exec --privileged ops ls /"],
  ["compose exec sh", "compose exec api sh -c id"],
  ["compose exec rm of data", "compose exec ops rm -r /app/backups"],
  ["compose exec without a command", "compose exec ops"],
  ["compose cp of another file", "compose cp proxy:/data/caddy/pki/authorities/local/root.key ./k"],
  [
    "compose cp to outside",
    "compose cp proxy:/data/caddy/pki/authorities/local/root.crt ../../../root.crt",
  ],
  ["compose cp into a container", "compose cp ./x proxy:/data/x"],
  ["prototype name as a subcommand", "compose constructor"],
];

describe("seal drill: refused docker commands", () => {
  it.each(REFUSED)("%s", (_why, args) => {
    expect(() => check(args)).toThrow(rules.Refused);
  });

  it("a path that leaves the root through a symlink", () => {
    symlinkSync(tmpdir(), join(places.root, "disari"));
    expect(() => check(["load", "--input", join(places.root, "disari/v2.tar")])).toThrow(
      rules.Refused,
    );
  });

  it("no production name is one the drill may write to", () => {
    const own = [
      ...names.SEAL_CONTAINERS,
      ...names.SEAL_IMAGES,
      ...names.SEAL_NETWORKS,
      ...names.SEAL_VOLUMES,
    ];
    for (const name of [...names.PRODUCTION_CONTAINERS, ...names.PRODUCTION_IMAGES]) {
      expect(own).not.toContain(name);
    }
    expect(own.filter((n) => !n.startsWith("spendgate-seal"))).toEqual(["spendgate-ops:probe"]);
  });
});

describe("seal drill: names inside an image archive", () => {
  const manifest = (...tags: string[]) => JSON.stringify([{ Config: "c", RepoTags: tags }]);
  const index = (name: string, ref = "v2.0.0") =>
    JSON.stringify({
      manifests: [
        {
          annotations: {
            "io.containerd.image.name": name,
            "org.opencontainers.image.ref.name": ref,
          },
        },
      ],
    });
  const OK = "docker.io/library/spendgate-seal:v2.0.0";

  it("accepts only the drill's own v2 name", () => {
    expect(() =>
      rules.assertArchiveNames(manifest("spendgate-seal:v2.0.0"), index(OK)),
    ).not.toThrow();
  });

  it.each([
    ["production tag in manifest.json", manifest("spendgate:2.0.0"), index(OK)],
    ["a second tag", manifest("spendgate-seal:v2.0.0", "spendgate:2.0.0"), index(OK)],
    [
      "production name in index.json",
      manifest("spendgate-seal:v2.0.0"),
      index("docker.io/library/spendgate:2.0.0"),
    ],
    ["another ref name", manifest("spendgate-seal:v2.0.0"), index(OK, "2.0.0")],
    ["no tag", manifest(), index(OK)],
    ["not JSON", "x", index(OK)],
  ])("refuses %s", (_why, m, i) => {
    expect(() => rules.assertArchiveNames(m, i)).toThrow(rules.Refused);
  });
});
