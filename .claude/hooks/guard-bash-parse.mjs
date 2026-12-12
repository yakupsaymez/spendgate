// Shell text -> simple commands for guard-bash.mjs (#65). Not a full shell parser: it knows
// quotes, escapes, comments, ; && || | & ( ) $( ) backticks, redirections and heredoc bodies,
// which is enough to find the command words, the write targets and the inline code.
export function parse(src) {
  const cmds = [];
  let cur = { words: [], redirs: [], bodies: [], subs: [] };
  let word = null;
  let redir = null;
  const heredocs = [];
  const endWord = () => {
    if (word === null) return;
    if (redir) {
      if (redir === "<<" || redir === "<<-") heredocs.push({ delim: word, cmd: cur });
      else if (redir === "<<<") cur.bodies.push(word);
      else if (!redir.startsWith("<")) cur.redirs.push({ op: redir, target: word });
      redir = null;
    } else cur.words.push(word);
    word = null;
  };
  const endCmd = () => {
    endWord();
    if (cur.words.length || cur.redirs.length || cur.bodies.length || cur.subs.length) {
      cmds.push(cur);
    }
    cur = { words: [], redirs: [], bodies: [], subs: [] };
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      endCmd();
      i += 1;
      for (const h of heredocs.splice(0)) {
        const lines = [];
        while (i < src.length) {
          const nl = src.indexOf("\n", i);
          const line = src.slice(i, nl === -1 ? src.length : nl);
          i = nl === -1 ? src.length : nl + 1;
          if (line.replace(/^\t+/, "") === h.delim) break;
          lines.push(line);
        }
        h.cmd.bodies.push(lines.join("\n"));
      }
    } else if (c === " " || c === "\t") {
      endWord();
      i += 1;
    } else if (c === "'") {
      const end = src.indexOf("'", i + 1);
      word = (word ?? "") + src.slice(i + 1, end === -1 ? src.length : end);
      i = end === -1 ? src.length : end + 1;
    } else if (c === '"') {
      const dq = readDq(src, i + 1);
      word = (word ?? "") + dq.text;
      cur.subs.push(...dq.subs);
      i = dq.end;
    } else if (c === "\\") {
      if (src[i + 1] !== "\n") word = (word ?? "") + (src[i + 1] ?? "");
      i += 2;
    } else if (c === "#" && word === null) {
      while (i < src.length && src[i] !== "\n") i += 1;
    } else if (c === ">" || c === "<" || (c === "&" && src[i + 1] === ">")) {
      if (word !== null && /^\d+$/.test(word) && !redir) word = null;
      else endWord();
      if (src[i + 1] === "(") {
        endCmd();
        i += 2;
        continue;
      }
      const op = /^(?:&>>|&>|>>|>\||>&|>|<<<|<<-|<<|<&|<>|<)/.exec(src.slice(i))[0];
      i += op.length;
      if (op === ">&" || op === "<&") {
        while (/[\d-]/.test(src[i] ?? "")) i += 1;
        continue;
      }
      redir = op === ">|" ? ">" : op;
    } else if (";&|()`".includes(c) || (c === "$" && src[i + 1] === "(")) {
      endCmd();
      i += c === "$" ? 2 : 1;
    } else {
      word = (word ?? "") + c;
      i += 1;
    }
  }
  endCmd();
  return cmds;
}

// "…" starting at i (after the opening quote). $(…) and `…` inside are returned as subs so the
// caller checks them as commands; their own quotes and heredoc bodies stay inside them (#75).
function readDq(src, i) {
  let j = i;
  let text = "";
  const subs = [];
  while (j < src.length && src[j] !== '"') {
    if (src[j] === "\\" && '"\\$`'.includes(src[j + 1] ?? "")) {
      text += src[j + 1];
      j += 2;
    } else if (src[j] === "$" && src[j + 1] === "(") {
      const end = subEnd(src, j + 2);
      subs.push(src.slice(j + 2, end - 1));
      text += src.slice(j, end);
      j = end;
    } else if (src[j] === "`") {
      const close = src.indexOf("`", j + 1);
      const end = close === -1 ? src.length : close + 1;
      subs.push(src.slice(j + 1, end - 1));
      text += src.slice(j, end);
      j = end;
    } else {
      text += src[j];
      j += 1;
    }
  }
  return { text, subs, end: j + 1 };
}

// Index just past the ")" that closes a $( whose body starts at i: quotes, nested parentheses
// and heredoc bodies (which may hold unbalanced quotes and parentheses) are skipped.
function subEnd(src, i) {
  let j = i;
  let depth = 1;
  const delims = [];
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") j += 2;
    else if (c === "'") {
      const close = src.indexOf("'", j + 1);
      j = close === -1 ? src.length : close + 1;
    } else if (c === '"') j = readDq(src, j + 1).end;
    else if (c === "<" && src.startsWith("<<", j) && src[j + 2] !== "<") {
      const m = /^<<-?\s*(['"]?)([^\s'"<>;&|()]+)\1/.exec(src.slice(j));
      if (m) delims.push(m[2]);
      j += m ? m[0].length : 2;
    } else if (c === "\n" && delims.length > 0) {
      j += 1;
      for (const d of delims.splice(0)) {
        while (j < src.length) {
          const nl = src.indexOf("\n", j);
          const line = src.slice(j, nl === -1 ? src.length : nl);
          j = nl === -1 ? src.length : nl + 1;
          if (line.replace(/^\t+/, "") === d) break;
        }
      }
    } else {
      if (c === "(") depth += 1;
      if (c === ")") depth -= 1;
      j += 1;
      if (depth === 0) return j;
    }
  }
  return src.length;
}
