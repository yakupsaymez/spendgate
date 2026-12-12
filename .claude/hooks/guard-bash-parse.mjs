// Shell text -> simple commands for guard-bash.mjs (#65). Not a full shell parser: it knows
// quotes, escapes, comments, ; && || | & ( ) $( ) backticks, redirections and heredoc bodies,
// which is enough to find the command words, the write targets and the inline code.
export function parse(src) {
  const cmds = [];
  let cur = { words: [], redirs: [], bodies: [] };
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
    if (cur.words.length || cur.redirs.length || cur.bodies.length) cmds.push(cur);
    cur = { words: [], redirs: [], bodies: [] };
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
      let j = i + 1;
      let s = "";
      while (j < src.length && src[j] !== '"') {
        if (src[j] === "\\" && '"\\$`'.includes(src[j + 1] ?? "")) j += 1;
        s += src[j];
        j += 1;
      }
      word = (word ?? "") + s;
      i = j + 1;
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
