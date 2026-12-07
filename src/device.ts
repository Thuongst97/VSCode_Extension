import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';

/**
 * ADB helpers + agent tools to deploy and test on a real board / head unit:
 * device (connect/info/launch/input), installApk, uiDump (compact UI tree), evidence (screenshots + report).
 * Output is kept compact on purpose: the agent loop should not pay for raw XML or full logcat.
 */

// ------------------------------------------------------------------ adb core
function cfg() {
  return vscode.workspace.getConfiguration('tokenGuard');
}

export function adbPath(): string {
  const p = (cfg().get<string>('adb.path') ?? '').trim();
  if (p) { return p; }
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (sdk) {
    const exe = path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (fs.existsSync(exe)) { return exe; }
  }
  return 'adb';
}

let currentSerial = '';
export function serial(): string {
  return currentSerial || (cfg().get<string>('device.serial') ?? '').trim() || process.env.ANDROID_SERIAL || '';
}

export function adb(args: string[], opts: { binary?: boolean; timeoutMs?: number; noSerial?: boolean } = {}): Promise<{ code: number; out: string; buf: Buffer }> {
  const s = serial();
  const full = !opts.noSerial && s ? ['-s', s, ...args] : args;
  return new Promise((resolve) => {
    execFile(adbPath(), full, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout: opts.timeoutMs ?? 60000 }, (err: any, stdout: Buffer, stderr: Buffer) => {
      const buf = stdout ?? Buffer.alloc(0);
      const out = (opts.binary ? '' : buf.toString('utf8')) + (stderr?.length ? stderr.toString('utf8') : '');
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: out.trim(), buf });
    });
  });
}

const sh = (cmd: string, timeoutMs?: number) => adb(['shell', cmd], { timeoutMs });

export interface DeviceInfo { serial: string; model: string; android: string; sdk: string; automotive: boolean; size: string; density: number }

export async function deviceInfo(): Promise<DeviceInfo> {
  const props = await sh('getprop ro.product.model; getprop ro.build.version.release; getprop ro.build.version.sdk; pm has-feature android.hardware.type.automotive; wm size; wm density');
  const lines = props.out.split(/\r?\n/).map((l) => l.trim());
  const size = (props.out.match(/(?:Override|Physical) size:\s*(\d+x\d+)/g) ?? []).pop()?.split(':')[1].trim() ?? '?';
  const dens = (props.out.match(/(?:Override|Physical) density:\s*(\d+)/g) ?? []).pop();
  return {
    serial: serial() || '(default)',
    model: lines[0] ?? '?',
    android: lines[1] ?? '?',
    sdk: lines[2] ?? '?',
    automotive: (lines[3] ?? '') === 'true',
    size,
    density: dens ? parseInt(dens.split(':')[1], 10) : 160,
  };
}

// ------------------------------------------------------------------ UI tree
export interface UiNode { idx: number; cls: string; text: string; id: string; desc: string; clickable: boolean; focusable: boolean; enabled: boolean; pkg: string; b: [number, number, number, number] }

