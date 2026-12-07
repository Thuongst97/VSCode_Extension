import * as vscode from 'vscode';
import * as path from 'path';
import { spawn } from 'child_process';
import { isLogLine, trimLog, LogKind } from './logTrimmer';
import { parseTokens, generate, TokenTarget } from './designTokens';

/**
 * Language model tools for Copilot agent mode (and the "Lean" custom agent).
 * Each tool returns a compact result instead of the raw file / log / command output,
 * so the agent loop does not pay for thousands of noise lines on every turn.
 */

const SMALL_LOG_LINES = 60;
const MAX_SYMBOL_LINES = 300;

export interface ToolDeps {
  saveFullLog(text: string): Promise<string | undefined>;
  onSaved(originalChars: number, keptChars: number): void;
}

function text(s: string): vscode.LanguageModelToolResult {
  return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(s)]);
}

function resolvePath(p: string): vscode.Uri {
  if (path.isAbsolute(p)) {
    return vscode.Uri.file(p);
  }
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) {
    throw new Error(`Relative path "${p}" needs an open workspace folder.`);
  }
  return vscode.Uri.joinPath(root, p);
}

async function readText(p: string): Promise<string> {
  const bytes = await vscode.workspace.fs.readFile(resolvePath(p));
  return new TextDecoder('utf-8').decode(bytes);
}

export function detectKind(lines: string[]): LogKind {
  const sample = lines.slice(0, 400);
  const logcat = sample.filter(isLogLine).length;
  return logcat >= Math.max(5, sample.length * 0.3) ? 'logcat' : 'build';
}

/** Shared: trim a log and append the "full log saved at" line. */
async function compactLog(raw: string, deps: ToolDeps, title: string, focus?: string): Promise<string> {
  const lines = raw.split(/\r?\n/);
  if (lines.length <= SMALL_LOG_LINES) {
    return `${title} (${lines.length} lines, not trimmed)\n${raw}`;
  }
  const kind = detectKind(lines);
  const r = trimLog(lines, kind);
  let body = r.text;
  if (focus) {
    const f = focus.toLowerCase();
    const hits = lines.filter((l) => l.toLowerCase().includes(f)).slice(0, 20);
    const extra = hits.filter((h) => !body.includes(h));
    if (extra.length) {
      body += `\n--- lines matching "${focus}" ---\n` + extra.join('\n');
    }
  }
  const full = await deps.saveFullLog(raw);
  deps.onSaved(raw.length, body.length);
  return [
    `${title}: ${kind} log trimmed ${r.originalLines} → ${body.split('\n').length} lines by Token Guard.`,
    r.keyTokens.length ? `Key errors: ${r.keyTokens.join(', ')}` : '',
    full ? `Full log saved at: ${full} (read a line range of it only if the trimmed view is not enough).` : '',
    '',
    body,
  ].filter((x, i) => x || i === 3).join('\n');
}

// ---------------------------------------------------------------- trimLog
interface TrimLogInput { path?: string; text?: string; focus?: string }

export class TrimLogTool implements vscode.LanguageModelTool<TrimLogInput> {
  constructor(private deps: ToolDeps) {}
  async invoke(opts: vscode.LanguageModelToolInvocationOptions<TrimLogInput>): Promise<vscode.LanguageModelToolResult> {
    const { path: p, text: t, focus } = opts.input;
    if (!p && !t) {
      throw new Error('Give either "path" (log file) or "text" (pasted log).');
    }
    const raw = p ? await readText(p) : t!;
    return text(await compactLog(raw, this.deps, p ?? 'pasted log', focus));
  }
  prepareInvocation(opts: vscode.LanguageModelToolInvocationPrepareOptions<TrimLogInput>) {
    return { invocationMessage: `Trimming log ${opts.input.path ?? '(pasted text)'}` };
  }
}

// ---------------------------------------------------------------- readSymbol
interface ReadSymbolInput { path: string; symbol: string }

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

export class ReadSymbolTool implements vscode.LanguageModelTool<ReadSymbolInput> {
  constructor(private deps: ToolDeps) {}
  async invoke(opts: vscode.LanguageModelToolInvocationOptions<ReadSymbolInput>): Promise<vscode.LanguageModelToolResult> {
    const { path: p, symbol } = opts.input;
    const src = await readText(p);
    const lines = src.split(/\r?\n/);
    const hit = findSymbol(src, symbol, /\.py$/.test(p));
    if (!hit) {
      const name = symbol.split(/::|\./).pop()!;
      const refs = lines
        .map((l, i) => (l.includes(name) ? `${i + 1}: ${l.trim().slice(0, 160)}` : ''))
        .filter(Boolean)
        .slice(0, 15);
      return text(`No definition of "${symbol}" found in ${p} (${lines.length} lines). Lines mentioning it:\n${refs.join('\n') || '(none)'}`);
    }
    const end = Math.min(hit.end, hit.start + MAX_SYMBOL_LINES - 1);
    const body = lines.slice(hit.start, end + 1).map((l, i) => `${hit.start + i + 1}| ${l}`).join('\n');
    const more = end < hit.end ? `\n... (${hit.end - end} more lines, read lines ${end + 2}-${hit.end + 1} if needed)` : '';
    this.deps.onSaved(src.length, body.length);
    return text(`${p} lines ${hit.start + 1}-${end + 1} of ${lines.length} (only "${symbol}"):\n${body}${more}`);
  }
  prepareInvocation(opts: vscode.LanguageModelToolInvocationPrepareOptions<ReadSymbolInput>) {
    return { invocationMessage: `Reading ${opts.input.symbol} in ${opts.input.path}` };
  }
}

