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
  adb, sh, deviceInfo, summarizeInstrument, findApk, configureAdb, defaultAdbPath,
  Run, stamp, safe, logSnippet, writeReport,
} from '../../../src/adbCore';
import { actionable, Bounds, center, changes, describe, displays, El, formatTree, readTree, screenshot, select, Selector, TreeError } from './ui';
import { compare, cropResize, encodePng, Img, isBlank } from './png';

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
const SWITCHES = new Set(['diff', 'long', 'gone', 'log', 'test', 'no-grant']); // never take a value
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=', 2);
    if (v !== undefined) { flags[k] = v; } else if (!SWITCHES.has(k) && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) { flags[k] = argv[++i]; } else { flags[k] = true; }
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
  device displays                                 Logical number (for --display), size and name of every display
  device launch <package> [activity] [--display n]
  device stop <package>
  device tap <selector> [--long] [--diff]         Refuses when several elements match. --diff prints what changed
  device tap <x> <y> [--diff]                     Device pixels
  device wait-for <selector> [--gone] [--timeout 10]
  device scroll-to <selector> [--in <id>] [--dir down|up|left|right]
  device text <text>  |  device key <KEYCODE_…>  |  device swipe <x1> <y1> <x2> <y2> [ms]
  device back | home | wait <ms>
     <selector> = --text <t> | --id <id> | --desc <d>  [--near <text in the same row>] [--nth <n>] [--package <pkg>]  or --index <n> from ui-dump
  device instrument <testPackage> [--class <fqcn[#method]>] [--runner <runner>]
  device shell -- <read-only command>
  install-apk [--module app] [--test] [--apk <path>] [--no-grant]
  ui-dump [--package <pkg>] [--max 80] [--display n]
                                                  Screen list with states, windows, names of icons' rows, ⚠ touch targets < 76 dp
  screenshot [file.png] [--display n] [--region <x1,y1,x2,y2>]
                                                  PNG in device pixels; --region enlarges a part, e.g. an icon without a name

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
      const [els, info] = await Promise.all([readTree(num('display')), deviceInfo()]);
      if (num('display')) { // every display has its own density
        const d = (await sh(`wm density -d ${num('display')}`)).out.match(/(?:Override|Physical) density: (\d+)/g)?.pop()?.split(': ')[1];
        if (d) { info.density = Number(d); }
      }
      if (!els.length) { fail(`The UI tree of display ${num('display') ?? 0} is empty (screen off, secure window or wrong display). Try: device displays, screenshot`); }
      writeJson('ui.json', els);
      if (flag('package') && !els.some((e) => e.pkg === flag('package'))) { return out(`Nothing of ${flag('package')} is on the display. Shown now: ${[...new Set(els.map((e) => e.pkg))].join(', ')}`); }
      return out(`${info.automotive ? '' : '⚠ Not an Android Automotive build — results may not reflect the car.\n'}${formatTree(els, info.density, num('max') ?? 80, flag('package'))}`);
    }
    case 'screenshot': return screenshotCmd();
    case 'evidence': return evidenceCmd();
    default: fail(`Unknown command "${cmd}". Run: aas-tools help`);
  }
}

const numbers = (s: string, n: number, usage: string): number[] => {
  const v = s.split(/[,x ]+/).map(Number);
  if (v.length !== n || v.some((x) => !Number.isFinite(x))) { fail(`"${s}" is not valid, use ${usage}`); }
  return v;
};

async function screenshotCmd() {
  const display = num('display') ?? 0;
  const { img, png } = await screenshot(display);
  const full: Bounds = [0, 0, img.w, img.h];
  let region = full;
  if (flag('region')) {
    const [a, b, c, d] = numbers(flag('region')!, 4, '--region x1,y1,x2,y2 in device pixels').map(Math.round);
    region = [Math.max(0, a), Math.max(0, b), Math.min(img.w, c), Math.min(img.h, d)];
    if (region[2] - region[0] < 8 || region[3] - region[1] < 8) { fail(`--region is outside the screen (${img.w}x${img.h}) or too small`); }
  }
  const rw = region[2] - region[0], rh = region[3] - region[1];
  // A part is enlarged, so that small icons are clear.
  const scale = Math.min(1280 / Math.max(rw, rh), 6);
  const data = region === full ? png : encodePng(cropResize(img, region, Math.max(1, Math.round(rw * scale)), Math.max(1, Math.round(rh * scale))));
  const file = path.resolve(cwd, pos[0] ?? path.join('.aas', 'screens', `${stamp()}.png`));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  out([`${path.relative(cwd, file)}  ${region === full ? `${img.w}x${img.h}` : `area ${region.join(',')} of ${img.w}x${img.h}, enlarged ${scale.toFixed(1)}x`}${display ? ` on display ${display}` : ''}`,
    isBlank(img) ? '⚠ The whole picture has one colour: secure window (FLAG_SECURE), screen off, or nothing drawn yet.' : '',
  ].filter(Boolean).join('\n'));
}