export function parseUiXml(xml: string): UiNode[] {
  const nodes: UiNode[] = [];
  const re = /<node\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  const attr = (s: string, k: string) => {
    const r = s.match(new RegExp(`\\s${k}="([^"]*)"`));
    return r ? r[1].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : '';
  };
  while ((m = re.exec(xml))) {
    const a = m[1];
    const bm = attr(a, 'bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!bm) { continue; }
    nodes.push({
      idx: nodes.length,
      cls: attr(a, 'class').split('.').pop() ?? '',
      text: attr(a, 'text'),
      id: attr(a, 'resource-id').replace(/^.*:id\//, ''),
      desc: attr(a, 'content-desc'),
      clickable: attr(a, 'clickable') === 'true',
      focusable: attr(a, 'focusable') === 'true',
      enabled: attr(a, 'enabled') !== 'false',
      pkg: attr(a, 'package'),
      b: [+bm[1], +bm[2], +bm[3], +bm[4]],
    });
  }
  return nodes;
}

export function formatUi(nodes: UiNode[], density: number, automotive: boolean, max = 80, pkg?: string): string {
  const minDp = 76; // Android for Cars minimum touch target
  const pxPerDp = density / 160;
  const useful = nodes.filter((n) => (!pkg || n.pkg === pkg) && (n.text || n.desc || n.id || n.clickable) && n.b[2] > n.b[0] && n.b[3] > n.b[1]);
  const lines: string[] = [];
  let small = 0;
  for (const n of useful.slice(0, max)) {
    const w = Math.round((n.b[2] - n.b[0]) / pxPerDp);
    const h = Math.round((n.b[3] - n.b[1]) / pxPerDp);
    const cx = Math.round((n.b[0] + n.b[2]) / 2);
    const cy = Math.round((n.b[1] + n.b[3]) / 2);
    const flag = n.clickable && (w < minDp || h < minDp) ? ` ⚠ target ${w}x${h}dp < ${minDp}dp` : '';
    if (flag) { small++; }
    const label = [n.text && `"${n.text.slice(0, 60)}"`, n.desc && `desc="${n.desc.slice(0, 60)}"`, n.id && `id=${n.id}`].filter(Boolean).join(' ');
    lines.push(`[${n.idx}] ${n.cls} ${label}${n.clickable ? ' clickable' : ''}${n.enabled ? '' : ' disabled'} @(${cx},${cy}) ${w}x${h}dp${flag}`);
  }
  const more = useful.length > max ? `\n… ${useful.length - max} more nodes (pass max or package to narrow)` : '';
  return `${automotive ? '' : '⚠ Not an Android Automotive build — results may not reflect the car.\n'}${useful.length} meaningful nodes (of ${nodes.length}); min touch target ${minDp}dp${small ? `; ${small} too small` : ''}\n${lines.join('\n')}${more}`;
}

export function findNode(nodes: UiNode[], sel: { text?: string; id?: string; desc?: string; index?: number }): UiNode | undefined {
  if (sel.index !== undefined) { return nodes[sel.index]; }
  const eq = (a: string, b?: string) => !!b && a.toLowerCase() === b.toLowerCase();
  const has = (a: string, b?: string) => !!b && a.toLowerCase().includes(b.toLowerCase());
  const pick = (f: (n: UiNode) => boolean) => nodes.filter(f).sort((x, y) => Number(y.clickable) - Number(x.clickable))[0];
  return pick((n) => eq(n.id, sel.id) || eq(n.text, sel.text) || eq(n.desc, sel.desc)) ?? pick((n) => has(n.id, sel.id) || has(n.text, sel.text) || has(n.desc, sel.desc));
}

async function dumpUi(display?: number): Promise<UiNode[]> {
  const d = display !== undefined ? ` --display ${display}` : '';
  await sh(`uiautomator dump${d} /sdcard/tg_ui.xml >/dev/null 2>&1 || uiautomator dump /sdcard/tg_ui.xml`, 30000);
  const r = await adb(['exec-out', 'cat', '/sdcard/tg_ui.xml']);
  return parseUiXml(r.out);
}

// ------------------------------------------------------------------ evidence
interface Step { n: number; title: string; result: 'pass' | 'fail' | 'info'; note?: string; shot?: string; log?: string; time: string }
interface Run { name: string; dir: string; started: string; figma?: string; device?: DeviceInfo; apk?: string; steps: Step[] }
let run: Run | undefined;

function wsRoot(): string {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const safe = (s: string) => s.replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'step';

async function screencap(file: string, display?: number): Promise<boolean> {
  const args = ['exec-out', 'screencap', '-p'];
  if (display !== undefined) { args.splice(2, 0, '-d', String(display)); }
  const r = await adb(args, { binary: true, timeoutMs: 30000 });
  if (r.code !== 0 || r.buf.length < 100) { return false; }
  fs.writeFileSync(file, r.buf);
  return true;
}

async function logSnippet(pkg?: string, lines = 60): Promise<string> {
  let pidArg = '';
  if (pkg) {
    const pid = (await sh(`pidof ${pkg}`)).out.split(/\s+/)[0];
    if (/^\d+$/.test(pid)) { pidArg = ` --pid=${pid}`; }
  }
  const r = await sh(`logcat -d -v threadtime -t 400${pidArg} '*:W'`);
  return r.out.split(/\r?\n/).slice(-lines).join('\n');
}

function writeReport(r: Run): { md: string; html: string } {
  const pass = r.steps.filter((s) => s.result === 'pass').length;
  const fail = r.steps.filter((s) => s.result === 'fail').length;
  const verdict = fail ? 'FAIL' : 'PASS';
  const dev = r.device;
  const head = [
    `# Test evidence — ${r.name}`,
    '',
    `| | |`,
    `|---|---|`,
    `| Verdict | **${verdict}** (${pass} passed, ${fail} failed, ${r.steps.length} steps) |`,
    `| Started / finished | ${r.started} / ${stamp()} |`,
    dev ? `| Device | ${dev.model} · Android ${dev.android} (SDK ${dev.sdk}) · ${dev.automotive ? 'Android Automotive' : 'NOT automotive'} · ${dev.size} @ ${dev.density}dpi · ${dev.serial} |` : '',
    r.apk ? `| APK | \`${r.apk}\` |` : '',
    r.figma ? `| Figma | ${r.figma} |` : '',
    '',
  ].filter((l) => l !== '');
  const body = r.steps.map((s) => [
    `## ${s.n}. ${s.title} — ${s.result === 'pass' ? '✅ PASS' : s.result === 'fail' ? '❌ FAIL' : 'ℹ️ INFO'}`,
    `_${s.time}_${s.note ? ` — ${s.note}` : ''}`,
    s.shot ? `\n![${s.title}](${s.shot})` : '',
    s.log ? `\n<details><summary>Log (warnings/errors)</summary>\n\n\`\`\`\n${s.log}\n\`\`\`\n</details>` : '',
  ].join('\n'));
  const md = [...head, ...body].join('\n\n') + '\n';
  fs.writeFileSync(path.join(r.dir, 'report.md'), md);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Evidence — ${esc(r.name)}</title>
<style>body{font:14px system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#1f2937}h1{font-size:22px}.v{display:inline-block;padding:2px 10px;border-radius:12px;color:#fff;background:${fail ? '#dc2626' : '#16a34a'}}
table{border-collapse:collapse}td{border:1px solid #e5e7eb;padding:4px 8px}.step{border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin:14px 0}.pass{border-left:6px solid #16a34a}.fail{border-left:6px solid #dc2626}.info{border-left:6px solid #2563eb}
img{max-width:100%;border:1px solid #d1d5db;border-radius:6px;margin-top:8px}pre{background:#f3f4f6;padding:8px;overflow:auto;font-size:12px}</style></head><body>
<h1>Test evidence — ${esc(r.name)} <span class="v">${verdict}</span></h1>
<table><tr><td>Result</td><td>${pass} passed · ${fail} failed · ${r.steps.length} steps</td></tr><tr><td>Time</td><td>${r.started} → ${stamp()}</td></tr>
${dev ? `<tr><td>Device</td><td>${esc(dev.model)} · Android ${esc(dev.android)} (SDK ${esc(dev.sdk)}) · ${dev.automotive ? 'Android Automotive' : 'NOT automotive'} · ${dev.size} @ ${dev.density}dpi · ${esc(dev.serial)}</td></tr>` : ''}
${r.apk ? `<tr><td>APK</td><td>${esc(r.apk)}</td></tr>` : ''}${r.figma ? `<tr><td>Figma</td><td><a href="${esc(r.figma)}">${esc(r.figma)}</a></td></tr>` : ''}</table>
${r.steps.map((s) => `<div class="step ${s.result}"><b>${s.n}. ${esc(s.title)}</b> — ${s.result.toUpperCase()}<br><small>${s.time}${s.note ? ' — ' + esc(s.note) : ''}</small>${s.shot ? `<br><img src="${s.shot}" alt="">` : ''}${s.log ? `<details><summary>Log</summary><pre>${esc(s.log)}</pre></details>` : ''}</div>`).join('\n')}
</body></html>`;
  fs.writeFileSync(path.join(r.dir, 'report.html'), html);
  fs.writeFileSync(path.join(r.dir, 'steps.json'), JSON.stringify(r, null, 2));
  return { md: path.join(r.dir, 'report.md'), html: path.join(r.dir, 'report.html') };
}

// ------------------------------------------------------------------ tools
const text = (s: string) => new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(s)]);

function imagePart(file: string): any | undefined {
  const DP: any = (vscode as any).LanguageModelDataPart;
  try {
    return DP?.image ? DP.image(fs.readFileSync(file), 'image/png') : undefined;
  } catch {
    return undefined;
  }
}

interface DeviceInput {
  action: 'connect' | 'info' | 'launch' | 'stop' | 'tap' | 'text' | 'key' | 'swipe' | 'back' | 'home' | 'wait' | 'shell' | 'instrument';
  testPackage?: string; runner?: string; testClass?: string;
  host?: string; package?: string; activity?: string;
  x?: number; y?: number; x2?: number; y2?: number; durationMs?: number;
  text?: string; id?: string; desc?: string; index?: number; key?: string; ms?: number; command?: string; display?: number;
}

export class DeviceTool implements vscode.LanguageModelTool<DeviceInput> {
  async invoke(o: vscode.LanguageModelToolInvocationOptions<DeviceInput>): Promise<vscode.LanguageModelToolResult> {
    const i = o.input;
    switch (i.action) {
      case 'connect': {
        if (i.host) {
          const target = i.host.includes(':') ? i.host : `${i.host}:5555`;
          const r = await adb(['connect', target], { noSerial: true, timeoutMs: 20000 });
          if (!/connected/i.test(r.out) || /failed|unable|cannot/i.test(r.out)) {
            return text(`adb connect ${target} failed: ${r.out}\nCheck: same network, adb over TCP enabled on the board (adb tcpip 5555 or developer settings), firewall.`);
          }
          currentSerial = target;
        }
        const list = await adb(['devices', '-l'], { noSerial: true });
        const info = await deviceInfo();
        return text(`${list.out}\n\nUsing ${info.serial}: ${info.model}, Android ${info.android} (SDK ${info.sdk}), ${info.automotive ? 'Android Automotive' : 'NOT an automotive build — in-vehicle checks may not apply'}, ${info.size} @ ${info.density}dpi`);
      }
      case 'info': {
        const info = await deviceInfo();
        const disp = await sh('dumpsys display | grep -E "mDisplayId=|uniqueId=" | head -20');
        const user = await sh('am get-current-user');
        return text(`${JSON.stringify(info)}\ncurrent user: ${user.out}\ndisplays:\n${disp.out.split('\n').slice(0, 10).join('\n')}`);
      }
      case 'launch': {
        if (!i.package) { throw new Error('package is required'); }
        const d = i.display !== undefined ? ` --display ${i.display}` : '';
        const r = i.activity
          ? await sh(`am start -W${d} -n ${i.package}/${i.activity.startsWith('.') ? i.activity : i.activity}`)
          : await sh(`monkey -p ${i.package} -c android.intent.category.LAUNCHER 1`);
        return text(r.out.split('\n').filter((l) => /Status|Activity|TotalTime|Error|Events injected|No activities/i.test(l)).join('\n') || r.out.slice(0, 400));
      }
      case 'stop':
        await sh(`am force-stop ${i.package}`);
        return text(`stopped ${i.package}`);
      case 'tap': {
        let x = i.x, y = i.y, what = `(${x},${y})`;
        if (x === undefined || y === undefined) {
          const nodes = await dumpUi(i.display);
          const n = findNode(nodes, { text: i.text, id: i.id, desc: i.desc, index: i.index });
          if (!n) { return text(`No node matches ${JSON.stringify({ text: i.text, id: i.id, desc: i.desc, index: i.index })}. Call uiDump to see the screen.`); }
          x = Math.round((n.b[0] + n.b[2]) / 2); y = Math.round((n.b[1] + n.b[3]) / 2);
          what = `[${n.idx}] ${n.cls} "${n.text || n.desc || n.id}" @(${x},${y})`;
        }
        const d = i.display !== undefined ? `-d ${i.display} ` : '';
        const r = await sh(`input ${d}tap ${x} ${y}`);
        return text(r.code === 0 ? `tapped ${what}` : `tap failed: ${r.out}`);
      }
      case 'text': {
        const t = (i.text ?? '').replace(/ /g, '%s').replace(/(["'`\\$&|;<>()])/g, '\\$1');
        const r = await sh(`input text "${t}"`);
        return text(r.code === 0 ? `typed ${JSON.stringify(i.text)}` : r.out);
      }
      case 'key': {
        const r = await sh(`input keyevent ${i.key ?? 'KEYCODE_ENTER'}`);
        return text(r.code === 0 ? `key ${i.key}` : r.out);
      }
      case 'swipe': {
        const r = await sh(`input swipe ${i.x} ${i.y} ${i.x2} ${i.y2} ${i.durationMs ?? 300}`);
        return text(r.code === 0 ? 'swiped' : r.out);
      }
      case 'back': await sh('input keyevent KEYCODE_BACK'); return text('back');
      case 'home': await sh('input keyevent KEYCODE_HOME'); return text('home');
      case 'wait': await new Promise((r) => setTimeout(r, Math.min(i.ms ?? 1000, 30000))); return text(`waited ${i.ms ?? 1000}ms`);
      case 'instrument': {
        if (!i.testPackage) { throw new Error('testPackage is required (e.g. com.acme.hvac.test)'); }
        const cls = i.testClass ? ` -e class ${i.testClass}` : '';
        const runner = i.runner ?? 'androidx.test.runner.AndroidJUnitRunner';
        const r = await sh(`am instrument -w --user current${cls} ${i.testPackage}/${runner}`, 30 * 60 * 1000);
        return text(summarizeInstrument(r.out));
      }
      case 'shell': {
        const r = await sh(i.command ?? '');
        const lines = r.out.split('\n');
        return text((lines.length > 60 ? lines.slice(0, 30).concat([`… ${lines.length - 60} lines …`], lines.slice(-30)) : lines).join('\n'));
      }
    }
    return text(`unknown action ${i.action}`);
  }
  prepareInvocation(o: vscode.LanguageModelToolInvocationPrepareOptions<DeviceInput>) {
    const i = o.input;
    if (i.action === 'instrument') {
      return { invocationMessage: `Running instrumented tests ${i.testClass ?? i.testPackage} on ${serial() || 'the device'}`,
        confirmationMessages: { title: 'Token Guard: run instrumented tests on the device?', message: new vscode.MarkdownString(`\`am instrument -w --user current ${i.testClass ? `-e class ${i.testClass} ` : ''}${i.testPackage}/${i.runner ?? 'androidx.test.runner.AndroidJUnitRunner'}\``) } };
    }
    const msg = i.action === 'connect' ? `adb connect ${i.host ?? ''}` : i.action === 'shell' ? `adb shell ${i.command}` : `device: ${i.action} ${i.text ?? i.id ?? i.package ?? ''}`;
    return i.action === 'shell'
      ? { invocationMessage: msg, confirmationMessages: { title: 'Token Guard: run on device?', message: new vscode.MarkdownString(`\`\`\`sh\nadb shell ${i.command}\n\`\`\``) } }
      : { invocationMessage: msg };
  }
}

