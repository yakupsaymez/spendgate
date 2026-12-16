import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const compose = readFileSync("docker-compose.yml", "utf8");
// Writes compose/shell placeholders as #{...} to keep them out of noTemplateCurlyInString.
const tpl = (text: string) => text.replaceAll("#{", "${");

describe("docker-compose.yml (ADR-0007)", () => {
  // The loopback-only rule for every published port lives in scripts/check-ports.mjs (AC14.5).
  it("builds APP_ORIGIN from the same port the API publishes, unless the TLS origin is given", () => {
    expect(compose).toContain(
      tpl("APP_ORIGIN: #{SPENDGATE_APP_ORIGIN:-http://localhost:#{SPENDGATE_HTTP_PORT:-3200}}"),
    );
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
