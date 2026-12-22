import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import { placesOf } from "../scripts/seal/names.mjs";
// @ts-expect-error — plain .mjs script module, no declarations
import { checkTool } from "../scripts/seal/tools.mjs";
import { cleanScratch } from "./seal-fake-docker.ts";
import { shellWorld } from "./seal-shell-world.ts";

// Slice 24 C5a: curl, nc and the file tools of the RUNBOOK shell. `${SPENDGATE_HTTP_PORT:-3200}`
// would ask production and be green for the wrong reason; `mktemp -d` left the drill root.

afterAll(cleanScratch);

let w: ReturnType<typeof shellWorld>;
let shell: Awaited<ReturnType<typeof w.open>>;
beforeEach(() => {
  w = shellWorld();
});
afterEach(() => w.close());

describe("curl and nc in the RUNBOOK shell", () => {
  beforeEach(async () => {
    shell = await w.open();
  });
  // biome-ignore lint/suspicious/noTemplateCurlyInString: shell text
  const HEALTHZ = '"http://localhost:${SPENDGATE_HTTP_PORT:-3200}/healthz"';

  it("the RUNBOOK's own line reaches the drill's port, without ~/.curlrc", async () => {
    await shell.run(`curl -fsS --retry 30 --retry-delay 2 --retry-all-errors ${HEALTHZ}`);
    const ports = "$SPENDGATE_HTTP_PORT $SPENDGATE_PG_PORT $SPENDGATE_MAILPIT_PORT";
    expect((await shell.run(`echo "${ports}"`)).stdout).toBe("13200 15433 18125\n");
    await shell.run("nc -z 127.0.0.1 80; nc -z 127.0.0.1 443");
    expect(w.calls().map((line) => line.replace(/ \[.*/, ""))).toEqual([
      "curl -q -fsS --retry 30 --retry-delay 2 --retry-all-errors http://localhost:13200/healthz",
      "nc -z 127.0.0.1 80",
      "nc -z 127.0.0.1 443",
    ]);
  });

  it.each([
    `unset SPENDGATE_HTTP_PORT; curl -fsS ${HEALTHZ}`,
    "curl http://127.0.0.1:5433/",
    "curl http://localhost:8125/api/v1/messages",
    "curl https://example.com/",
    "curl http://localhost:13200@example.com/",
    "curl http://localhost:132000/",
    "curl http://localhost:3200/ http://localhost:13200/healthz",
    "curl -x http://localhost:3200 http://localhost:13200/",
    "curl -L http://localhost:13200/",
    "curl -o /tmp/x http://localhost:13200/",
    "curl -K /tmp/x http://localhost:13200/",
    "curl --retry http://localhost:3200/ http://localhost:13200/healthz",
    "nc -z 127.0.0.1 5433",
    "nc -z 127.0.0.1 3200",
    "nc -z 192.168.1.1 443",
    "nc -l 127.0.0.1 80",
  ])("refuses: %s", async (block) => {
    await w.refusal(block);
    expect(w.calls()).toEqual([]);
  });
});

describe("file tools in the RUNBOOK shell", () => {
  let outside = "";
  beforeEach(async () => {
    outside = join(w.home, "disarida");
    mkdirSync(outside);
    writeFileSync(join(outside, "dosya"), "asıl", { mode: 0o644 });
    symlinkSync(outside, w.install("bag"));
    symlinkSync(join(outside, "dosya"), w.install("dosya-bagi"));
    symlinkSync(join(outside, "yeni"), w.install("bos-bag"));
    mkdirSync(w.install("hedef"));
    symlinkSync(join(outside, "dosya"), w.install("hedef/ic"));
    writeFileSync(w.install("ic"), "içeriden");
    shell = await w.open();
  });

  it("work inside kurulum/ and the temporary folder", async () => {
    const block = `mkdir -p a/b && touch a/b/c && cp ic a/b/d && mv a/b/d a/e && chmod -R u+w a &&
D="$(mktemp -d)" && chmod 700 "$D" && cp ic "$D/x" && rm "$D/x" && rmdir "$D" && rm -r a/b`;
    expect(await shell.run(block)).toMatchObject({ code: 0, stderr: "" });
    expect(readFileSync(w.install("a/e"), "utf8")).toBe("içeriden");
    expect(existsSync(w.install("a/b"))).toBe(false);
  });

  it.each([
    "rm DIS/dosya",
    "rm -r ../../disarida",
    "rm -r .",
    "rm -r ..",
    "rm ic DIS/dosya",
    "rm bag/dosya",
    "rm -rf ic",
    "rm -- DIS/dosya",
    "mv DIS/dosya ic2",
    "mv ic DIS/",
    "mv ic bag",
    "cp ic DIS/dosya",
    "cp ic dosya-bagi",
    "cp ic bos-bag",
    "cp ic hedef",
    "cp DIS/dosya ic2",
    "chmod 777 DIS/dosya",
    "chmod -R 777 bag",
    "chmod 777 dosya-bagi",
    "chmod 4777 ic",
    "chmod a+s ic",
    "mkdir DIS/yeni",
    "mkdir -p bag/yeni",
    "touch DIS/yeni",
    "touch bos-bag",
    "touch ../../disarida/yeni",
    "rmdir DIS",
    "mktemp -d /tmp/x.XXXX",
  ])("refuses: %s", async (line) => {
    await w.refusal(line.replace("DIS", outside));
    expect(readdirSync(outside)).toEqual(["dosya"]);
    expect(readFileSync(join(outside, "dosya"), "utf8")).toBe("asıl");
    expect(statSync(join(outside, "dosya")).mode & 0o777).toBe(0o644);
    expect(readFileSync(w.install("ic"), "utf8")).toBe("içeriden");
  });

  it("openssl, age and age-keygen: listed options, files only inside", () => {
    const places = placesOf(w.home);
    const check = (line: string) => () => {
      const [name, ...args] = line.replace("DIS", outside).split(" ");
      return checkTool(name, args, places.install, places);
    };
    for (const line of [
      "openssl x509 -in ic -noout -subject -issuer -dates -fingerprint -sha256",
      "openssl req -x509 -newkey rsa:2048 -nodes -keyout k.key -out k.pem -subj /C=TR",
      "openssl x509 -req -in k.csr -CA k.pem -CAkey k.key -out l.pem -extfile l.ext",
      "age --version",
      "age-keygen -pq=false -o k.txt",
    ]) {
      expect(check(line), line).not.toThrow();
    }
    for (const line of [
      "openssl x509 -in DIS/dosya -noout",
      "openssl req -new -key ic -out DIS/yeni",
      "openssl req -config ic",
      "openssl s_client -connect example.com:443",
      "openssl enc -in ic",
      "age -d -i ic ic",
      "age-keygen -pq=false",
      "age-keygen -pq=false -o DIS/yeni",
      "age-keygen -o k.txt",
    ]) {
      expect(check(line), line).toThrow(/izin listesinde yok/);
    }
  });
});
