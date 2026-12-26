import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { config, tpl } from "./compose-config";

const LIVECHECK = ["docker-compose.livecheck.yml"];
const LIVECHECK_TLS = [...LIVECHECK, "docker-compose.livecheck-tls.yml"];

/** A service's merged `environment`, which can come back as `KEY=value` lines, as a map. */
function environment(service: string, files: string[] = []): Record<string, string> {
  const env: unknown = config(...files).services[service]?.environment ?? {};
  if (!Array.isArray(env)) return env as Record<string, string>;
  return Object.fromEntries(
    env.map((l: string) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}

describe("the live check's alert subject tag (#124)", () => {
  it("is fixed in the live check's api only; production and the smoke never pass the name", () => {
    expect(environment("api", LIVECHECK).ALERT_SUBJECT_TAG).toBe("livecheck");
    expect(environment("api")).not.toHaveProperty("ALERT_SUBJECT_TAG");
    expect(environment("api", ["docker-compose.smoke.yml"])).not.toHaveProperty(
      "ALERT_SUBJECT_TAG",
    );
  });

  // Review D-f: the TLS override does not touch api.environment, so the tag must survive it.
  it("survives the TLS live check's merge", () => {
    expect(environment("api", LIVECHECK_TLS).ALERT_SUBJECT_TAG).toBe("livecheck");
  });
});

// ADR-0016 §9, decision 1a: the pinned test root is fixed in the smoke and live-check compose
// files only (the #124 pattern); production never passes the name nor mounts the file.
describe("the signature test root (ADR-0016 §9)", () => {
  const TARGET = "/app/signature-test-root.pem";
  const mount = (files: string[]) =>
    (config(...files).services.api?.volumes ?? []).find((v) => v.target === TARGET);

  it("is never passed or mounted by the default compose", () => {
    expect(environment("api")).not.toHaveProperty("SIGNATURE_TEST_ROOT_FILE");
    expect(mount([])).toBeUndefined();
  });

  it.each([
    ["smoke", ["docker-compose.smoke.yml"]],
    ["plain live check", LIVECHECK],
    ["TLS live check", LIVECHECK_TLS],
  ])("is fixed and mounted read-only from the repository in the %s", (_name, files) => {
    expect(environment("api", files).SIGNATURE_TEST_ROOT_FILE).toBe(TARGET);
    const found = mount(files);
    expect(found?.type).toBe("bind");
    expect(found?.source?.replace(`${process.cwd()}/`, "")).toBe(
      "tests/fixtures/einvoice/signing/test-root.pem",
    );
    expect(found?.read_only).toBe(true);
  });
});

// AC26.7 (ADR-0026 §5): the sample documents are written by a service that only the live check's
// file defines. It learns the project from compose itself, so it stops under any other name.
describe("the samples service (AC26.7)", () => {
  /** The project name the step would see, as compose fills it in for `-p <project>` (K2). */
  function projectSeen(project: string): string | undefined {
    const files = ["docker-compose.yml", ...LIVECHECK].flatMap((f) => ["-f", f]);
    const res = spawnSync(
      "docker",
      [
        ...["compose", "-p", project, "--env-file", "/dev/null", ...files, "--profile", "samples"],
        ...["config", "--format", "json"],
      ],
      {
        encoding: "utf8",
        env: { PATH: process.env.PATH, HOME: process.env.HOME, POSTGRES_PASSWORD: "placeholder" },
      },
    );
    expect(res.status, res.stderr).toBe(0);
    return JSON.parse(res.stdout).services.samples.environment.LIVECHECK_PROJECT;
  }

  it("is not in the default compose nor in the smoke", () => {
    expect(config().services).not.toHaveProperty("samples");
    expect(config("docker-compose.smoke.yml").services).not.toHaveProperty("samples");
  });

  it("gets the project name from compose, never as fixed text", () => {
    const { LIVECHECK_PROJECT } = environment("samples", LIVECHECK);
    expect(LIVECHECK_PROJECT).toBe(tpl("#{COMPOSE_PROJECT_NAME}"));
    expect(projectSeen("spendgate-livecheck")).toBe("spendgate-livecheck");
    expect(projectSeen("spendgate-elsewhere")).toBe("spendgate-elsewhere");
  });

  it.each([
    ["plain", LIVECHECK],
    ["TLS", LIVECHECK_TLS],
  ])("%s: starts only by name, publishes no port, writes only its own store", (_name, files) => {
    const samples = config(...files).services.samples;
    expect(samples).toMatchObject({ image: "spendgate:smoke", profiles: ["samples"] });
    expect(samples?.ports ?? []).toEqual([]);
    expect(samples?.depends_on ?? {}).toEqual({});
    const mounts = (samples?.volumes ?? []).map((v) => ({
      ...{ type: v.type, target: v.target, read_only: v.read_only ?? false },
      source: v.source?.replace(`${process.cwd()}/`, ""),
    }));
    expect(mounts).toEqual([
      { type: "volume", source: "storage", target: "/app/var/storage", read_only: false },
      { type: "bind", source: "var/livecheck/samples", target: "/app/samples", read_only: true },
    ]);
  });
});

// Review Ö1: production always writes its default object; only the live check's compose files
// carry a name, fixed there (the #124 pattern), so no .env value can point production elsewhere.
describe("the off-site object name (review Ö1)", () => {
  it("is never passed by the default compose or the smoke", () => {
    expect(environment("ops")).not.toHaveProperty("BACKUP_S3_OBJECT_KEY");
    expect(environment("ops", ["docker-compose.smoke.yml"])).not.toHaveProperty(
      "BACKUP_S3_OBJECT_KEY",
    );
  });

  it.each([
    ["plain", LIVECHECK],
    ["TLS", LIVECHECK_TLS],
  ])("is fixed to livecheck/backup.tar.age in the %s live check", (_name, files) => {
    expect(environment("ops", files).BACKUP_S3_OBJECT_KEY).toBe("livecheck/backup.tar.age");
  });
});
