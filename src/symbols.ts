/** Find the definition range of a function / method / class in source text (no vscode imports). */
const DEF_RE = (s: string) =>
  new RegExp(
    String.raw`^\s*(?:(?:public|private|protected|internal|static|final|override|open|abstract|suspend|inline|virtual|const|export|async|data|sealed|inner)\s+)*` +
      String.raw`(?:fun|def|class|interface|object|enum|struct|function|void|val|var|[\w:<>,*&\s]+?)\s*[\s*&:]` +
      s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      String.raw`\s*(?:\(|<|:|\{|=|$)`,
  );

export function findSymbol(src: string, symbol: string, isPython: boolean): { start: number; end: number } | undefined {
  const lines = src.split(/\r?\n/);
  const name = symbol.includes('::') ? symbol.split('::').pop()! : symbol.split('.').pop()!;
  const re = DEF_RE(name);
  let start = lines.findIndex((l) => re.test(' ' + l) && !/^\s*(\/\/|#|\*)/.test(l) && !/;\s*$/.test(l));
  if (start < 0) {
    return undefined;
  }
  // include annotations / decorators / doc comment right above
  while (start > 0 && /^\s*(@|\/\/\/|\*|\/\*\*)/.test(lines[start - 1])) {
    start--;
  }
  let end = start;
  if (isPython) {
    const defLine = lines.findIndex((l, i) => i >= start && re.test(' ' + l));
    const indent = (lines[defLine].match(/^\s*/) ?? [''])[0].length;
    end = defLine;
    for (let i = defLine + 1; i < lines.length; i++) {
      const l = lines[i];
      if (l.trim() === '') { continue; }
      if ((l.match(/^\s*/) ?? [''])[0].length <= indent) { break; }
      end = i;
    }
  } else {
    let depth = 0;
    let opened = false;
    for (let i = start; i < lines.length; i++) {
      for (const ch of lines[i].replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/.*$/g, '')) {
        if (ch === '{') { depth++; opened = true; }
        if (ch === '}') { depth--; }
      }
      end = i;
      if (opened && depth <= 0) { break; }
      if (!opened && i > start && /[;=]\s*$|^\s*$/.test(lines[i]) && !/\)\s*$/.test(lines[i - 1] ?? '')) { break; }
    }
  }
  return { start, end };
}

