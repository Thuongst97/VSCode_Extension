// End-to-end smoke test: pack → install into a temp project → run toolkit commands → uninstall.
import { execSync } from 'child_process';
import { mkdtempSync, writeFileSync, existsSync, readFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const pkgDir = new URL('..', import.meta.url).pathname;
const sh = (cmd, cwd, env = {}) => execSync(cmd, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
const assert = (c, m) => { if (!c) { console.error('FAIL:', m); process.exit(1); } console.log('ok -', m); };

const tgz = sh('npm pack --silent', pkgDir).trim().split('\n').pop();
const proj = mkdtempSync(join(tmpdir(), 'aas-'));
sh('git init -q', proj);
mkdirSync(join(proj, '.claude'));
sh(`npm install --silent --no-audit --no-fund ${join(pkgDir, tgz)}`, proj);
const out = sh('npx automotive-android-skills install', proj);
assert(existsSync(join(proj, '.claude/skills/aaos-figma-delivery/SKILL.md')), 'installed to detected Claude Code dir');
assert(existsSync(join(proj, '.agents/skills/aaos-toolkit/scripts/aas-tools.mjs')), 'installed universal .agents/skills with toolkit');
assert(existsSync(join(proj, '.aas/aas-tools.mjs')), 'toolkit shim .aas/aas-tools.mjs');
const tdd = join(proj, '.claude/skills/figma-compose-tdd');
assert(['SKILL.md', 'engine/ComposeRobot/parser.py', 'scripts/test-lock.py', 'scripts/scaffold.py', 'templates/testing/AppComposeRule.kt.tmpl', 'copilot/figma-compose-tdd-locked-tests.instructions.md'].every((f) => existsSync(join(tdd, f))), 'figma-compose-tdd installed with engine, scripts, templates');
assert(['SKILL.md', 'references/ui-tree.md', 'references/automotive.md', 'references/uiautomator-tests.md'].every((f) => existsSync(join(proj, '.claude/skills/android-ui-automation', f))), 'android-ui-automation installed with references');
assert(!existsSync(join(tdd, 'engine/ComposeRobot/__pycache__')), 'no __pycache__ in the package');
try {
  execSync('python3 -c "import sys; assert sys.version_info >= (3, 9)"');
  mkdirSync(join(proj, 'app'));
  sh(`python3 ${join(tdd, 'scripts/scaffold.py')} --module app --package com.acme.hvac --app Hvac --screen Climate`, proj);
  assert(/class ClimateScreenContractTest : HvacScreenContract/.test(readFileSync(join(proj, 'app/src/androidTest/java/com/acme/hvac/ScreenContractTests.kt'), 'utf8')), 'figma-compose-tdd scaffold');
  sh(`python3 ${join(tdd, 'scripts/test-lock.py')} lock --module app --root . --approved-by Reviewer`, proj);
  assert(/OK: \d+ locked files/.test(sh(`python3 ${join(tdd, 'scripts/test-lock.py')} check --module app --root .`, proj)), 'figma-compose-tdd test lock');
} catch (e) {
  if (e.message && e.message.includes('Command failed: python3 -c')) console.log('skip - figma-compose-tdd scripts (no Python 3.9+)'); else throw e;
}
assert(readFileSync(join(proj, '.gitignore'), 'utf8').includes('.aas/logs/'), '.gitignore updated');
sh('npx automotive-android-skills install -d tools/agent/skills -s aaos-debugger', proj);
assert(existsSync(join(proj, 'tools/agent/skills/aaos-debugger/SKILL.md')) && existsSync(join(proj, 'tools/agent/skills/aaos-toolkit')), 'custom dir + toolkit auto-added');
const log = Array.from({ length: 300 }, (_, i) => `12-07 08:00:${String(i % 60).padStart(2, '0')}.000  1000  1000 I Noise: line ${i}`).join('\n') + '\n12-07 08:01:00.000  4321  4321 E AndroidRuntime: FATAL EXCEPTION: main\n12-07 08:01:00.000  4321  4321 E AndroidRuntime: java.lang.SecurityException: requires android.car.permission.CONTROL_CAR_CLIMATE\n';
writeFileSync(join(proj, 'crash.txt'), log);
const t = sh('node .aas/aas-tools.mjs trim-log crash.txt', proj);
assert(/SecurityException/.test(t) && t.split('\n').length < 40, 'trim-log keeps the exception, drops noise');
writeFileSync(join(proj, 'Vm.kt'), 'class Vm {\n  fun a() = 1\n  fun setFan(x: Int) {\n    if (x > 0) {\n      println(x)\n    }\n  }\n  fun b() = 2\n}\n');
assert(/setFan/.test(sh('node .aas/aas-tools.mjs read-symbol Vm.kt setFan', proj)) && !/fun b\(\)/.test(sh('node .aas/aas-tools.mjs read-symbol Vm.kt setFan', proj)), 'read-symbol returns only the symbol');
writeFileSync(join(proj, 'vars.json'), JSON.stringify({ 'Color/Primary': '#1E88E5', 'Spacing/md': '16' }));
assert(/colorPrimary = Color\(0xFF1E88E5\)/.test(sh('node .aas/aas-tools.mjs design-tokens vars.json --package a.b', proj)), 'design-tokens → Compose');
assert(/exit code 3 — failed/.test((() => { try { return sh('node .aas/aas-tools.mjs run -- "echo boom; exit 3"', proj); } catch (e) { return e.stdout; } })()), 'run reports failures');
if (process.env.AAS_ADB) {
  assert(/Connected .*Android Automotive/.test(sh('node .aas/aas-tools.mjs device connect 10.0.0.7', proj)), 'device connect (fake adb)');
  assert(/76dp/.test(sh('node .aas/aas-tools.mjs ui-dump --package com.acme.hvac', proj)), 'ui-dump');
  sh('node .aas/aas-tools.mjs evidence start "HVAC"', proj);
  sh('node .aas/aas-tools.mjs evidence capture "Main screen" --result pass', proj);
  assert(/report.html/.test(sh('node .aas/aas-tools.mjs evidence finish', proj)), 'evidence report');
}
assert(/Android Automotive skills/.test((sh('npx automotive-android-skills export --agents-md', proj), readFileSync(join(proj, 'AGENTS.md'), 'utf8'))), 'export --agents-md');
sh('npx automotive-android-skills uninstall', proj);
assert(!existsSync(join(proj, '.claude/skills/aaos-figma-delivery')), 'uninstall removes skills');
console.log('\nall smoke tests passed in', proj);