/** Compact summary of `am instrument -w` output: counts + failing tests with the first stack lines. */
export function summarizeInstrument(out: string): string {
  const lines = out.split(/\r?\n/);
  const ok = out.match(/OK \((\d+) tests?\)/);
  const run = out.match(/Tests run: (\d+),\s+Failures: (\d+)/);
  const crash = /INSTRUMENTATION_RESULT: shortMsg=|Process crashed|INSTRUMENTATION_FAILED|Unable to find instrumentation/i.test(out);
  const fails: string[] = [];
  for (let k = 0; k < lines.length; k++) {
    if (/^\d+\) \S+\(/.test(lines[k])) {
      fails.push([lines[k], ...lines.slice(k + 1, k + 6).filter((l) => l.trim() && !/FAILURES!!!/.test(l) && !/^\s+at (org\.junit|androidx\.test|java\.lang\.reflect|android\.app\.Instrumentation)/.test(l))].join('\n'));
    }
  }
  const head = ok ? `PASS — ${ok[1]} tests` : run ? `FAIL — ${run[1]} run, ${run[2]} failed` : crash ? 'ERROR — instrumentation did not run or crashed' : 'UNKNOWN result';
  const tail = crash || (!ok && !run) ? `\n${lines.filter((l) => /INSTRUMENTATION_(RESULT|FAILED|CODE)|shortMsg|longMsg|Error|Exception/i.test(l)).slice(0, 12).join('\n')}` : '';
  return `${head}${fails.length ? `\n\n${fails.slice(0, 10).join('\n\n')}` : ''}${tail}`;
}

