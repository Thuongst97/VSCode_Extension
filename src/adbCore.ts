/**
 * Pure adb core shared by the VS Code tools (device.ts) and the standalone CLI toolkit (aas-tools).
 * No vscode imports here.
 */
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';

export interface AdbConfig { adbPath: () => string; serial: () => string }

export function defaultAdbPath(configured = ''): string {
  if (configured.trim()) { return configured.trim(); }
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (sdk) {
    const exe = path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (fs.existsSync(exe)) { return exe; }
  }
  return 'adb';
}

let cfg: AdbConfig = { adbPath: () => defaultAdbPath(), serial: () => process.env.ANDROID_SERIAL || '' };
export function configureAdb(c: AdbConfig) { cfg = c; }
const adbPath = () => cfg.adbPath();
const serial = () => cfg.serial();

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

export const sh = (cmd: string, timeoutMs?: number) => adb(['shell', cmd], { timeoutMs });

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

export async function dumpUi(display?: number): Promise<UiNode[]> {
  const d = display !== undefined ? ` --display ${display}` : '';
  await sh(`uiautomator dump${d} /sdcard/tg_ui.xml >/dev/null 2>&1 || uiautomator dump /sdcard/tg_ui.xml`, 30000);
  const r = await adb(['exec-out', 'cat', '/sdcard/tg_ui.xml']);
  return parseUiXml(r.out);
}

// ------------------------------------------------------------------ evidence
export interface Step { n: number; title: string; result: 'pass' | 'fail' | 'info'; note?: string; shot?: string; log?: string; time: string }
export interface Run { name: string; dir: string; started: string; figma?: string; device?: DeviceInfo; apk?: string; steps: Step[] }
export function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export const safe = (s: string) => s.replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'step';

export async function screencap(file: string, display?: number): Promise<boolean> {
  const args = ['exec-out', 'screencap', '-p'];
  if (display !== undefined) { args.splice(2, 0, '-d', String(display)); }
  const r = await adb(args, { binary: true, timeoutMs: 30000 });
  if (r.code !== 0 || r.buf.length < 100) { return false; }
  fs.writeFileSync(file, r.buf);
  return true;
}

export async function logSnippet(pkg?: string, lines = 60): Promise<string> {
  let pidArg = '';
  if (pkg) {
    const pid = (await sh(`pidof ${pkg}`)).out.split(/\s+/)[0];
    if (/^\d+$/.test(pid)) { pidArg = ` --pid=${pid}`; }
  }
  const r = await sh(`logcat -d -v threadtime -t 400${pidArg} '*:W'`);
  return r.out.split(/\r?\n/).slice(-lines).join('\n');
}

export function writeReport(r: Run): { md: string; html: string } {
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