// ---------------------------------------------------------------- runTrimmed
interface RunInput { command: string; cwd?: string; timeoutSec?: number }

function run(cmd: string, cwd: string, timeoutMs: number, token: vscode.CancellationToken): Promise<{ code: number | null; out: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, { cwd, shell: true, env: process.env });
    let out = '';
    let timedOut = false;
    const add = (b: Buffer) => {
      out += b.toString();
      if (out.length > 64 * 1024 * 1024) { out = out.slice(-32 * 1024 * 1024); }
    };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, timeoutMs);
    const sub = token.onCancellationRequested(() => child.kill('SIGTERM'));
    child.on('close', (code) => { clearTimeout(timer); sub.dispose(); resolve({ code, out, timedOut }); });
    child.on('error', (e) => { clearTimeout(timer); sub.dispose(); resolve({ code: -1, out: out + String(e), timedOut }); });
  });
}

export class RunTrimmedTool implements vscode.LanguageModelTool<RunInput> {
  constructor(private deps: ToolDeps) {}
  async invoke(opts: vscode.LanguageModelToolInvocationOptions<RunInput>, token: vscode.CancellationToken): Promise<vscode.LanguageModelToolResult> {
    const { command, cwd, timeoutSec } = opts.input;
    const dir = cwd ? resolvePath(cwd).fsPath : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
    const r = await run(command, dir, Math.max(5, timeoutSec ?? 900) * 1000, token);
    const status = r.timedOut ? 'TIMED OUT' : `exit code ${r.code}`;
    const lines = r.out.split(/\r?\n/);
    if (r.code === 0 && !r.timedOut) {
      const tail = lines.filter((l) => l.trim()).slice(-25).join('\n');
      const full = lines.length > 25 ? await this.deps.saveFullLog(r.out) : undefined;
      this.deps.onSaved(r.out.length, tail.length);
      return text(`$ ${command}\n${status} — succeeded. Last lines:\n${tail}${full ? `\nFull output: ${full}` : ''}`);
    }
    return text(await compactLog(r.out, this.deps, `$ ${command}\n${status} — failed`));
  }
  prepareInvocation(opts: vscode.LanguageModelToolInvocationPrepareOptions<RunInput>) {
    return {
      invocationMessage: `Running \`${opts.input.command}\` (output trimmed by Token Guard)`,
      confirmationMessages: {
        title: 'Token Guard: run command?',
        message: new vscode.MarkdownString(`Run in ${opts.input.cwd ?? 'the workspace folder'}:\n\n\`\`\`sh\n${opts.input.command}\n\`\`\``),
      },
    };
  }
}

// ---------------------------------------------------------------- designTokens
interface DesignTokensInput { variables: unknown; target?: TokenTarget; packageName?: string; outputDir?: string; prefix?: string }

export class DesignTokensTool implements vscode.LanguageModelTool<DesignTokensInput> {
  async invoke(opts: vscode.LanguageModelToolInvocationOptions<DesignTokensInput>): Promise<vscode.LanguageModelToolResult> {
    const { variables, target = 'compose', packageName, outputDir, prefix } = opts.input;
    const tokens = parseTokens(variables);
    const files = generate(tokens, target, packageName, prefix);
    const summary = `${tokens.colors.length} colors, ${tokens.dimens.length} dimensions, ${tokens.fonts.length} text styles` +
      (tokens.skipped.length ? `; skipped ${tokens.skipped.length} (${tokens.skipped.slice(0, 5).join('; ')}${tokens.skipped.length > 5 ? '; …' : ''})` : '');
    if (!files.length) {
      return text(`No usable tokens found (${summary}). Pass the JSON object returned by Figma get_variable_defs.`);
    }
    if (outputDir) {
      const base = resolvePath(outputDir);
      for (const f of files) {
        const uri = vscode.Uri.joinPath(base, f.path);
        await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
        await vscode.workspace.fs.writeFile(uri, Buffer.from(f.content, 'utf8'));
      }
      const names = files.map((f) => `${outputDir.replace(/\/$/, '')}/${f.path}`);
      return text(`Wrote ${files.length} file(s): ${names.join(', ')}\n${summary}.\nUse these names in UI code instead of hard-coded values. Example: ${files[0].content.split('\n').find((l) => /val |<color|<dimen/.test(l))?.trim() ?? ''}`);
    }
    return text(`${summary}\n\n` + files.map((f) => `// ${f.path}\n${f.content}`).join('\n'));
  }
  prepareInvocation(opts: vscode.LanguageModelToolInvocationPrepareOptions<DesignTokensInput>) {
    const where = opts.input.outputDir;
    return where
      ? {
          invocationMessage: `Generating ${opts.input.target ?? 'compose'} design tokens in ${where}`,
          confirmationMessages: { title: 'Token Guard: write design token files?', message: new vscode.MarkdownString(`Write generated theme files under \`${where}\` (existing generated files are overwritten).`) },
        }
      : { invocationMessage: 'Converting Figma variables to Android tokens' };
  }
}

export function registerTools(deps: ToolDeps): vscode.Disposable[] {
  return [
    vscode.lm.registerTool('tokenGuard_trimLog', new TrimLogTool(deps)),
    vscode.lm.registerTool('tokenGuard_readSymbol', new ReadSymbolTool(deps)),
    vscode.lm.registerTool('tokenGuard_runTrimmed', new RunTrimmedTool(deps)),
    vscode.lm.registerTool('tokenGuard_designTokens', new DesignTokensTool()),
  ];
}
