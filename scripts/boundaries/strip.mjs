// Shared source scanner for the gate scripts: blanks comments (and string contents) while
// preserving newlines, so regex rules report the right line and ignore text inside literals.

/**
 * Returns [code, bare]: `code` has comments blanked; `bare` additionally blanks string contents
 * (template `${...}` expressions stay visible as code). Newlines are preserved for line numbers.
 */
export function strip(src) {
  let code = "";
  let bare = "";
  let i = 0;
  const emit = (ch, inString) => {
    code += ch;
    bare += inString && ch !== "\n" ? " " : ch;
  };
  const blank = (ch) => {
    const out = ch === "\n" ? "\n" : " ";
    code += out;
    bare += out;
  };
  // Each entry is the brace depth of an open `${` expression inside a template literal.
  const templateExprs = [];
  let depth = 0;
  const readTemplate = () => {
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\" && i + 1 < src.length) {
        emit(src[i++], true);
        emit(src[i++], true);
      } else if (src[i] === "$" && src[i + 1] === "{") {
        emit(src[i++], false);
        emit(src[i++], false);
        templateExprs.push(depth);
        depth += 1;
        return;
      } else emit(src[i++], true);
    }
    if (i < src.length) emit(src[i++], false);
  };
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "/" && next === "/") {
      while (i < src.length && src[i] !== "\n") blank(src[i++]);
    } else if (ch === "/" && next === "*") {
      blank(src[i++]);
      blank(src[i++]);
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) blank(src[i++]);
      if (i < src.length) {
        blank(src[i++]);
        blank(src[i++]);
      }
    } else if (ch === '"' || ch === "'") {
      emit(src[i++], false);
      while (i < src.length && src[i] !== ch && src[i] !== "\n") {
        if (src[i] === "\\" && i + 1 < src.length) emit(src[i++], true);
        emit(src[i++], true);
      }
      if (i < src.length && src[i] === ch) emit(src[i++], false);
    } else if (ch === "`") {
      emit(src[i++], false);
      readTemplate();
    } else if (ch === "{") {
      depth += 1;
      emit(src[i++], false);
    } else if (ch === "}") {
      depth -= 1;
      emit(src[i++], false);
      if (templateExprs.length > 0 && templateExprs.at(-1) === depth) {
        templateExprs.pop();
        readTemplate();
      }
    } else {
      emit(src[i++], false);
    }
  }
  return [code, bare];
}

export const lineAt = (text, index) => text.slice(0, index).split("\n").length;
