import { describe, expect, it } from "vitest";
import { config } from "./compose-config";

describe("the live check's alert subject tag (#124)", () => {
  it("is fixed in the live check's api only; production and the smoke never pass the name", () => {
    // A merged `environment` can come back as `KEY=value` lines; both forms are read as a map.
    const api = (file?: string): Record<string, string> => {
      const env: unknown = config(file).services.api?.environment ?? {};
      if (!Array.isArray(env)) return env as Record<string, string>;
      return Object.fromEntries(
        env.map((l: string) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
      );
    };
    expect(api("docker-compose.livecheck.yml").ALERT_SUBJECT_TAG).toBe("livecheck");
    expect(api()).not.toHaveProperty("ALERT_SUBJECT_TAG");
    expect(api("docker-compose.smoke.yml")).not.toHaveProperty("ALERT_SUBJECT_TAG");
  });
});
