/**
 * aas-tools — token-saving toolkit for Android Automotive skills (any coding agent).
 * Bundled to skills/aaos-toolkit/scripts/aas-tools.mjs (no dependencies; Node 18+).
 *
 * Usage: node aas-tools.mjs <command> [args]   (run `node aas-tools.mjs help`)
 */
import * as fs from 'fs';
import * as path from 'path';
import { spawn } from 'child_process';
import { isLogLine, trimLog, LogKind } from '../../../src/logTrimmer';
import { parseTokens, generate, TokenTarget } from '../../../src/designTokens';
import { findSymbol } from '../../../src/symbols';
import {
  adb, sh, deviceInfo, dumpUi, formatUi, findNode, summarizeInstrument, findApk, configureAdb, defaultAdbPath,
  Run, stamp, safe, screencap, logSnippet, writeReport,
} from '../../../src/adbCore';

declare const __VERSION__: string;
const VERSION = __VERSION__;
const cwd = process.cwd();
const stateDir = path.join(cwd, '.aas');
const statePath = (f: string) => path.join(stateDir, f);
const readJson = <T>(f: string, d: T): T => { try { return JSON.parse(fs.readFileSync(statePath(f), 'utf8')); } catch { return d; } };
const writeJson = (f: string, v: unknown) => { fs.mkdirSync(stateDir, { recursive: true }); fs.writeFileSync(statePath(f), JSON.stringify(v, null, 2)); };

// ------------------------------------------------------------ args
const argv = process.argv.slice(2);
const cmd = argv.shift() ?? 'help';
const flags: Record<string, string | boolean> = {};
const pos: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=', 2);
    if (v !== undefined) { flags[k] = v; } else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) { flags[k] = argv[++i]; } else { flags[k] = true; }
  } else { pos.push(a); }
}
const flag = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : undefined);
const num = (k: string) => (flag(k) !== undefined ? Number(flag(k)) : undefined);

const device = readJson<{ serial?: string }>('device.json', {});
configureAdb({
  adbPath: () => defaultAdbPath(flag('adb') ?? process.env.AAS_ADB ?? ''),
  serial: () => flag('serial') ?? process.env.ANDROID_SERIAL ?? device.serial ?? '',
});

const out = (s: string) => process.stdout.write(s.endsWith('\n') ? s : s + '\n');
const fail = (s: string, code = 1) => { process.stderr.write(s + '\n'); process.exit(code); };

