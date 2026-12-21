import { spawnSync } from "node:child_process";
import { expect } from "vitest";

// Writes compose/shell placeholders as #{...} to keep them out of noTemplateCurlyInString.
export const tpl = (text: string) => text.replaceAll("#{", "${");

export type Service = {
  build?: { target?: string };
  image?: string;
  pull_policy?: string;
  user?: string;
  ports?: unknown[];
  restart?: string;
  depends_on?: Record<string, { condition?: string }>;
  environment?: Record<string, string>;
  volumes?: { type: string; source?: string; target: string; read_only?: boolean }[];
};

export function config(...overrides: string[]): {
  services: Record<string, Service>;
  volumes?: Record<string, unknown>;
} {
  const files = ["-f", "docker-compose.yml", ...overrides.flatMap((o) => ["-f", o])];
  const res = spawnSync(
    "docker",
    [
      ...["compose", "--env-file", "/dev/null", ...files, "--profile", "*"],
      ...["config", "--no-interpolate", "--format", "json"],
    ],
    { encoding: "utf8" },
  );
  expect(res.status, res.stderr).toBe(0);
  return JSON.parse(res.stdout);
}