const selector = (): Selector => ({ id: flag('id'), text: flag('text'), desc: flag('desc'), near: flag('near'), pkg: flag('package'), nth: num('nth') });
const hasSelector = (s: Selector) => s.id !== undefined || s.text !== undefined || s.desc !== undefined || s.near !== undefined;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The number is from the last ui-dump. It must still mean the same element. */
function byIndex(els: El[], n: number): El {
  const old = readJson<El[]>('ui.json', []).find((e) => e.n === n);
  if (!old) { fail(`There is no element ${n} in the last ui-dump. Run ui-dump first.`); }
  const same = els.filter((e) => e.label === old!.label && e.id === old!.id && e.cls === old!.cls && e.near === old!.near);
  const e = same.find((x) => x.b.join() === old!.b.join()) ?? (same.length === 1 ? same[0] : undefined);
  if (!e) { fail(`The screen changed since the last ui-dump, element ${n} is not there any more. Run ui-dump again.`); }
  return e!;
}

function one(els: El[], sel: Selector): El {
  let hits = select(els, sel);
  const usable = hits.filter(actionable);
  if (hits.length > 1 && usable.length === 1) { hits = usable; }
  if (!hits.length) { fail('No element matches. Run ui-dump; if it is visible but not in the tree, see references/ui-tree.md of the skill android-ui-automation.'); }
  if (hits.length > 1) { fail(`${hits.length} elements match, nothing was tapped. Add --near "<text in the same row>" or --nth <n>:\n${hits.slice(0, 12).map((e) => describe(e)).join('\n')}`); }
  return hits[0];
}

interface Look { els?: El[]; img?: Img }
async function look(display: number): Promise<Look> {
  const l: Look = {};
  try { l.els = await readTree(display); } catch (e) { if (!(e instanceof TreeError)) { throw e; } }
  try { l.img = (await screenshot(display)).img; } catch { /* a virtual display has no picture */ }
  return l;
}

function reportChange(a: Look, b: Look): string {
  const l: string[] = [];
  if (a.els && b.els) { const c = changes(a.els, b.els); l.push(c.length ? `tree changed:\n${c.join('\n')}` : 'tree: no change'); } else { l.push('tree: not available'); }
  if (a.img && b.img) { const d = compare(a.img, b.img); l.push(d.box ? `picture: ${(d.share * 100).toFixed(d.share < 0.01 ? 2 : 0)}% changed, inside ${d.box.join(',')}` : 'picture: no change'); }
  return l.join('\n');
}

