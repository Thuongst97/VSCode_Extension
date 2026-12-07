import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { adb, sh, deviceInfo, DeviceInfo, UiNode, parseUiXml, formatUi, findNode, dumpUi, Step, Run, stamp, safe, screencap, logSnippet, writeReport, summarizeInstrument, findApk, configureAdb, defaultAdbPath } from './adbCore';
export { parseUiXml, formatUi, findNode, summarizeInstrument, findApk } from './adbCore';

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
  return defaultAdbPath(cfg().get<string>('adb.path') ?? '');
}

let currentSerial = '';
export function serial(): string {
  return currentSerial || (cfg().get<string>('device.serial') ?? '').trim() || process.env.ANDROID_SERIAL || '';
}

// ------------------------------------------------------------------ evidence
let run: Run | undefined;
configureAdb({ adbPath: () => adbPath(), serial: () => serial() });

function wsRoot(): string {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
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

interface InstallInput { apkPath?: string; module?: string; grantPermissions?: boolean; test?: boolean }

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
