import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// ADR-0015 §4, B14, B5 (C7 part 3): the off-site chain in the smoke set. MinIO stands in for B2 on
// the internal network; the writer's policy holds no delete-version, lifecycle, lock, retention or
// versioning action; the restore check runs in a clean ops container without the backups volume.
type Service = {
  image?: string;
  profiles?: string[];
  command?: string[];
  environment?: Record<string, string> | string[];
  volumes?: { type: string; source?: string; target: string; read_only?: boolean }[];
  tmpfs?: string[];
};

function smokeConfig(): Record<string, Service> {
  const res = spawnSync(
    "docker",
    [
      "compose",
      "--env-file",
      "/dev/null",
      "-f",
      "docker-compose.yml",
      "-f",
      "docker-compose.smoke.yml",
      "--profile",
      "*",
      "config",
      "--no-interpolate",
      "--format",
      "json",
    ],
    { encoding: "utf8" },
  );
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout).services;
}

const envOf = (svc: Service | undefined): Record<string, string> => {
  const env = svc?.environment ?? {};
  if (!Array.isArray(env)) return env;
  return Object.fromEntries(
    env.map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
};

const MINIO =
  "cgr.dev/chainguard/minio@sha256:3614fc2e165a6ac257b6481a0ce244522e3caeff331dae97ce80620cf1720486";
const MC =
  "cgr.dev/chainguard/minio-client@sha256:691a77d4c8d07b48e5a3a7c5b0fb33345ac405c5dfc925ba2daeb6b55f117fc9";

describe("smoke off-site set (docker-compose.smoke.yml)", () => {
  const services = smokeConfig();

  it("pins MinIO and its client to the B14 digests; MinIO keeps its data in memory", () => {
    expect(services.minio?.image).toBe(MINIO);
    expect(services.minio?.volumes ?? []).toEqual([]);
    expect(services.minio?.tmpfs?.[0]).toMatch(/^\/data/);
    expect(services.mc?.image).toBe(MC);
    expect(services.mc?.profiles).toEqual(["setup"]);
  });

  it("gives ops the MinIO writer key and endpoint; the age recipient comes per run", () => {
    expect(envOf(services.ops)).toMatchObject({
      BACKUP_S3_ENDPOINT: "http://minio:9000",
      BACKUP_S3_BUCKET: "spendgate-smoke",
      BACKUP_S3_ACCESS_KEY_ID: "smoke-writer",
      // Compose interpolation, kept literal: the `$` is escaped so no JS placeholder is meant.
      BACKUP_AGE_RECIPIENT: `\${BACKUP_AGE_RECIPIENT:-}`,
    });
  });

  it("checks off-site in a clean ops container without the backups volume (B4)", () => {
    const check = services["offsite-check"];
    expect(check?.image).toBe("spendgate-ops:smoke");
    expect(check?.profiles).toEqual(["smoke"]);
    const targets = (check?.volumes ?? []).map((v) => `${v.target}${v.read_only ? ":ro" : ""}`);
    expect(targets.sort()).toEqual(["/app/smoke-offsite-client.mjs:ro", "/app/var/storage:ro"]);
    const env = envOf(check);
    expect(env.RESTORE_S3_ACCESS_KEY_ID).toBe("smoke-reader");
    // The identity is handed to `compose run -e` from the host's memory, never written here.
    expect(Object.keys(env).filter((k) => k.includes("IDENTITY"))).toEqual([]);
  });
});

describe("CI smoke job (B14, #113)", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const job = ci.slice(ci.indexOf("\n  smoke:"));

  it("logs in to Docker Hub with a SHA-pinned action, only when the secret exists", () => {
    expect(job).toMatch(/uses: docker\/login-action@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/);
    expect(job).toContain(`DOCKERHUB_TOKEN: \${{ secrets.DOCKERHUB_TOKEN }}`);
    expect(job).toMatch(/if: env\.DOCKERHUB_TOKEN != ''\n/);
    expect(job.indexOf("docker/login-action")).toBeLessThan(job.indexOf("run: npm run smoke"));
  });
});

describe("MinIO policies (B5, B15)", () => {
  const actions = (file: string): string[] =>
    JSON.parse(readFileSync(file, "utf8")).Statement.flatMap((s: { Action: string[] }) => s.Action);

  it("lets the writer put, hide and list, and nothing that deletes a version or changes the bucket", () => {
    expect(actions("scripts/minio/writer-policy.json").sort()).toEqual([
      "s3:DeleteObject",
      "s3:GetBucketLocation",
      "s3:ListBucket",
      "s3:ListBucketVersions",
      "s3:PutObject",
    ]);
  });

  it("lets the reader get and list only", () => {
    expect(actions("scripts/minio/reader-policy.json").sort()).toEqual([
      "s3:GetBucketLocation",
      "s3:GetObject",
      "s3:GetObjectVersion",
      "s3:ListBucket",
      "s3:ListBucketVersions",
    ]);
  });
});