async function deviceCmd() {
  const action = pos.shift();
  const display = num('display');
  const D = display !== undefined ? `-d ${display} ` : '';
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
    case 'displays': return out((await displays()).map((d) => `${d.id}: ${d.name} ${d.size}${d.physical ? '' : ` (virtual, no screenshot: ${d.unique})`}`).join('\n') || 'none found');
    case 'tap': {
      const sel = selector(), index = num('index');
      const before = flags.diff ? await look(display ?? 0) : undefined;
      let x: number, y: number, what: string;
      if (index !== undefined || hasSelector(sel)) {
        const els = before?.els ?? await readTree(display);
        const e = index !== undefined ? byIndex(els, index) : one(els, sel);
        [x, y] = center(e);
        what = `${describe(e)}${e.flags.includes('disabled') ? ' ⚠ it is disabled' : ''}`;
      } else {
        [x, y] = numbers(pos.join(' '), 2, 'device tap <x> <y>, or a selector such as --text');
        what = `(${x},${y})`;
      }
      const r = await sh(flags.long ? `input ${D}swipe ${x} ${y} ${x} ${y} 1000` : `input ${D}tap ${x} ${y}`);
      if (r.code !== 0 || /Error|Exception/.test(r.out)) { fail(`tap failed: ${r.out.slice(0, 400)}`); }
      out(`${flags.long ? 'long-pressed' : 'tapped'} ${what}`);
      if (before) { await sleep(700); out(reportChange(before, await look(display ?? 0))); }
      return;
    }
    case 'wait-for': {
      const sel = selector(), end = Date.now() + (num('timeout') ?? 10) * 1000;
      if (!hasSelector(sel)) { fail('usage: device wait-for --text <t> | --id <id> | --desc <d> [--gone] [--timeout sec]'); }
      let last = '';
      for (;;) {
        try {
          const hits = select(await readTree(display), sel);
          last = '';
          if (!!hits.length !== !!flags.gone) { return out(flags.gone ? 'gone' : describe(hits[0])); }
        } catch (e) { if (!(e instanceof TreeError)) { throw e; } last = e.message; }
        if (Date.now() > end) { return fail(`Timeout: ${flags.gone ? 'still there' : 'not found'}. ${last}`); }
        await sleep(300);
      }
    }
    case 'scroll-to': {
      const sel = selector(), dir = flag('dir') ?? 'down';
      if (!hasSelector(sel) || !['down', 'up', 'left', 'right'].includes(dir)) { fail('usage: device scroll-to --text <t> [--in <id>] [--dir down|up|left|right]'); }
      let seen = '';
      for (let i = 0; i < 40; i++) {
        const els = await readTree(display);
        const hit = select(els, sel)[0];
        if (hit) { return out(`${describe(hit)}${i ? ` after ${i} swipes` : ''}`); }
        const now = JSON.stringify(els.map((e) => [e.label, e.b]));
        if (now === seen) { return fail(`Not found, the end was reached after ${i - 1} swipes. Try --dir ${dir === 'down' ? 'up' : 'down'}.`); }
        seen = now;
        const area = (e: El) => (e.b[2] - e.b[0]) * (e.b[3] - e.b[1]);
        const box = els.filter((e) => (flag('in') ? e.id === flag('in') : e.flags.includes('scrollable') && (!sel.pkg || e.pkg === sel.pkg))).sort((a, b) => area(b) - area(a))[0];
        if (!box) { return fail(`Not found, and there is ${flag('in') ? `no element with id ${flag('in')}` : 'nothing scrollable in the tree'}.`); }
        const [x1, y1, x2, y2] = box.b, [cx, cy] = center(box);
        const vertical = dir === 'down' || dir === 'up', size = vertical ? y2 - y1 : x2 - x1;
        // Slow and less than one page, so that no item is skipped.
        const step = Math.round(size * 0.3) * (dir === 'down' || dir === 'right' ? 1 : -1);
        const p = vertical ? [cx, cy + step, cx, cy - step] : [cx + step, cy, cx - step, cy];
        await sh(`input ${display !== undefined ? `-d ${display} ` : ''}swipe ${p.join(' ')} 600`);
        await sleep(400);
      }
      return fail('Not found after 40 swipes.');
    }
    case 'text': {
      const t = pos.join(' ');
      if (!/^[\x20-\x7e]*$/.test(t)) { fail('adb can only type ASCII letters. Type other text by hand or with a test keyboard.'); }
      await sh(`input ${D}text '${t.replace(/ /g, '%s').replace(/'/g, `'\\''`)}'`); return out(`typed ${JSON.stringify(t)}`);
    }
    case 'key': await sh(`input ${D}keyevent ${pos[0] ?? 'KEYCODE_ENTER'}`); return out(`key ${pos[0]}`);
    case 'swipe': await sh(`input ${D}swipe ${pos.slice(0, 4).join(' ')} ${pos[4] ?? 300}`); return out('swiped');
    case 'back': await sh(`input ${D}keyevent KEYCODE_BACK`); return out('back');
    case 'home': await sh(`input ${D}keyevent KEYCODE_HOME`); return out('home');
    case 'wait': await sleep(Math.min(Number(pos[0] ?? 1000), 30000)); return out(`waited ${pos[0] ?? 1000}ms`);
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
    let ok = true;
    try { fs.writeFileSync(path.join(ev.dir, shot), (await screenshot(num('display'))).png); } catch (e) { ok = false; process.stderr.write(`${(e as Error).message}\n`); }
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

main().catch((e) => fail(e instanceof TreeError ? e.message : String(e?.stack ?? e)));
