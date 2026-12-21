import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tpl } from "./compose-config";

const USERNAME = tpl("username: #{{ secrets.DOCKERHUB_USERNAME }}");
const PASSWORD = tpl("password: #{{ secrets.DOCKERHUB_TOKEN }}");

// Static guarantees behind the CI workflow (AC14.7). The run itself is the CI job.
describe("CI (AC14.7)", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");

  it("runs a `smoke` job next to check and adr-gate, with the same action versions", () => {
    const job = ci.slice(ci.indexOf("\n  smoke:"));
    expect(job).toMatch(/^\n {2}smoke:\n {4}name: smoke\n/);
    expect(job).toContain("uses: actions/checkout@v4");
    expect(job).toContain("uses: actions/setup-node@v4");
    expect(job).toContain("run: npm run smoke");
    // ADR-0016 §9: the host signs the AC16.7 XML with xml-crypto before the stack starts.
    expect(job.indexOf("run: npm ci")).toBeGreaterThan(0);
    expect(job.indexOf("run: npm ci")).toBeLessThan(job.indexOf("run: npm run smoke"));
    expect(ci).toMatch(/\n {2}check:\n/);
    expect(ci).toMatch(/\n {2}adr-gate:\n/);
  });

  it("AC23B.10: check's postgres service pulls with credentials from the Docker Hub secrets", () => {
    const check = ci.slice(ci.indexOf("\n  check:"), ci.indexOf("\n    steps:"));
    expect(check).toContain(
      [
        "        image: postgres:18",
        "        credentials:",
        `          ${USERNAME}`,
        `          ${PASSWORD}`,
      ].join("\n"),
    );
  });

  it("AC23B.10: smoke always logs in to Docker Hub before any pull; no skip condition", () => {
    const job = ci.slice(ci.indexOf("\n  smoke:"));
    const login = job.slice(job.indexOf("- name: Docker Hub login"));
    const step = login.slice(0, login.indexOf("\n      - ", 1));
    expect(step).not.toMatch(/\bif:/);
    expect(step).toContain("uses: docker/login-action@");
    expect(step).toContain(USERNAME);
    expect(step).toContain(PASSWORD);
    expect(job.indexOf("- name: Docker Hub login")).toBeLessThan(job.indexOf("run: npm run smoke"));
  });
});