function saveLog(text: string): string {
  const dir = path.join(stateDir, 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${stamp()}.log`);
  fs.writeFileSync(f, text);
  return path.relative(cwd, f);
}

function detectKind(lines: string[]): LogKind {
  const sample = lines.slice(0, 400);
  return sample.filter(isLogLine).length >= Math.max(5, sample.length * 0.3) ? 'logcat' : 'build';
}

function compact(raw: string, title: string, focus?: string, savedPath?: string): string {
  const lines = raw.split(/\r?\n/);
  if (lines.length <= 60) { return `${title} (${lines.length} lines, not trimmed)\n${raw}`; }
  const kind = detectKind(lines);
  const r = trimLog(lines, kind);
  let body = r.text;
  if (focus) {
    const f = focus.toLowerCase();
    const extra = lines.filter((l) => l.toLowerCase().includes(f) && !body.includes(l)).slice(0, 20);
    if (extra.length) { body += `\n--- lines matching "${focus}" ---\n${extra.join('\n')}`; }
  }
  const full = savedPath ?? saveLog(raw);
  return [`${title}: ${kind} log trimmed ${r.originalLines} → ${body.split('\n').length} lines.`,
    r.keyTokens.length ? `Key errors: ${r.keyTokens.join(', ')}` : '',
    `Full log: ${full} (read a line range only if needed)`, '', body].filter((x, i) => x || i === 3).join('\n');
}

function run(command: string, timeoutMs: number): Promise<{ code: number | null; out: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(command, { cwd, shell: true, env: process.env });
    let o = '';
    let timedOut = false;
    const add = (b: Buffer) => { o += b.toString(); if (o.length > 64e6) { o = o.slice(-32e6); } };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const t = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, timeoutMs);
    child.on('close', (code) => { clearTimeout(t); resolve({ code, out: o, timedOut }); });
    child.on('error', (e) => { clearTimeout(t); resolve({ code: -1, out: o + String(e), timedOut }); });
  });
}

const HELP = `aas-tools ${VERSION} — token-saving toolkit for Android Automotive skills

Code & logs
  trim-log <file> [--focus <pkg|tag|pid>]        Errors + relevant frames only (logcat, tombstone, ANR, Gradle, Soong, JUnit)
  read-symbol <file> <symbol>                     One function/method/class with line numbers
  run [--timeout <sec>] -- <command>              Run a build/test command, print only errors (full output saved)
  design-tokens <vars.json|-> [--target compose|xml] [--package <pkg>] [--out <dir>] [--prefix <p>]
                                                  Figma get_variable_defs JSON → Compose theme files / XML resources

Head unit / board (adb)
  device connect <ip[:port]>                      adb connect and remember the board (.aas/device.json)
  device info                                     Model, Android version, automotive?, displays, current user
  device launch <package> [activity] [--display n]
  device stop <package>
  device tap (--id <id> | --text <t> | --desc <d> | --index <n> | <x> <y>) [--display n]
  device text <text>  |  device key <KEYCODE_…>  |  device swipe <x1> <y1> <x2> <y2> [ms]
  device back | home | wait <ms>
  device instrument <testPackage> [--class <fqcn[#method]>] [--runner <runner>]
  device shell -- <read-only command>
  install-apk [--module app] [--test] [--apk <path>] [--no-grant]
  ui-dump [--package <pkg>] [--max 80] [--display n]  Compact screen list, ⚠ touch targets < 76 dp

Evidence
  evidence start <name> [--figma <url>]
  evidence capture <title> [--result pass|fail|info] [--note <text>] [--log --package <pkg>] [--display n]
  evidence finish                                 → evidence/<time>_<name>/report.md + report.html

Global: --serial <ip:port|serial>  --adb <path>   (env ANDROID_SERIAL, AAS_ADB)
`;

async function main() {
  switch (cmd) {
    case 'help': case '--help': case '-h': return out(HELP);
    case 'version': case '--version': return out(VERSION);

    case 'trim-log': {
      const f = pos[0] ?? fail('usage: trim-log <file> [--focus x]');
      const raw = fs.readFileSync(f as string, 'utf8');
      return out(compact(raw, f as string, flag('focus'), f as string));
    }
    case 'read-symbol': {
      const [f, symbol] = pos;
      if (!f || !symbol) { fail('usage: read-symbol <file> <symbol>'); }
      const src = fs.readFileSync(f, 'utf8');
      const lines = src.split(/\r?\n/);
      const hit = findSymbol(src, symbol, /\.py$/.test(f));
      if (!hit) {
        const name = symbol.split(/::|\./).pop()!;
        const refs = lines.map((l, i) => (l.includes(name) ? `${i + 1}: ${l.trim().slice(0, 160)}` : '')).filter(Boolean).slice(0, 15);
        return out(`No definition of "${symbol}" in ${f}. Lines mentioning it:\n${refs.join('\n') || '(none)'}`);
      }
      const end = Math.min(hit.end, hit.start + 299);
      return out(`${f} lines ${hit.start + 1}-${end + 1} of ${lines.length}:\n` + lines.slice(hit.start, end + 1).map((l, i) => `${hit.start + i + 1}| ${l}`).join('\n'));
    }
    case 'run': {
      const command = pos.join(' ');
      if (!command) { fail('usage: run [--timeout sec] -- <command>'); }
      const r = await run(command, (num('timeout') ?? 900) * 1000);
      const status = r.timedOut ? 'TIMED OUT' : `exit code ${r.code}`;
      if (r.code === 0 && !r.timedOut) {
        const lines = r.out.split(/\r?\n/).filter((l) => l.trim());
        out(`$ ${command}\n${status} — succeeded. Last lines:\n${lines.slice(-25).join('\n')}${lines.length > 25 ? `\nFull output: ${saveLog(r.out)}` : ''}`);
        return;
      }
      out(compact(r.out, `$ ${command}\n${status} — failed`));
      process.exitCode = 1;
      return;
    }
    case 'design-tokens': {
      const src = pos[0] ?? '-';
      const raw = src === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(src, 'utf8');
      const tokens = parseTokens(raw);
      const files = generate(tokens, (flag('target') as TokenTarget) ?? 'compose', flag('package'), flag('prefix'));
      const summary = `${tokens.colors.length} colors, ${tokens.dimens.length} dimensions, ${tokens.fonts.length} text styles${tokens.skipped.length ? `; skipped ${tokens.skipped.length}` : ''}`;
      if (!files.length) { return out(`No usable tokens (${summary}).`); }
      const dir = flag('out');
      if (dir) {
        for (const f of files) { const p = path.join(dir, f.path); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.content); }
        return out(`Wrote ${files.map((f) => path.join(dir, f.path)).join(', ')}\n${summary}`);
      }
      return out(`${summary}\n\n${files.map((f) => `// ${f.path}\n${f.content}`).join('\n')}`);
    }

    case 'device': return deviceCmd();
    case 'install-apk': {
      const apk = flag('apk') ? path.resolve(flag('apk')!) : findApk(cwd, flag('module') ?? 'app', !!flags.test);
      if (!apk || !fs.existsSync(apk)) { fail(`No ${flags.test ? 'androidTest ' : ''}APK found. Build first (./gradlew :${flag('module') ?? 'app'}:${flags.test ? 'assembleDebugAndroidTest' : 'assembleDebug'}) or pass --apk.`); }
      const info = await deviceInfo();
      const args = ['install', '-r', '-t', ...(flags['no-grant'] ? [] : ['-g']), '--user', 'current', apk!];
      const r = await adb(args, { timeoutMs: 180000 });
      const ok = /Success/.test(r.out);
      const ev = readJson<Run | null>('evidence-run.json', null);
      if (ev && !flags.test) { ev.apk = path.relative(cwd, apk!); ev.device = info; writeJson('evidence-run.json', ev); }
      out(`${ok ? 'Installed' : 'Install FAILED'}: ${path.relative(cwd, apk!)} → ${info.model} (${info.serial}) for the current user${ok ? '' : `\n${r.out.slice(-800)}`}`);
      if (!ok) { process.exitCode = 1; }
      return;
    }
    case 'ui-dump': {
      const display = num('display');
      const [nodes, info] = await Promise.all([dumpUi(display), deviceInfo()]);
      if (!nodes.length) { return out('UI dump is empty (screen off, secure window or uiautomator busy). Wait 1 s and retry.'); }
      return out(formatUi(nodes, info.density, info.automotive, num('max') ?? 80, flag('package')));
    }
    case 'evidence': return evidenceCmd();
    default: fail(`Unknown command "${cmd}". Run: aas-tools help`);
  }
}

async function deviceCmd() {
  const action = pos.shift();
  const display = num('display');
  switch (action) {
    case 'connect': {
      const host = pos[0] ?? fail('usage: device connect <ip[:port]>');
      const target = (host as string).includes(':') ? host as string : `${host}:5555`;
      const r = await adb(['connect', target], { noSerial: true, timeoutMs: 20000 });
      if (!/connected/i.test(r.out) || /failed|unable|cannot/i.test(r.out)) {
        fail(`adb connect ${target} failed: ${r.out}\nCheck: same network, adb over TCP enabled (adb tcpip 5555 via USB, or "ADB over network"), firewall.`);
      }
      writeJson('device.json', { serial: target });
      device.serial = target;
      const info = await deviceInfo();
      return out(`Connected ${target}: ${info.model}, Android ${info.android} (SDK ${info.sdk}), ${info.automotive ? 'Android Automotive' : 'NOT an automotive build'}, ${info.size} @ ${info.density}dpi`);
    }
    case 'info': {
      const info = await deviceInfo();
      const user = await sh('am get-current-user');
      const disp = await sh('dumpsys display | grep -E "mDisplayId=" | head -8');
      return out(`${JSON.stringify(info)}\ncurrent user: ${user.out}\n${disp.out}`);
    }
    case 'launch': {
      const [pkg, act] = pos;
      if (!pkg) { fail('usage: device launch <package> [activity]'); }
      const d = display !== undefined ? ` --display ${display}` : '';
      const r = act ? await sh(`am start -W${d} -n ${pkg}/${act}`) : await sh(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`);
      return out(r.out.split('\n').filter((l) => /Status|Activity|TotalTime|Error|Events injected|No activities/i.test(l)).join('\n') || r.out.slice(0, 400));
    }
    case 'stop': await sh(`am force-stop ${pos[0]}`); return out(`stopped ${pos[0]}`);
    case 'tap': {
      let x = pos[0] !== undefined ? Number(pos[0]) : undefined;
      let y = pos[1] !== undefined ? Number(pos[1]) : undefined;
      let what = `(${x},${y})`;
      if (x === undefined || y === undefined) {
        const nodes = await dumpUi(display);
        const n = findNode(nodes, { id: flag('id'), text: flag('text'), desc: flag('desc'), index: num('index') });
        if (!n) { fail('No node matches. Run: aas-tools ui-dump'); }
        x = Math.round((n!.b[0] + n!.b[2]) / 2); y = Math.round((n!.b[1] + n!.b[3]) / 2);
        what = `[${n!.idx}] ${n!.cls} "${n!.text || n!.desc || n!.id}" @(${x},${y})`;
      }
      const r = await sh(`input ${display !== undefined ? `-d ${display} ` : ''}tap ${x} ${y}`);
      return out(r.code === 0 ? `tapped ${what}` : `tap failed: ${r.out}`);
    }
    case 'text': {
      const t = pos.join(' ').replace(/ /g, '%s').replace(/(["'`\\$&|;<>()])/g, '\\$1');
      await sh(`input text "${t}"`); return out(`typed ${JSON.stringify(pos.join(' '))}`);
    }
    case 'key': await sh(`input keyevent ${pos[0] ?? 'KEYCODE_ENTER'}`); return out(`key ${pos[0]}`);
    case 'swipe': await sh(`input swipe ${pos.slice(0, 4).join(' ')} ${pos[4] ?? 300}`); return out('swiped');
    case 'back': await sh('input keyevent KEYCODE_BACK'); return out('back');
    case 'home': await sh('input keyevent KEYCODE_HOME'); return out('home');
    case 'wait': await new Promise((r) => setTimeout(r, Math.min(Number(pos[0] ?? 1000), 30000))); return out(`waited ${pos[0] ?? 1000}ms`);
    case 'instrument': {
      const pkg = pos[0] ?? fail('usage: device instrument <testPackage> [--class fqcn]');
      const cls = flag('class') ? ` -e class ${flag('class')}` : '';
      const r = await sh(`am instrument -w --user current${cls} ${pkg}/${flag('runner') ?? 'androidx.test.runner.AndroidJUnitRunner'}`, 30 * 60 * 1000);
      const s = summarizeInstrument(r.out);
      out(s);
      if (!s.startsWith('PASS')) { process.exitCode = 1; }
      return;
    }
    case 'shell': {
      const r = await sh(pos.join(' '));
      const lines = r.out.split('\n');
      if (lines.length > 200) { return out(compact(r.out, `adb shell ${pos.join(' ')}`)); }
      return out(r.out);
    }
    default: fail(`Unknown device action "${action}". Run: aas-tools help`);
  }
}

async function evidenceCmd() {
  const action = pos.shift();
  const base = path.resolve(cwd, process.env.AAS_EVIDENCE_DIR ?? 'evidence');
  let ev = readJson<Run | null>('evidence-run.json', null);
  if (action === 'start' || !ev) {
    const name = (action === 'start' ? pos.join(' ') : '') || 'ui-test';
    const dir = path.join(base, `${stamp()}_${safe(name)}`);
    fs.mkdirSync(dir, { recursive: true });
    ev = { name, dir, started: stamp(), figma: flag('figma'), steps: [] };
    try { ev.device = await deviceInfo(); } catch { /* device optional */ }
    writeJson('evidence-run.json', ev);
    if (action === 'start') { return out(`Evidence run started: ${path.relative(cwd, dir)}`); }
  }
  if (action === 'capture') {
    const title = pos.join(' ') || `Step ${ev.steps.length + 1}`;
    const n = ev.steps.length + 1;
    const result = (flag('result') as 'pass' | 'fail' | 'info') ?? 'info';
    const shot = `${String(n).padStart(2, '0')}_${safe(title)}.png`;
    const ok = await screencap(path.join(ev.dir, shot), num('display'));
    const log = flags.log || result === 'fail' ? await logSnippet(flag('package')) : undefined;
    ev.steps.push({ n, title, result, note: flag('note'), shot: ok ? shot : undefined, log, time: stamp() });
    writeJson('evidence-run.json', ev);
    writeReport(ev);
    return out(`Step ${n} "${title}" ${result} — screenshot ${ok ? path.relative(cwd, path.join(ev.dir, shot)) : 'FAILED'}${log ? `, ${log.split('\n').length} log lines` : ''}`);
  }
  if (action === 'finish') {
    const files = writeReport(ev);
    fs.rmSync(statePath('evidence-run.json'), { force: true });
    const failN = ev.steps.filter((s) => s.result === 'fail').length;
    return out(`Evidence ${failN ? 'FAIL' : 'PASS'} (${ev.steps.length} steps, ${failN} failed):\n${path.relative(cwd, files.md)}\n${path.relative(cwd, files.html)}`);
  }
  fail('usage: evidence start <name> | capture <title> [--result pass|fail] | finish');
}

main().catch((e) => fail(String(e?.stack ?? e)));
