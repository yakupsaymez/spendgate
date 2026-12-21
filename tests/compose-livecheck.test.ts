import { describe, expect, it } from "vitest";
import { config } from "./compose-config";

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
