import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error — plain .mjs script module, no declarations
import * as rules from "../scripts/seal/runbook-rules.mjs";

// AC24.6 (ADR-0021 §3): every command in docs/RUNBOOK.md is run by the seal drill, by another named
// script, or is a registered exception; and every command names the database it goes to.

type Command = { id?: string; text: string; sections: string[]; line: number };
const runbook = rules.parseRunbook(readFileSync("docs/RUNBOOK.md", "utf8")) as {
  blocks: Command[];
  inline: Command[];
};
const map = JSON.parse(readFileSync("scripts/seal/runbook-map.json", "utf8"));
const files = {
  lineOf: (place: string) => {
    const [, file, line] = /^(.+):(\d+)$/.exec(place) ?? [];
    if (!file || !existsSync(file)) return null;
    return readFileSync(file, "utf8").split("\n")[Number(line) - 1]?.trim() || null;
  },
  tracked: (file: string) => execFileSync("git", ["ls-files", "--", file]).length > 0,
};

describe("docs/RUNBOOK.md", () => {
  it("has the blocks of installation, upgrade, rollback and off-site restore", () => {
    const names = runbook.blocks.flatMap((block) => block.sections);
    for (const section of rules.NO_EXCEPTION) expect(names).toContain(section);
  });

  it("every command is in the map, and the map holds nothing else", () => {
    expect(rules.mapProblems(runbook, map, files)).toEqual([]);
  });

  it("every command names its target", () => {
    const found = [...runbook.blocks, ...runbook.inline].flatMap(({ text, sections, line }) =>
      rules.commandProblems(text, sections).map((why: string) => `satır ${line}: ${why}`),
    );
    expect(found).toEqual([]);
  });

  it("every block is one chain that stops at the first error", () => {
    const found = runbook.blocks.flatMap(({ text, line }) =>
      rules.blockProblems(text).map((why: string) => `satır ${line}: ${why}`),
    );
    expect(found).toEqual([]);
  });
});

