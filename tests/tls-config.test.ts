import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/server/env";

// Static guarantees behind the `tls` profile (ADR-0014, AC21.1–AC21.3). The live run is the
// TLS live check (`npm run smoke -- --livecheck up --tls`), which checks 308, /healthz and the
// cookie flags through the proxy itself.
type Service = {
  image?: string;
  profiles?: string[];
  ports?: { host_ip?: string; published?: string; target: number }[];
  environment?: Record<string, string | null>;
  volumes?: { type: string; source?: string; target: string; read_only?: boolean }[];
};

function config(files: string[], env: Record<string, string> = {}) {
  const args = ["compose", "--env-file", "/dev/null"];
  for (const f of files) args.push("-f", f);
  args.push("--profile", "tls", "config", "--format", "json");
  const res = spawnSync("docker", args, {
    encoding: "utf8",
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      POSTGRES_PASSWORD: "x",
      ...env,
    },
  });
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout) as { services: Record<string, Service> };
}

const caddyfile = readFileSync("Caddyfile", "utf8");
const code = caddyfile
  .split("\n")
  .map((line) => line.replace(/#.*$/, "").trim())
  .filter(Boolean);

describe("Caddyfile (ADR-0014 §1, §2, §8)", () => {
  it("terminates TLS with the local CA and proxies to the API only", () => {
    expect(code).toContain("{$SPENDGATE_TLS_HOST} {");
    expect(code).toContain("tls internal");
    expect(code).toContain("reverse_proxy api:3000");
    expect(code.filter((l) => l.startsWith("reverse_proxy"))).toHaveLength(1);
    expect(code).toContain("admin off");
    expect(code).not.toContain("file_server");
  });

  it("has no access log and excludes the error log, which prints the full URI", () => {
    // The only `log` is the global default logger, and it drops http.log.error.
    expect(code.filter((l) => /^log\b/.test(l))).toEqual(["log default {"]);
    expect(code).toContain("exclude http.log.error");
  });
});

describe("tls profile in docker-compose.yml (ADR-0014 §1, AC14.5)", () => {
  const base = config(["docker-compose.yml"]).services;

  it("the proxy exists only in the tls profile, pinned by version and digest", () => {
    expect(base.proxy?.profiles).toEqual(["tls"]);
    expect(base.proxy?.image).toMatch(/^caddy:2\.\d+\.\d+-alpine@sha256:[0-9a-f]{64}$/);
    const ports = (base.proxy?.ports ?? []).map((p) => [p.published, p.target]);
    expect(ports).toEqual([
      ["80", 80],
      ["443", 443],
    ]);
    expect(base.proxy?.volumes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ target: "/etc/caddy/Caddyfile", read_only: true }),
        expect.objectContaining({ type: "volume", source: "caddy_data", target: "/data" }),
      ]),
    );
  });

  it("without the TLS variables the API keeps its loopback origin and trusts no proxy", () => {
    expect(base.api?.environment?.APP_ORIGIN).toBe("http://localhost:3200");
    expect(base.api?.environment?.TRUST_PROXY).toBe("false");
  });

  it("the TLS live-check set: https origin, proxy trusted, Mailpit on loopback only", () => {
    const tls = config(
      ["docker-compose.yml", "docker-compose.livecheck.yml", "docker-compose.livecheck-tls.yml"],
      {
        SPENDGATE_TLS_HOST: "host-a.local",
        SPENDGATE_APP_ORIGIN: "https://host-a.local",
        SPENDGATE_TRUST_PROXY: "true",
      },
    ).services;
    expect(tls.api?.environment?.APP_ORIGIN).toBe("https://host-a.local");
    expect(tls.api?.environment?.TRUST_PROXY).toBe("true");
    expect(tls.proxy?.environment?.SPENDGATE_TLS_HOST).toBe("host-a.local");
    expect(tls.mailpit?.ports).toEqual([expect.objectContaining({ host_ip: "127.0.0.1" })]);
    for (const name of ["api", "postgres", "mailpit"]) {
      for (const p of tls[name]?.ports ?? []) expect(p.host_ip, name).toBe("127.0.0.1");
    }
  });
});

// K23C.1 (#108): behind the proxy every client shares its address, so without proxy trust they
// would all share one rate-limit bucket. The API refuses to start instead.
describe("a TLS host needs proxy trust (AC23C.6)", () => {
  const PROD = {
    NODE_ENV: "production",
    APP_ORIGIN: "https://host-a.local",
    SMTP_HOST: "smtp",
    DATABASE_URL: "postgres://db:5432/spendgate",
    FILE_STORAGE_DIR: "/app/var/storage",
    ANTHROPIC_API_KEY: "sk-prod",
    ANTHROPIC_MODEL: "claude-opus-5-5",
    COMPANY_TAX_ID: "1234567890",
    ALERT_CHANNEL: "disabled",
  };
  const TLS = { ...PROD, SPENDGATE_TLS_HOST: "host-a.local" };
  const MESSAGE =
    "SPENDGATE_TLS_HOST is set: SPENDGATE_TRUST_PROXY=true is required in .env (the API reads it as TRUST_PROXY)";

  it.each([
    ["false", { TRUST_PROXY: "false" }],
    ["empty", { TRUST_PROXY: "" }],
    ["unset", {}],
  ])("refuses to start when TRUST_PROXY is %s", (_name, trust) => {
    expect(() => loadEnv({ ...TLS, ...trust })).toThrow(MESSAGE);
  });

  it("starts with the host and proxy trust", () => {
    expect(loadEnv({ ...TLS, TRUST_PROXY: "true" }).trustProxy).toBe(true);
  });

  it.each([
    ["unset", {}],
    ["empty", { SPENDGATE_TLS_HOST: "" }],
  ])("starts as before when the host is %s, whatever TRUST_PROXY says", (_name, host) => {
    expect(loadEnv({ ...PROD, ...host }).trustProxy).toBe(false);
    expect(loadEnv({ ...PROD, ...host, TRUST_PROXY: "false" }).trustProxy).toBe(false);
    expect(loadEnv({ ...PROD, ...host, TRUST_PROXY: "true" }).trustProxy).toBe(true);
  });

  it("docker-compose.yml passes the host to the API, empty by default", () => {
    const hostOf = (env: Record<string, string>) =>
      config(["docker-compose.yml"], env).services.api?.environment?.SPENDGATE_TLS_HOST;
    expect(hostOf({})).toBe("");
    expect(hostOf({ SPENDGATE_TLS_HOST: "host-a.local" })).toBe("host-a.local");
  });
});

describe("mailpit image (AC23B.12, #109)", () => {
  const MAILPIT =
    "axllent/mailpit:v1.34.1@sha256:1c0beb8db617aa61841cfcbb166529a6c246f606059038e3b0bf08d609fbfb3d";

  it("mailpit is pinned by version and index digest in every merged set", () => {
    const sets = [
      ["docker-compose.yml"],
      ["docker-compose.yml", "docker-compose.smoke.yml"],
      ["docker-compose.yml", "docker-compose.livecheck.yml"],
      ["docker-compose.yml", "docker-compose.livecheck.yml", "docker-compose.livecheck-tls.yml"],
      ["docker-compose.yml", "docker-compose.seal.yml"],
    ];
    for (const files of sets) {
      const image = config(files).services.mailpit?.image;
      expect(image, files.join(" + ")).toBe(MAILPIT);
      expect(image).toMatch(/^axllent\/mailpit:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/);
    }
  });
});
