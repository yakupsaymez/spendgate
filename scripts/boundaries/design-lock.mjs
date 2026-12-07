// AC7.3 design lock: outside tokens.css and src/client/ui/**, colours come only from tokens and
// spacing only from var(--…), 0 or auto; page components carry no inline `style` attribute.
// TSX/TS is read as an AST (rolldown/parseAst), so comments and look-alike text never trip it.
import { parseAst } from "rolldown/parseAst";

const EXEMPT = [/^src\/client\/tokens\.css$/, /^src\/client\/ui\//];
const MSG = "design lock (AC7.3)";

const RAW_COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|color-mix)\s*\(/i;
const HEX_LITERAL = /(?:^|[\s:,("'])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w-])/i;
const SPACING_PROP =
  /^(?:margin|padding|scroll-margin|scroll-padding|inset)(?:-[a-z-]+)?$|^(?:row-|column-)?gap$/;
const SPACING_WORD = /^(?:0|auto|var\(--[a-z0-9-]+\))$/;
// calc() may only combine var() tokens with operators and unitless factors.
const SPACING_CALC = /^calc\((?:\s*(?:var\(--[a-z0-9-]+\)|-?\d+(?:\.\d+)?|[-+*/])\s*)+\)$/;

const designLocked = (rel) => rel.startsWith("src/client/") && !EXEMPT.some((re) => re.test(rel));

const lineAt = (text, index) => text.slice(0, index).split("\n").length;

/** Splits a CSS value on top-level whitespace, keeping `calc( … )` and `var( … )` whole. */
function words(value) {
  const out = [];
  let cur = "";
  let depth = 0;
  for (const ch of value.trim()) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function checkCss(src, report) {
  // Comments become spaces of the same length, so offsets and line numbers stay true.
  const css = src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  // A declaration is `prop: value` ended by `;` or `}`; selectors and media queries end in `{`.
  for (const m of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/gi)) {
    const [, prop, value] = m;
    const line = lineAt(css, m.index);
    // Custom properties are checked too: tokens are only defined in the exempt tokens.css.
    if (RAW_COLOUR.test(value)) report(line, `${MSG}: raw colour "${value.trim()}"; use a token`);
    if (SPACING_PROP.test(prop.toLowerCase())) {
      const bad = words(value).find((w) => !SPACING_WORD.test(w) && !SPACING_CALC.test(w));
      if (bad) report(line, `${MSG}: ${prop} "${bad}"; use var(--sp-…), 0 or auto`);
    }
  }
}

function visit(node, fn) {
  if (Array.isArray(node)) {
    for (const n of node) visit(n, fn);
    return;
  }
  if (node === null || typeof node !== "object") return;
  if (typeof node.type === "string") fn(node);
  for (const key of Object.keys(node)) {
    if (key !== "type" && key !== "start" && key !== "end") visit(node[key], fn);
  }
}

const named = (key) =>
  (key?.type === "Identifier" || key?.type === "JSXIdentifier"
    ? key.name
    : key?.type === "Literal"
      ? key.value
      : null) === "style";

/**
 * Every way a page sets an inline style: the JSX attribute, a `style` key in any object (spread
 * props, createElement), `.style` on an element, and setAttribute("style", …).
 */
function isStyle(n) {
  if (n.type === "JSXAttribute" || (n.type === "Property" && !n.computed))
    return named(n.key ?? n.name);
  if (n.type === "MemberExpression" && !n.computed) return named(n.property);
  if (n.type === "CallExpression" && n.callee?.type === "MemberExpression") {
    const [first] = n.arguments ?? [];
    return (
      n.callee.property?.name === "setAttribute" &&
      first?.type === "Literal" &&
      first.value === "style"
    );
  }
  return false;
}

function checkScript(src, rel, report) {
  const lang = rel.endsWith(".tsx") ? "tsx" : "ts";
  const ast = parseAst(src, { lang }, rel);
  visit(ast, (n) => {
    if (isStyle(n)) {
      report(lineAt(src, n.start), `${MSG}: inline style attribute; use a class and tokens`);
    }
    const text =
      n.type === "Literal" && typeof n.value === "string"
        ? n.value
        : n.type === "TemplateElement"
          ? n.value?.cooked
          : null;
    if (text && (HEX_LITERAL.test(text) || RAW_COLOUR.test(text.replace(/#[\w-]+/g, "")))) {
      report(lineAt(src, n.start), `${MSG}: raw colour "${text}"; use a token`);
    }
  });
}

/** Reports design-lock violations of one repo-relative file through `report(line, message)`. */
export function checkDesignLock(rel, src, report) {
  if (!designLocked(rel)) return;
  if (rel.endsWith(".css")) checkCss(src, report);
  else if (/\.[mc]?tsx?$/.test(rel)) checkScript(src, rel, report);
}