describe("the rules themselves", () => {
  const UP = "docker compose up -d --no-build";
  it.each([
    ["npm run backup", "backup üç argüman ister"],
    ['npm run backup -- "$DB" backups', "backup üç argüman ister"],
    ["npm run db:check", "DATABASE_URL= yok"],
    ['DATABASE_URL="$DB" npm run db:check && npm run db:migrate', "DATABASE_URL= yok"],
    ["npm run retention:mark", "DATABASE_URL= yok"],
    ["bash scripts/restore-drill.sh --from x", "PG_BASE_URL= yok"],
    ["npm run drill:restore", "PG_BASE_URL= yok"],
    ["DATABASE_URL=postgres://localhost/spendgate_dev npm run db:check", "hedef spendgate_dev"],
    ["psql postgres://a:b@127.0.0.1/x", "URL'de parola"],
    ['PGPASSWORD=x psql "$DB"', "PGPASSWORD=<değer>"],
    ["psql -c 'SELECT 1'", "psql hedefsiz"],
    ['psql "$DB" -c x && psql -c y', "psql hedefsiz"],
    ["createdb spendgate_geri", "createdb hedefsiz"],
    ["dropdb --if-exists spendgate_geri", "dropdb hedefsiz"],
    ["pg_restore --no-owner --dbname=x y", "pg_restore hedefsiz"],
    ["curl http://localhost:3200/healthz", "üretimin portu düz yazılmış"],
    ["psql postgres://a@127.0.0.1:5433/x", "üretimin portu düz yazılmış"],
    ["true && /usr/bin/docker ps", "mutlak yolla araç"],
    ["ls | xargs /bin/rm", "mutlak yolla araç"],
    ["X=1 /opt/homebrew/bin/node x", "mutlak yolla araç"],
    ['X="a b" Y=2 /bin/x', "mutlak yolla araç"],
    ['true && "/usr/bin/x"', "mutlak yolla araç"],
    ["! /usr/bin/nc x", "mutlak yolla araç"],
    ["echo x > var/../../y", "yönlendirme klasörün dışına çıkabilir"],
    ["echo x > '/tmp/y'", "yönlendirme klasörün dışına çıkabilir"],
    ["echo x > /tmp/y", "yönlendirme klasörün dışına çıkabilir"],
    ['echo x > "../y"', "yönlendirme klasörün dışına çıkabilir"],
    ['echo x > "$HOME/y"', "yönlendirme klasörün dışına çıkabilir"],
    ["psql \"$DB\" -c 'ALTER … RENAME TO a' -c 'ALTER … RENAME TO b'", "RENAME tek işlemde değil"],
  ])("refuses: %s", (text, why) => {
    expect(rules.commandProblems(text)).toEqual([why]);
  });

  it("asks for --pull never in the rollback section only", () => {
    const missing = ["geri dönüşte --pull never yok"];
    expect(rules.commandProblems(UP, ["x", "Geri dönüş"])).toEqual(missing);
    expect(rules.commandProblems(`${UP} --pull never`, ["x", "Geri dönüş"])).toEqual([]);
    expect(rules.commandProblems(UP, ["x", "Kurulum"])).toEqual([]);
  });

  it.each([
    ["true && # not\ntrue", "# açıklaması"],
    ["npm ci\ntrue", "&& ile bağlanmamış satır"],
    ["npm ci; true", "zincir ; ile kopuyor ya da yarım"],
    ["npm ci &&", "zincir ; ile kopuyor ya da yarım"],
    ["ls | tail -n 1", "boru hattında pipefail yok"],
    ['export X="$(cat yok)"', "export komutun hatasını yutar"],
    ["git checkout x &&\nnpm ci", "read, git checkout ya da git switch blokta son değil"],
    ["git switch main &&\ntrue", "read, git checkout ya da git switch blokta son değil"],
    ["read -rs K &&\ntrue", "read, git checkout ya da git switch blokta son değil"],
    ["read -r A &&\ngit checkout x", "read, git checkout ya da git switch blokta son değil"],
  ])("refuses the block: %s", (text, why) => {
    expect(rules.blockProblems(text)).toContain(why);
  });

  it("accepts reads at the end and a quoted | or #", () => {
    expect(rules.blockProblems("export A B &&\nread -r A &&\nread -rs B")).toEqual([]);
    expect(rules.blockProblems("grep -Ex 'api|ops' '# x'")).toEqual([]);
    expect(rules.blockProblems("(set -o pipefail && ls | tail -n 1)")).toEqual([]);
  });

  describe("the map", () => {
    const text = [
      ...[`## ${rules.NO_EXCEPTION[0]}`, "### Herhangi biri", "<!-- blok: A1 -->"],
      ...["```sh", "npm ci", "```", "Bakım: `docker ps x`."],
      ...["## Öbür", "Sonra `sudo pmset x`, `npm ci` ve `docker`."],
    ].join("\n");
    const good = {
      bloklar: { A1: ["K"] },
      komutlar: [
        { komut: "docker ps x", betik: "a.mjs:1", iz: "ps" },
        { komut: "sudo pmset x", istisna: "Makine ayarı.", kanit: "docs/k.md:2" },
        { komut: "npm ci", blok: "A1" },
      ],
    };
    const lines: Record<string, string> = { "docs/k.md:2": "koştu", "a.mjs:1": "ps" };
    const world = {
      lineOf: (place: string) => lines[place] ?? null,
      tracked: (file: string) => file === "docs/k.md",
    };
    type Entry = Record<string, unknown>;
    const problems = (change: (m: { bloklar: Entry; komutlar: Entry[] }) => void, on = text) => {
      const copy = structuredClone(good);
      change(copy);
      return rules.mapProblems(rules.parseRunbook(on), copy, world).join("\n");
    };
    const at = (i: number, entry: Entry) => (m: { komutlar: Entry[] }) => {
      m.komutlar[i] = { ...m.komutlar[i], ...entry };
    };

    it("passes when everything is covered; a bare tool name is not a command", () => {
      expect(problems(() => {})).toBe("");
    });

    it.each<[string, RegExp, (m: { bloklar: Entry; komutlar: Entry[] }) => void]>([
      ["a command not in the map", /haritada yok: sudo pmset x/, (m) => m.komutlar.splice(1, 1)],
      ["an entry with no way to run", /haritada yok: npm ci/, at(2, { blok: undefined })],
      ["a stale entry", /RUNBOOK'ta yok: rm x/, (m) => m.komutlar.push({ komut: "rm x" })],
      ["a block no run starts", /A1: hiçbir koşu/, (m) => Object.assign(m.bloklar, { A1: [] })],
      ["a block that is gone", /B2: blok yok/, (m) => Object.assign(m.bloklar, { B2: ["K"] })],
      ["a file:line that does not exist", /bunu koşmuyor/, at(0, { betik: "a.mjs:9" })],
      ["a line that does something else", /bunu koşmuyor/, at(0, { iz: "rm" })],
      ["a command its block lacks", /A1 bloğunda yok/, at(2, { komut: "npm ci", blok: "A1" })],
      ["an exception without a reason", /gerekçe yok/, at(1, { istisna: " " })],
      ["evidence that is not there", /kanıt git'te yok/, at(1, { kanit: "docs/k.md:9" })],
      ["evidence git does not track", /kanıt git'te yok/, at(1, { kanit: "a.mjs:1" })],
      [
        "an exception in the installation section",
        /bu bölümde istisna olamaz: docker ps x/,
        (m) => m.komutlar.splice(0, 1, { komut: "docker ps x", istisna: "x", kanit: "KANIT YOK" }),
      ],
    ])("fails on %s", (why, message, change) => {
      const on = why.includes("block lacks") ? text.replace("\nnpm ci\n", "\nnpm x\n") : text;
      expect(problems(change, on)).toMatch(message);
    });

    it("fails on a block without an id and on one id used twice", () => {
      const bare = text.replace("<!-- blok: A1 -->", "");
      expect(problems(() => {}, bare)).toContain("satır 4: bloğun kimliği yok");
      const twice = `${text}\n<!-- blok: A1 -->\n\`\`\`sh\nnpm ci\n\`\`\``;
      expect(problems(() => {}, twice)).toContain("aynı blok kimliği iki kez");
    });

    it.each(["bash", ""])("fails on commands in a fence it does not read: %j", (lang) => {
      const other = `${text}\n\`\`\`${lang}\nrm -r x\n\`\`\``;
      expect(problems(() => {}, other)).toBe("satır 10: çit sh ya da ini değil, okunmuyor");
      expect(problems(() => {}, `${text}\n\`\`\`ini\nA=b\n\`\`\``)).toBe("");
    });
  });
});
