import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// #65: the PreToolUse Bash hook keeps file writes on Edit/Write and away from locked paths.
const HOOK = join(process.cwd(), ".claude/hooks/guard-bash.mjs");
let root = "";
let scratch = "";

function hook(command: string, cwd = root) {
  const res = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
  });
  return { status: res.status, stderr: res.stderr };
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "sg-guard-"));
  scratch = mkdtempSync(join(tmpdir(), "sg-guard-scratch-"));
  const files: Record<string, string> = {
    ".gitignore": "var/\n",
    "src/a.ts": "x\n",
    "docs/PRODUCT.md": "p\n",
    "docs/ROADMAP.md": "r\n",
    ".claude/settings.json": "{}\n",
    ".claude/hooks/guard-paths.sh": "#\n",
    "drizzle/0001_x.sql": "--\n",
    "scripts/tool.mjs": "import { writeFileSync } from 'node:fs';\n",
    "CLAUDE.md": "c\n",
  };
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args]);
  git("init", "-q");
  git("add", ".");
  git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
  mkdirSync(join(root, "var"));
  writeFileSync(join(root, "var/write.py"), "open('src/a.ts', 'w').write('x')\n");
  writeFileSync(join(root, "var/read.py"), "print(open('src/a.ts').read())\n");
  writeFileSync(
    join(scratch, "w.mjs"),
    "import fs from 'node:fs'; fs.writeFileSync('src/a.ts', 'y')\n",
  );
  writeFileSync(join(scratch, "r.mjs"), "import fs from 'node:fs'; fs.readFileSync('src/a.ts')\n");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(scratch, { recursive: true, force: true });
});

const BLOCKED: [string, string][] = [
  ["sed -i", "sed -i 's/a/b/' src/a.ts"],
  ["sed -i.bak with -e", "sed -i.bak -e 's/a/b/' src/a.ts"],
  ["sed clustered -Ei", "sed -Ei 's/a/b/' x"],
  ["gsed --in-place", "gsed --in-place 's/x/y/' f"],
  ["perl -pi", "perl -pi -e 's/a/b/' src/a.ts"],
  ["find -exec sed -i", "find src -name '*.ts' -exec sed -i 's/a/b/' {} \\;"],
  ["xargs sed -i", "git ls-files | xargs sed -i 's/a/b/'"],
  ["bash -c sed -i", `bash -c "sed -i 's/a/b/' src/a.ts"`],
  ["eval sed -i", `eval "sed -i s/a/b/ f"`],
  ["$( sed -i )", "echo $(sed -i s/a/b/ src/a.ts)"],
  ["python3 heredoc open w", "python3 - <<'EOF'\np = 'src/a.ts'\nopen(p, 'w').write('x')\nEOF"],
  ["python3 -c open w", `python3 -c "open('src/a.ts', 'w').write('x')"`],
  ["python3 write_text", `python3 -c "import pathlib; pathlib.Path('a').write_text('x')"`],
  ["python3 shutil.copy", "python3 - <<EOF\nimport shutil\nshutil.copy('a', 'b')\nEOF"],
  ["node -e writeFileSync", `node -e "require('fs').writeFileSync('src/a.ts', 'x')"`],
  ["node --eval= appendFileSync", `node --eval="fs.appendFileSync('x', 'y')"`],
  ["node heredoc", "node <<'EOF'\nrequire('fs').writeFileSync('src/a.ts', 'z')\nEOF"],
  ["ruby File.write", `ruby -e "File.write('src/a.ts', 'x')"`],
  ["awk print >", `awk '{print > "src/a.ts"}' src/a.ts`],
  ["ignored scratch script", "python3 var/write.py"],
  ["script outside the repo", "node SCRATCH/w.mjs"],
  ["npx tsx scratch script", "npx tsx SCRATCH/w.mjs"],
  ["heredoc into a writing script", "cat > SCRATCH/fix.py <<'EOF'\nopen('src/a.ts', 'w')\nEOF"],
  ["> tracked file", "echo x > src/a.ts"],
  [">> tracked doc", "echo x >> docs/PRODUCT.md"],
  ["> new source file", "printf '%s' x > src/new.ts"],
  ["heredoc > CLAUDE.md", "cat <<EOF > CLAUDE.md\nhi\nEOF"],
  ["> settings.json", "echo '{}' > .claude/settings.json"],
  ["tee tracked", "echo x | tee src/a.ts"],
  ["tee -a mixed targets", "echo x | tee -a var/ok.log src/a.ts"],
  ["cd then >", "cd src && echo x > a.ts"],
  ["$CLAUDE_PROJECT_DIR target", 'echo x > "$CLAUDE_PROJECT_DIR/src/a.ts"'],
  ["&> tracked", "echo x &> src/a.ts"],
  ["sh -c >", "sh -c 'echo x > src/a.ts'"],
  ["dd of=", "dd if=/dev/zero of=src/a.ts bs=1 count=1"],
  ["cp onto a hook", "cp SCRATCH/w.mjs .claude/hooks/guard-paths.sh"],
  ["mv ROADMAP away", "mv docs/ROADMAP.md SCRATCH/"],
  ["rm ROADMAP", "rm docs/ROADMAP.md"],
  ["chmod in hooks", "chmod +x .claude/hooks/new.sh"],
  ["rm committed migration", "rm drizzle/0001_x.sql"],
  ["cp to a _v2 copy", "cp src/a.ts src/a_v2.ts"],
  ["cp to a .bak copy", "cp src/a.ts src/a.ts.bak"],
  ["git apply", "git apply fix.patch"],
  ["git am", "git am x.patch"],
  ["patch", "patch -p1 < fix.patch"],
  ["git checkout -- .", "git checkout -- ."],
  ["git restore ROADMAP", "git restore docs/ROADMAP.md"],
  ["perl -p -e open > (#74)", `perl -p -e 'open(my $f, ">", "src/a.ts")' x`],
  ["awk -F with print >", `awk -F ',' '{print > "src/a.ts"}' x`],
  ["sed -i in quoted $( )", `echo "$(sed -i s/a/b/ src/a.ts)"`],
  ["> in quoted $( )", `echo "$(echo x > src/a.ts)"`],
];

