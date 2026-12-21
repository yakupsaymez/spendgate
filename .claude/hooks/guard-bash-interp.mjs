// guard-bash.mjs rule R2, split out at the 350-line cap (#77): which commands run interpreter code,
// the code they run (inline flags, heredoc bodies, scratch scripts) and the write APIs in it.
import { existsSync, readFileSync, statSync } from "node:fs";

export const INTERP = /^(python[0-9.]*|node|nodejs|tsx|ts-node|bun|deno|perl|ruby|php|awk|gawk|mawk)$/;
export const SCRIPT_EXT = /\.(py|js|mjs|cjs|ts|mts|cts|rb|pl|php|awk)$/;
export const WRITE_API = [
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
export const WRITE_BY_LANG = {
  awk: [/\bprintf?\b[^;}\n]*>\s*["$\w]/, /\bsystem\s*\(/],
  perl: [/\bopen\b[^;\n]*['"]\s*\+?>/, /\brename\b/],
};

// The flag that takes inline code, per interpreter (#74: perl's -p alone takes none).
function codeFlag(base, a) {
  if (base.startsWith("python")) return a === "-c";
  if (base === "perl" || base === "ruby") return /^-[a-zA-Z]*[eE]$/.test(a);
  if (base === "php") return a === "-r";
  return a === "-e" || a === "-p";
}

export function interpreterCode(ctx, base, args, bodies) {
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