interface InstallInput { apkPath?: string; module?: string; grantPermissions?: boolean; test?: boolean }

export function findApk(root: string, module = 'app', test = false): string | undefined {
  const dir = path.join(root, module, 'build', 'outputs', 'apk');
  if (!fs.existsSync(dir)) { return undefined; }
  const found: { f: string; t: number }[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); } else if (e.name.endsWith('.apk') && /androidTest/i.test(p) === test) { found.push({ f: p, t: fs.statSync(p).mtimeMs }); }
    }
  };
  walk(dir);
  return found.sort((a, b) => b.t - a.t)[0]?.f;
}

export class InstallApkTool implements vscode.LanguageModelTool<InstallInput> {
  async invoke(o: vscode.LanguageModelToolInvocationOptions<InstallInput>): Promise<vscode.LanguageModelToolResult> {
    const root = wsRoot();
    const apk = o.input.apkPath ? path.resolve(root, o.input.apkPath) : findApk(root, o.input.module, o.input.test);
    if (!apk || !fs.existsSync(apk)) {
      return text(`No ${o.input.test ? 'androidTest ' : ''}APK found${o.input.module ? ` for module ${o.input.module}` : ''}. Build first (e.g. ./gradlew :app:${o.input.test ? 'assembleDebugAndroidTest' : 'assembleDebug'}) or pass apkPath.`);
    }
    const info = await deviceInfo();
    const args = ['install', '-r', '-t'];
    if (o.input.grantPermissions !== false) { args.push('-g'); }
    args.push('--user', 'current'); // AAOS: apps run as the foreground user (10+)
    args.push(apk);
    const r = await adb(args, { timeoutMs: 180000 });
    if (run) { run.apk = path.relative(root, apk); run.device = info; }
    const ok = /Success/.test(r.out);
    return text(`${ok ? 'Installed' : 'Install FAILED'}: ${path.relative(root, apk)} → ${info.model} (${info.serial}) for the current user\n${ok ? '' : r.out.slice(-800)}`);
  }
  prepareInvocation(o: vscode.LanguageModelToolInvocationPrepareOptions<InstallInput>) {
    return {
      invocationMessage: `Installing ${o.input.apkPath ?? 'latest APK'} on ${serial() || 'the connected device'}`,
      confirmationMessages: { title: 'Token Guard: install APK on device?', message: new vscode.MarkdownString(`Install \`${o.input.apkPath ?? `latest APK of ${o.input.module ?? 'app'}`}\` on **${serial() || 'the connected device'}** (adb install -r).`) },
    };
  }
}