const ALLOWED: [string, string][] = [
  ["npm run check", "npm run check"],
  ["pipe to tail", "npm run check 2>&1 | tail -40"],
  ["fd duplication and /dev/null", "git diff --stat > /dev/null 2>&1"],
  ["sed -n", "sed -n '1,20p' src/a.ts"],
  ["sed to stdout", "sed 's/a/b/' src/a.ts"],
  ["> ignored path", "npm run check > var/check.log 2>&1"],
  ["> outside the repo", "echo x > SCRATCH/x.txt"],
  ["tee outside the repo", "cat src/a.ts | tee SCRATCH/copy"],
  ["python3 comparison", `python3 -c "print(3 > 2)"`],
  ["python3 read heredoc", "python3 - <<'EOF'\nprint(open('src/a.ts').read())\nprint(1 > 0)\nEOF"],
  ["node -e read", `node -e "console.log(require('fs').readFileSync('src/a.ts', 'utf8'))"`],
  ["tracked project script", "node scripts/tool.mjs"],
  ["reading scratch script", "node SCRATCH/r.mjs"],
  ["reading ignored script", "python3 var/read.py"],
  ["git apply --check", "git apply --check fix.patch"],
  ["git restore --staged", "git restore --staged src/a.ts"],
  ["git checkout -b", "git checkout -b slice/16-x"],
  ["quoted > in a commit message", "git commit -m 'sed -i > src/a.ts'"],
  [
    "PR body heredoc",
    `gh pr create --body "$(cat <<'EOF'\n## Gözlenen tuhaflıklar\nyok > x\nEOF\n)"`,
  ],
  ["byte copy into fixtures", "cp SCRATCH/r.mjs tests/fixtures/b.xml"],
  ["heredoc into a non-script", "cat > SCRATCH/note.md <<'EOF'\nopen('x', 'w')\nEOF"],
  ["awk print", "awk '{print $1}' src/a.ts"],
  ["perl -ne", "perl -ne 'print if /x/' src/a.ts"],
  ["comment", "echo done # > src/a.ts"],
  ["patch --dry-run", "patch --dry-run -p1 < x"],
  ["rehearsal pipe", "pg_dump --format=custom spendgate_dev | pg_restore -d spendgate_dev_copy"],
  ["drizzle-kit", "npx drizzle-kit generate"],
  [
    "quoted command in a PR body heredoc (#75)",
    `gh pr create --body "$(cat <<'EOF'\nKomut: "echo x > CLAUDE.md" engellendi (\nEOF\n)"`,
  ],
  ["node -p read", `node -p "require('fs').readFileSync('src/a.ts', 'utf8')"`],
];

describe("guard-bash PreToolUse hook (#65)", () => {
  it.each(BLOCKED)("blocks %s", (_name, command) => {
    const res = hook(command.replaceAll("SCRATCH", scratch));
    expect(res.status, res.stderr).toBe(2);
    expect(res.stderr).toContain("ENGELLENDI (guard-bash, #65)");
  });

  it.each(ALLOWED)("allows %s", (_name, command) => {
    const res = hook(command.replaceAll("SCRATCH", scratch));
    expect(res.status, res.stderr).toBe(0);
  });

  it("names the path and the rule in the reason", () => {
    expect(hook("echo x > src/a.ts").stderr).toContain("(src/a.ts); dosyalar yalniz Edit/Write");
  });

  it("lets a call without a command through", () => {
    const res = spawnSync(process.execPath, [HOOK], { input: "{}", encoding: "utf8" });
    expect(res.status).toBe(0);
  });
});
