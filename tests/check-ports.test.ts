import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// AC14.5: every published port is bound to 127.0.0.1; only the TLS-profile reverse proxy may open
// 80/443 beyond loopback. The script reads `docker compose config --no-interpolate`.
const SCRIPT = join(process.cwd(), "scripts/check-ports.mjs");
const roots: string[] = [];

// Writes template placeholders as #{...} to keep fixture source out of noTemplateCurlyInString.
const tpl = (code: string) => code.replaceAll("#{", "${");

function compose(services: string): string {
  const root = mkdtempSync(join(tmpdir(), "sg-ports-"));
  roots.push(root);
  writeFileSync(join(root, "compose.yml"), tpl(`services:\n${services}`));
  return root;
}

function run(root: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  const res = spawnSync(process.execPath, [SCRIPT, "--root", root, ...args], {
    encoding: "utf8",
    env,
  });
  return { status: res.status, output: `${res.stdout}${res.stderr}` };
}

const check = (services: string) => run(compose(services), ["-f", "compose.yml"]);

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("check-ports (AC14.5)", () => {
  it("passes on the repository's compose sets (base, base+smoke, base+livecheck)", () => {
    const res = run(process.cwd(), []);
    expect(res.output).toMatch(/check-ports: .* OK/);
    expect(res.status).toBe(0);
  });

  it("passes while the Docker daemon is unreachable (config is client-side)", () => {
    const res = run(process.cwd(), [], {
      ...process.env,
      DOCKER_HOST: "unix:///nonexistent/docker.sock",
    });
    expect(res.status).toBe(0);
  });

  it("accepts loopback ports in short and long syntax", () => {
    const res = check(`
  api:
    image: x
    ports: ["127.0.0.1:#{HTTP_PORT:-3200}:3000"]
  mailpit:
    image: x
    ports:
      - target: 8025
        published: "8125"
        host_ip: 127.0.0.1
`);
    expect(res.output).toMatch(/OK/);
    expect(res.status).toBe(0);
  });

  it("accepts the TLS profile's reverse proxy on 443 and 80 beyond loopback", () => {
    const res = check(`
  proxy:
    image: x
    profiles: ["tls"]
    ports: ["0.0.0.0:443:443", "80:80"]
`);
    expect(res.status).toBe(0);
  });

  it.each([
    ["no host IP", `  postgres:\n    image: x\n    ports: ["5432:5432"]\n`, "postgres"],
    ["container port only", `  api:\n    image: x\n    ports: ["3000"]\n`, "api"],
    ["0.0.0.0", `  api:\n    image: x\n    ports: ["0.0.0.0:3200:3000"]\n`, "api"],
    ["IPv6 any", `  api:\n    image: x\n    ports: ["[::]:3200:3000"]\n`, "api"],
    [
      "host IP from a variable",
      `  api:\n    image: x\n    ports: ["#{BIND_IP:-127.0.0.1}:3200:3000"]\n`,
      "api",
    ],
    [
      "long syntax 0.0.0.0",
      `  mailpit:\n    image: x\n    ports:\n      - target: 8025\n        published: "8125"\n        host_ip: 0.0.0.0\n`,
      "mailpit",
    ],
    [
      "API in the TLS profile",
      `  api:\n    image: x\n    profiles: ["tls"]\n    ports: ["0.0.0.0:443:3000"]\n`,
      "api",
    ],
    [
      "PostgreSQL in the TLS profile",
      `  postgres:\n    image: x\n    profiles: ["tls"]\n    ports: ["0.0.0.0:5433:5432"]\n`,
      "postgres",
    ],
    [
      "Mailpit in the TLS profile on 443",
      `  mailpit:\n    image: x\n    profiles: ["tls"]\n    ports: ["0.0.0.0:443:443"]\n`,
      "mailpit",
    ],
    [
      "proxy outside the TLS profile",
      `  proxy:\n    image: x\n    ports: ["0.0.0.0:443:443"]\n`,
      "proxy",
    ],
    [
      "TLS proxy on 8080",
      `  proxy:\n    image: x\n    profiles: ["tls"]\n    ports: ["0.0.0.0:8080:8080"]\n`,
      "proxy",
    ],
    ["host network", `  api:\n    image: x\n    network_mode: host\n`, "api"],
  ])("rejects %s", (_name, services, service) => {
    const res = check(services);
    expect(res.status).toBe(1);
    expect(res.output).toContain(`${service}:`);
  });

  it("never prints interpolated values (.env secrets)", () => {
    const root = compose(`
  api:
    image: x
    environment:
      PASSWORD: #{SMOKE_SECRET:?required}
    ports: ["0.0.0.0:3200:3000"]
`);
    writeFileSync(join(root, ".env"), "SMOKE_SECRET=dotenv-secret-value\n");
    const res = run(root, ["-f", "compose.yml"], {
      ...process.env,
      SMOKE_SECRET: "shell-secret-value",
    });
    expect(res.status).toBe(1);
    expect(res.output).not.toContain("shell-secret-value");
    expect(res.output).not.toContain("dotenv-secret-value");
  });
});