interface UiDumpInput { package?: string; max?: number; display?: number }

export class UiDumpTool implements vscode.LanguageModelTool<UiDumpInput> {
  async invoke(o: vscode.LanguageModelToolInvocationOptions<UiDumpInput>): Promise<vscode.LanguageModelToolResult> {
    const [nodes, info] = await Promise.all([dumpUi(o.input.display), deviceInfo()]);
    if (!nodes.length) { return text('UI dump is empty (screen off, secure window, or uiautomator busy). Try device wait 1000 and dump again.'); }
    return text(formatUi(nodes, info.density, info.automotive, o.input.max ?? 80, o.input.package));
  }
  prepareInvocation() { return { invocationMessage: 'Reading the screen (UI tree)' }; }
}

interface EvidenceInput { action: 'start' | 'capture' | 'finish'; name?: string; figma?: string; title?: string; result?: 'pass' | 'fail' | 'info'; note?: string; package?: string; withLog?: boolean; attachImage?: boolean; display?: number }

export class EvidenceTool implements vscode.LanguageModelTool<EvidenceInput> {
  async invoke(o: vscode.LanguageModelToolInvocationOptions<EvidenceInput>): Promise<vscode.LanguageModelToolResult> {
    const i = o.input;
    const base = path.resolve(wsRoot(), cfg().get<string>('evidence.dir') ?? 'evidence');
    if (i.action === 'start' || !run) {
      const name = i.name ?? 'ui-test';
      const dir = path.join(base, `${stamp()}_${safe(name)}`);
      fs.mkdirSync(dir, { recursive: true });
      run = { name, dir, started: stamp(), figma: i.figma, steps: [] };
      try { run.device = await deviceInfo(); } catch { /* device optional at start */ }
      if (i.action === 'start') { return text(`Evidence run started: ${path.relative(wsRoot(), dir)}`); }
    }
    if (i.action === 'capture') {
      const n = run.steps.length + 1;
      const shotName = `${String(n).padStart(2, '0')}_${safe(i.title ?? 'step')}.png`;
      const ok = await screencap(path.join(run.dir, shotName), i.display);
      const log = i.withLog || i.result === 'fail' ? await logSnippet(i.package) : undefined;
      run.steps.push({ n, title: i.title ?? `Step ${n}`, result: i.result ?? 'info', note: i.note, shot: ok ? shotName : undefined, log, time: stamp() });
      writeReport(run);
      const msg = `Step ${n} "${i.title}" ${i.result ?? 'info'} — screenshot ${ok ? shotName : 'FAILED'}${log ? `, ${log.split('\n').length} log lines` : ''}`;
      const img = i.attachImage && ok ? imagePart(path.join(run.dir, shotName)) : undefined;
      return new vscode.LanguageModelToolResult(img ? [new vscode.LanguageModelTextPart(msg), img] : [new vscode.LanguageModelTextPart(msg)]);
    }
    // finish
    const files = writeReport(run);
    const r = run;
    run = undefined;
    const fail = r.steps.filter((s) => s.result === 'fail').length;
    return text(`Evidence report ${fail ? 'FAIL' : 'PASS'} (${r.steps.length} steps, ${fail} failed):\n${path.relative(wsRoot(), files.md)}\n${path.relative(wsRoot(), files.html)}`);
  }
  prepareInvocation(o: vscode.LanguageModelToolInvocationPrepareOptions<EvidenceInput>) {
    return { invocationMessage: `Evidence: ${o.input.action} ${o.input.title ?? o.input.name ?? ''}` };
  }
}

export function registerDeviceTools(): vscode.Disposable[] {
  return [
    vscode.lm.registerTool('tokenGuard_device', new DeviceTool()),
    vscode.lm.registerTool('tokenGuard_installApk', new InstallApkTool()),
    vscode.lm.registerTool('tokenGuard_uiDump', new UiDumpTool()),
    vscode.lm.registerTool('tokenGuard_evidence', new EvidenceTool()),
    vscode.commands.registerCommand('tokenGuard.openEvidence', async () => {
      const base = vscode.Uri.file(path.resolve(wsRoot(), cfg().get<string>('evidence.dir') ?? 'evidence'));
      await vscode.commands.executeCommand('revealInExplorer', base);
    }),
  ];
}
