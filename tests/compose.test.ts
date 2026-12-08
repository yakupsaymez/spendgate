import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const compose = readFileSync("docker-compose.yml", "utf8");
// Writes compose/shell placeholders as #{...} to keep them out of noTemplateCurlyInString.
const tpl = (text: string) => text.replaceAll("#{", "${");

/** Every `- "host:container"` entry under a `ports:` key. */
function publishedPorts(yaml: string): string[] {
  const out: string[] = [];
  let inPorts = false;
  for (const line of yaml.split("\n")) {
    if (/^\s+ports:\s*$/.test(line)) {
      inPorts = true;
      continue;
    }
    const entry = /^\s+-\s+"?([^"\s]+)"?\s*$/.exec(line);
    if (inPorts && entry) out.push(entry[1] as string);
    else inPorts = false;
  }
  return out;
}

describe("docker-compose.yml (ADR-0007)", () => {
  it("publishes every port on loopback only, the API included", () => {
    const ports = publishedPorts(compose);
    expect(ports).toHaveLength(3);
    for (const p of ports) expect(p, p).toMatch(/^127\.0\.0\.1:/);
    expect(ports).toContain(tpl("127.0.0.1:#{SPENDGATE_HTTP_PORT:-3200}:3000"));
  });

  it("builds APP_ORIGIN from the same port the API publishes", () => {
    expect(compose).toContain(tpl("APP_ORIGIN: http://localhost:#{SPENDGATE_HTTP_PORT:-3200}"));
  });
});

describe("scripts/pg-env.sh reads .env passwords the way docker compose does", () => {
  const passwordFrom = (envFile: string, pgpassword = "") => {
    const dir = mkdtempSync(join(tmpdir(), "spendgate-pgenv-"));
    try {
      writeFileSync(join(dir, ".env"), envFile);
      const run = spawnSync(
        "bash",
        [
          "-c",
          tpl('. scripts/pg-env.sh; load_pgpassword "$1"; printf %s "#{PGPASSWORD:-}"'),
          "_",
          dir,
        ],
        { encoding: "utf8", env: { PATH: process.env.PATH, PGPASSWORD: pgpassword } },
      );
      return run.stdout;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("turns `$$` into one literal `$` and strips surrounding quotes", () => {
    expect(passwordFrom("POSTGRES_PASSWORD=a$$b$$\n")).toBe("a$b$");
    expect(passwordFrom('POSTGRES_PASSWORD="quoted pw"\n')).toBe("quoted pw");
  });

  it("leaves an already exported PGPASSWORD alone", () => {
    expect(passwordFrom("POSTGRES_PASSWORD=from-env-file\n", "exported")).toBe("exported");
  });
});
