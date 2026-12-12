#!/usr/bin/env node
// PreToolUse hook for Bash (#65). Files are written only with Edit/Write; this hook stops the
// shell routes around that rule and around the Edit deny rules / guard-paths.sh:
//   R1 in-place editors anywhere (sed -i, perl -i, ruby -i)
//   R2 interpreter code that writes files (python3 heredoc, node -e, untracked scratch scripts)
//   R3 > / >> / tee into a repository path git does not ignore
//   R4 file commands, git apply and git checkout/restore/rm on locked paths
// It parses the command text, so it protects against accidents, not deliberate evasion
// (CLAUDE.md "Known Limits"). Exit 2 blocks the call and stderr is shown to the agent.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parse } from "./guard-bash-parse.mjs";

const LOCKED_EXACT = [".claude/settings.json", ".claude/settings.local.json"];
const LOCKED_TREES = [
  ".claude/hooks",
  ".claude/skills",
  ".claude/agents",
  ".githooks",
  "docs/ROADMAP.md",
  "docs/MILESTONES.md",
  "docs/archive",
];
const COPY_NAME = /(_v2\.|_v3\.|\.bak$|\.orig$|_old\.|-old\.|\.tmp$)/;
const INTERP = /^(python[0-9.]*|node|nodejs|tsx|ts-node|bun|deno|perl|ruby|php|awk|gawk|mawk)$/;
const SCRIPT_EXT = /\.(py|js|mjs|cjs|ts|mts|cts|rb|pl|php|awk)$/;
const WRITE_API = [
  /\b(?:writeFile|appendFile|copyFile|truncate|symlink|rmdir|unlink)(?:Sync)?\s*\(/,
  /\b(?:renameSync|rmSync|cpSync|createWriteStream)\b/,
  /\bfs\w*\.(?:rename|rm|cp)\s*\(/,
  /\bopen(?:Sync)?\s*\([^\n]*?,\s*(?:mode\s*=\s*)?['"][rbt]*[wax+][rbt+]*['"]/,
  /\.open\s*\(\s*(?:mode\s*=\s*)?['"][rbt]*[wax+][rbt+]*['"]/,
  /\b(?:write_text|write_bytes|copyfile|copytree|rmtree)\s*\(/,
  /\bshutil\.(?:copy\w*|move)\s*\(/,
  /\bos\.(?:remove|unlink|rename|replace|rmdir|truncate)\s*\(/,
  /\.touch\s*\(/,
  /\bunlink\b/,
  /\bFile\.(?:write|open\s*\([^)]*['"][wa])|\bFileUtils\./,
  /\b(?:file_put_contents|fopen)\s*\(/,
];
// Language-specific forms that would misfire on other languages (python's print(a > b)).
const WRITE_BY_LANG = {
  awk: [/\bprintf?\b[^;}\n]*>\s*["$\w]/, /\bsystem\s*\(/],
  perl: [/\bopen\b[^;\n]*['"]\s*\+?>/, /\brename\b/],
};
const KEYWORDS = new Set(["if", "then", "else", "elif", "fi", "do", "done", "while", "until"]);
const SKIP_WORDS = new Set([...KEYWORDS, "{", "}", "!", "time", "case", "esac"]);

// ---------- repository helpers ----------
function git(root, args) {
  try {
    execFileSync("git", ["-C", root, ...args], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
// macOS: /tmp and /var are symlinks into /private; compare real paths, also for new files.
function real(p) {
  let head = p;
  const tail = [];
  while (!existsSync(head) && dirname(head) !== head) {
    tail.unshift(basename(head));
    head = dirname(head);
  }
  return join(realpathSync(head), ...tail);
}
function makeCtx(root, cwd) {
  const ctx = {
    root,
    cwd,
    abs(p) {
      const home = process.env.HOME ?? "";
      const q = p
        .replace(/^~(?=\/|$)/, home)
        .replace(/^\$\{?HOME\}?/, home)
        .replace(/^\$\{?PWD\}?/, ctx.cwd)
        .replace(/^\$\{?CLAUDE_PROJECT_DIR\}?/, root);
      if (q.includes("$")) return null;
      return real(isAbsolute(q) ? resolve(q) : resolve(ctx.cwd, q));
    },
    rel(abs) {
      const r = relative(root, abs);
      return r.startsWith("..") || isAbsolute(r) ? null : r === "" ? "." : r;
    },
    tracked: (rel) => git(root, ["ls-files", "--error-unmatch", "--", rel]),
    ignored: (rel) => git(root, ["check-ignore", "-q", "--no-index", "--", rel]),
  };
  return ctx;
}
function lockedRel(ctx, rel, ancestors) {
  if (rel === null) return false;
  const all = [...LOCKED_EXACT, ...LOCKED_TREES];
  if (LOCKED_EXACT.includes(rel)) return true;
  if (LOCKED_TREES.some((t) => rel === t || rel.startsWith(`${t}/`))) return true;
  if (rel.startsWith("drizzle/") && ctx.tracked(rel)) return true;
  if (!ancestors) return false;
  return rel === "." || all.some((t) => t.startsWith(`${rel}/`)) || rel === "drizzle";
}

// ---------- rules ----------
const block = (msg) => ({ msg });
const operands = (words) => words.filter((w) => !w.startsWith("-"));

function checkRedirTarget(ctx, target, how) {
  if (/^\/dev\//.test(target) || /^\d+$/.test(target)) return null;
  const abs = ctx.abs(target);
  const rel = abs && ctx.rel(abs);
  if (rel === null || rel === undefined) return null;
  if (lockedRel(ctx, rel, false)) return block(`${how} kilitli yola yaziyor (${rel})`);
  if (ctx.ignored(rel)) return null;
  return block(
    `${how} repodaki izlenen/kaynak yola yaziyor (${rel}); dosyalar yalniz Edit/Write ile yazilir`,
  );
}

// The flag that takes inline code, per interpreter (#74: perl's -p alone takes none).
function codeFlag(base, a) {
  if (base.startsWith("python")) return a === "-c";
  if (base === "perl" || base === "ruby") return /^-[a-zA-Z]*[eE]$/.test(a);
  if (base === "php") return a === "-r";
  return a === "-e" || a === "-p";
}

function interpreterCode(ctx, base, args, bodies) {
  const code = [...bodies];
  let script = null;
  for (let k = 0; k < args.length; k += 1) {
    const a = args[k];
    if (codeFlag(base, a) && k + 1 < args.length) {
      code.push(args[k + 1]);
      k += 1;
    } else if (/^[gm]?awk$/.test(base) && /^-[Fv]$/.test(a)) k += 1;
    else if (/^[gm]?awk$/.test(base) && a === "-f" && script === null) {
      script = args[k + 1] ?? null;
      k += 1;
    } else if (/^--(?:eval|print)=/.test(a)) code.push(a.slice(a.indexOf("=") + 1));
    else if (a === "--eval" || a === "--print") {
      code.push(args[k + 1] ?? "");
      k += 1;
    } else if (/^(?:eval|run)$/.test(a) && base === "deno" && k === 0) continue;
    else if (!a.startsWith("-") && script === null) script = a;
  }
  if (/^[gm]?awk$/.test(base) && script && !SCRIPT_EXT.test(script)) code.push(script);
  if (script && SCRIPT_EXT.test(script)) {
    const abs = ctx.abs(script);
    const rel = abs && ctx.rel(abs);
    const scratch = abs && (rel === null || ctx.ignored(rel));
    if (scratch && existsSync(abs) && statSync(abs).size < 2_000_000) {
      code.push(readFileSync(abs, "utf8"));
    }
  }
  return code;
}

function checkArgv(ctx, argv, redirs, bodies, depth) {
  let k = 0;
  while (k < argv.length && (SKIP_WORDS.has(argv[k]) || /^[A-Za-z_]\w*=/.test(argv[k]))) k += 1;
  for (;;) {
    const w = argv[k];
    if (w === "npx" || w === "bunx") {
      k += 1;
      while (k < argv.length && argv[k].startsWith("-"))
        k += ["-p", "--package"].includes(argv[k]) ? 2 : 1;
    } else if (w === "sudo" || w === "env" || w === "command" || w === "builtin" || w === "exec") {
      k += 1;
      while (k < argv.length && (argv[k].startsWith("-") || /^[A-Za-z_]\w*=/.test(argv[k]))) {
        k += ["-u", "-g", "-C", "-S"].includes(argv[k]) ? 2 : 1;
      }
    } else if (w === "nohup" || w === "nice" || w === "stdbuf") {
      k += 1;
      while (k < argv.length && argv[k].startsWith("-")) k += argv[k] === "-n" ? 2 : 1;
    } else if (w === "timeout") {
      k += 1;
      while (k < argv.length && argv[k].startsWith("-")) k += 1;
      k += 1;
    } else if (w === "xargs") {
      k += 1;
      while (k < argv.length && argv[k].startsWith("-")) {
        k += /^-[InPLdEs]$/.test(argv[k]) ? 2 : 1;
      }
    } else break;
  }
  const words = argv.slice(k);
  if (words.length === 0) return null;
  const base = basename(words[0]);
  const args = words.slice(1);

  if (base === "cd" || base === "pushd") {
    const abs = args[0] ? ctx.abs(args[0]) : null;
    if (abs) ctx.cwd = abs;
    return null;
  }
  if (/^(?:ba|z|da|k)?sh$/.test(base)) {
    const flag = args.findIndex((a) => /^-[a-zA-Z]*c$/.test(a));
    if (flag !== -1 && args[flag + 1] !== undefined) return checkText(ctx, args[flag + 1], depth);
  }
  if (base === "eval") return checkText(ctx, args.join(" "), depth);
  if (base === "find") {
    for (let s = 0; s < args.length; s += 1) {
      if (!/^-(?:exec|execdir|ok|okdir)$/.test(args[s])) continue;
      const end = args.findIndex((a, j) => j > s && (a === ";" || a === "+"));
      const r = checkArgv(ctx, args.slice(s + 1, end === -1 ? undefined : end), [], [], depth);
      if (r) return r;
    }
  }
  // R1: in-place editors
  if ((base === "sed" || base === "gsed") && args.some((a) => /^-[a-zA-Z]*i|^--in-place/.test(a))) {
    return block("sed -i ile yerinde duzenleme; dosyalar yalniz Edit/Write ile yazilir");
  }
  if (
    (base === "perl" || base === "ruby") &&
    args.some((a) => /^-(?![MmIx])[a-zA-Z0-9]*i/.test(a))
  ) {
    return block(`${base} -i ile yerinde duzenleme; dosyalar yalniz Edit/Write ile yazilir`);
  }
  // R2: interpreter code that writes files
  if (INTERP.test(base)) {
    const lang = /awk$/.test(base) ? "awk" : base === "perl" ? "perl" : "";
    const rules = [...WRITE_API, ...(WRITE_BY_LANG[lang] ?? [])];
    for (const code of interpreterCode(ctx, base, args, bodies)) {
      const hit = rules.find((re) => re.test(code));
      if (hit) {
        return block(
          `${base} ile dosya yazan kod (${hit.exec(code)[0].trim()}); dosyalar yalniz Edit/Write ile yazilir`,
        );
      }
    }
  }
  // R3: redirections and tee (bodies written into scripts are checked as interpreter code)
  for (const { target } of redirs) {
    const r = checkRedirTarget(ctx, target, "Yonlendirme (>)");
    if (r) return r;
    if (SCRIPT_EXT.test(target) && bodies.some((b) => WRITE_API.some((re) => re.test(b)))) {
      return block(
        `dosya yazan betik olusturuluyor (${target}); dosyalar yalniz Edit/Write ile yazilir`,
      );
    }
  }
  if (base === "tee") {
    for (const t of operands(args)) {
      const r = checkRedirTarget(ctx, t, "tee");
      if (r) return r;
    }
  }
  // R4: file commands and git on locked paths, copy names in the repository
  const relOf = (p) => {
    const abs = ctx.abs(p);
    return abs ? ctx.rel(abs) : null;
  };
  if (base === "git") {
    let g = 0;
    while (g < args.length && args[g].startsWith("-")) g += ["-C", "-c"].includes(args[g]) ? 2 : 1;
    const sub = args[g];
    const rest = args.slice(g + 1);
    if (
      (sub === "apply" || sub === "am") &&
      !rest.some((a) => /^--(?:check|stat|numstat|summary)$/.test(a))
    ) {
      return block(`git ${sub} ajana kapali; yamayi urun sahibi uygular`);
    }
    const indexOnly =
      sub === "restore" && rest.includes("--staged") && !rest.includes("--worktree");
    if (["checkout", "restore", "rm", "mv", "clean"].includes(sub) && !indexOnly) {
      const hit = operands(rest).find((p) => lockedRel(ctx, relOf(p), sub !== "mv"));
      if (hit) return block(`git ${sub} kilitli yola dokunuyor (${hit})`);
    }
    return null;
  }
  if (base === "patch" && !args.includes("--dry-run")) {
    return block("patch ajana kapali; yamayi urun sahibi uygular");
  }
  const destructive = ["rm", "rmdir", "unlink", "chmod", "chown", "truncate", "touch"];
  const movers = ["cp", "mv", "install", "ln", "rsync"];
  if (destructive.includes(base)) {
    const hit = operands(args).find((p) => lockedRel(ctx, relOf(p), base !== "touch"));
    if (hit) return block(`${base} kilitli yola dokunuyor (${hit})`);
  }
  if (base === "dd") {
    const of = args.find((a) => a.startsWith("of="));
    if (of) return checkRedirTarget(ctx, of.slice(3), "dd of=");
  }
  if (movers.includes(base)) {
    const ops = operands(args);
    const t = args.findIndex((a) => a === "-t" || a === "--target-directory");
    const dest = t !== -1 ? args[t + 1] : ops.at(-1);
    const touched = base === "mv" ? ops : [dest];
    const hit = touched.find((p) => p !== undefined && lockedRel(ctx, relOf(p), false));
    if (hit) return block(`${base} kilitli yola dokunuyor (${hit})`);
    const dRel = dest === undefined ? null : relOf(dest);
    if (dRel && COPY_NAME.test(dRel) && !ctx.ignored(dRel)) {
      return block(
        `Kopya veya gecici dosya olusturulamaz (${dRel}); mevcut dosyayi Edit ile guncelle`,
      );
    }
  }
  return null;
}

function checkText(ctx, text, depth = 0) {
  if (depth > 4) return block("ic ice kabuk derinligi asildi");
  for (const cmd of parse(text)) {
    for (const sub of cmd.subs) {
      const r = checkText(ctx, sub, depth + 1);
      if (r) return r;
    }
    const r = checkArgv(ctx, cmd.words, cmd.redirs, cmd.bodies, depth + 1);
    if (r) return r;
  }
  return null;
}

function main() {
  let input = "";
  process.stdin.on("data", (c) => {
    input += c;
  });
  process.stdin.on("end", () => {
    try {
      const data = JSON.parse(input || "{}");
      const command = data?.tool_input?.command;
      if (typeof command !== "string") process.exit(0);
      const cwd = data.cwd || process.cwd();
      // The checkout the command runs in (a worktree too); CLAUDE_PROJECT_DIR is the fallback.
      let root = process.env.CLAUDE_PROJECT_DIR ?? cwd;
      try {
        root = execFileSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }).trim();
      } catch {}
      const verdict = checkText(makeCtx(real(resolve(root)), real(resolve(cwd))), command);
      if (verdict) {
        process.stderr.write(`ENGELLENDI (guard-bash, #65): ${verdict.msg}.\n`);
        process.exit(2);
      }
      process.exit(0);
    } catch (err) {
      process.stderr.write(
        `ENGELLENDI (guard-bash, #65): ic hata, komut denetlenemedi: ${err?.message ?? err}\n`,
      );
      process.exit(2);
    }
  });
}
main();
