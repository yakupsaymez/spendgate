// Static half of the skip gate (AC13B.1): finds every skip/only/todo/fixme/skipIf/runIf call in
// test code and the title of the test or describe block it applies to.
import { lineAt, strip } from "../boundaries/strip.mjs";

// `.each(...)` / `.for(...)` may follow: it.skip.each(table)("title", ...).
const SKIP_CALL = /\.\s*(skip|only|todo|fixme|skipIf|runIf)\s*(\.\s*(?:each|for)\s*)?\(/g;
const DECLARATION = /\b(?:it|test|describe|suite)(?:\s*\.\s*\w+)*\s*\(/g;
const FILE_LEVEL = "*";
// Vitest TestOptions: it("title", { skip: cond }, fn). Keys anywhere in the options object count.
const OPTION_KEY = /(?:^|[{,])\s*(skip|only|todo)\s*:/g;

/** Index just past the bracket that closes the one opened right before `open`. */
function closeParen(bare, open, o = "(", c = ")") {
  let depth = 1;
  let i = open;
  while (i < bare.length && depth > 0) {
    if (bare[i] === o) depth += 1;
    else if (bare[i] === c) depth -= 1;
    i += 1;
  }
  return i;
}

/** Reads a string literal starting at `i` (after whitespace) from the comment-free source. */
function literalAt(code, i) {
  const m = /^\s*(['"`])/.exec(code.slice(i));
  if (!m) return null;
  const start = i + m[0].length;
  const end = code.indexOf(m[1], start);
  return end === -1 ? null : code.slice(start, end);
}

/** Title of the nearest test/describe declaration that opens before `index`, else file level. */
function enclosingTitle(code, bare, index) {
  let title = FILE_LEVEL;
  for (const m of bare.matchAll(DECLARATION)) {
    if (m.index >= index) break;
    const open = m.index + m[0].length;
    if (/\.\s*(skipIf|runIf)\s*\($/.test(m[0])) continue;
    const t = literalAt(code, open);
    if (t !== null) title = t;
  }
  return title;
}

/**
 * Returns [{ line, kind, title }] for one file. `title` is the test or describe title the call
 * skips; a conditional skip outside any test (Playwright file-level `test.skip(cond)`) is "*".
 */
export function scanSkips(src) {
  const [code, bare] = strip(src);
  const found = [];
  for (const m of bare.matchAll(SKIP_CALL)) {
    const kind = m[1];
    const open = m.index + m[0].length;
    let title;
    if (kind === "skipIf" || kind === "runIf" || m[2]) {
      // it.skipIf(cond)("title", ...) / it.skip.each(table)("title", ...): the title follows
      // the first call.
      const after = closeParen(bare, open);
      title = /^\s*\(/.test(bare.slice(after))
        ? literalAt(code, after + bare.slice(after).indexOf("(") + 1)
        : null;
    } else {
      // it.skip("title") declares a test; test.skip(cond, "reason") / ctx.skip() skip the
      // enclosing test (or the whole file when no test encloses the call).
      title = literalAt(code, open);
      const declares = /\b(?:it|test|describe|suite)\s*\.\s*\w+\s*\($/.test(
        bare.slice(Math.max(0, m.index - 20), open),
      );
      if (title === null || !declares || /^\s*\)/.test(bare.slice(open))) {
        title = enclosingTitle(code, bare, m.index);
      }
    }
    found.push({ line: lineAt(bare, m.index), kind, title: title ?? FILE_LEVEL });
  }
  for (const m of bare.matchAll(DECLARATION)) {
    const open = m.index + m[0].length;
    const title = literalAt(code, open);
    if (title === null) continue;
    const afterTitle = code.indexOf(title, open) + title.length + 1;
    const brace = /^\s*,\s*\{/.exec(bare.slice(afterTitle));
    if (!brace) continue;
    const start = afterTitle + brace[0].length;
    const options = bare.slice(start - 1, closeParen(bare, start, "{", "}"));
    for (const k of options.matchAll(OPTION_KEY)) {
      found.push({ line: lineAt(bare, start - 1 + k.index), kind: k[1], title });
    }
  }
  return found;
}
