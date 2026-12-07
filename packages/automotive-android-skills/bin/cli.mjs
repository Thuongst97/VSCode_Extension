#!/usr/bin/env node
// automotive-android-skills — install Agent Skills for Android Automotive into your coding agent(s).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'fs';
import { homedir } from 'os';
import { dirname, join, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = join(PKG_DIR, 'skills');
const pkg = JSON.parse(readFileSync(join(PKG_DIR, 'package.json'), 'utf8'));
const MANIFEST = '.aas-skills.json';
const TOOLKIT = 'aaos-toolkit';

// agent id -> [project dir, global dir, marker dirs used for auto-detection]
const AGENTS = {
  'claude-code':    { name: 'Claude Code',     project: '.claude/skills',  global: '~/.claude/skills',  detect: ['.claude', '~/.claude'] },
  'github-copilot': { name: 'GitHub Copilot',  project: '.github/skills',  global: '~/.copilot/skills', detect: ['.github/copilot-instructions.md', '.github/agents', '.github/skills', '~/.copilot'] },
  'codex':          { name: 'OpenAI Codex',    project: '.agents/skills',  global: '~/.codex/skills',   detect: ['.codex', '~/.codex'] },
  'cursor':         { name: 'Cursor',          project: '.cursor/skills',  global: '~/.cursor/skills',  detect: ['.cursor', '~/.cursor'] },
  'gemini-cli':     { name: 'Gemini CLI',      project: '.gemini/skills',  global: '~/.gemini/skills',  detect: ['.gemini', '~/.gemini'] },
  'universal':      { name: 'Universal', project: '.agents/skills', global: '~/.agents/skills', detect: [] },
};

const c = process.stdout.isTTY ? { b: (s) => `\x1b[1m${s}\x1b[0m`, g: (s) => `\x1b[32m${s}\x1b[0m`, y: (s) => `\x1b[33m${s}\x1b[0m`, d: (s) => `\x1b[2m${s}\x1b[0m`, r: (s) => `\x1b[31m${s}\x1b[0m` } : { b: (s) => s, g: (s) => s, y: (s) => s, d: (s) => s, r: (s) => s };
const home = (p) => (p.startsWith('~') ? join(homedir(), p.slice(1)) : p);

// ---------------------------------------------------------------- args
const args = process.argv.slice(2);
const command = args[0] && !args[0].startsWith('-') ? args.shift() : 'help';
const opt = { agents: [], skills: [], dirs: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const next = () => args[++i];
  if (a === '-g' || a === '--global') opt.global = true;
  else if (a === '-a' || a === '--agent') opt.agents.push(...next().split(','));
  else if (a === '-s' || a === '--skill') opt.skills.push(...next().split(','));
  else if (a === '-d' || a === '--dir') opt.dirs.push(next());
  else if (a === '-y' || a === '--yes') opt.yes = true;
  else if (a === '--force') opt.force = true;
  else if (a === '--copy-toolkit=false' || a === '--no-toolkit-shim') opt.noShim = true;
  else if (a === '-o' || a === '--out') opt.out = next();
  else if (a === '--agents-md') opt.agentsMd = true;
  else { console.error(c.r(`Unknown option ${a}`)); process.exit(1); }
}

function allSkills() {
  return readdirSync(SKILLS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(SKILLS_DIR, d.name, 'SKILL.md'))).map((d) => d.name).sort();
}
function skillMeta(name) {
  const t = readFileSync(join(SKILLS_DIR, name, 'SKILL.md'), 'utf8');
  const m = t.match(/^description:\s*"?(.*?)"?\s*$/m);
  return { name, description: m ? m[1].replace(/\\"/g, '"') : '' };
}
function selectedSkills() {
  const all = allSkills();
  if (!opt.skills.length || opt.skills.includes('*')) return all;
  const bad = opt.skills.filter((s) => !all.includes(s));
  if (bad.length) { console.error(c.r(`Unknown skill(s): ${bad.join(', ')}. Run: npx ${pkg.name} list`)); process.exit(1); }
  return [...new Set([...opt.skills, TOOLKIT])].sort(); // toolkit is always needed
}
function detectAgents(root) {
  const found = Object.entries(AGENTS).filter(([, a]) => a.detect.some((p) => existsSync(p.startsWith('~') ? home(p) : join(root, p)))).map(([id]) => id);
  return [...new Set([...found, 'universal'])];
}
function targets(root) {
  const t = [];
  let ids = opt.agents.length ? opt.agents : opt.dirs.length ? [] : detectAgents(root);
  if (ids.includes('all') || ids.includes('*')) ids = Object.keys(AGENTS);
  for (const id of ids) {
    const a = AGENTS[id];
    if (!a) { console.error(c.r(`Unknown agent "${id}". Known: ${Object.keys(AGENTS).join(', ')}, all`)); process.exit(1); }
    t.push({ id, name: a.name, dir: opt.global ? home(a.global) : join(root, a.project) });
  }
  for (const d of opt.dirs) t.push({ id: 'custom', name: 'Custom directory', dir: resolve(root, home(d)) });
  // de-duplicate identical directories (e.g. codex + universal)
  return t.filter((x, i) => t.findIndex((y) => y.dir === x.dir) === i);
}
function readManifest(file) { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return { installs: [] }; } }

// ---------------------------------------------------------------- commands
function install() {
  const root = process.cwd();
  const skills = selectedSkills();
  const list = targets(root);
  const manifestFile = opt.global ? join(homedir(), MANIFEST) : join(root, MANIFEST);
  const manifest = readManifest(manifestFile);
  console.log(c.b(`\n${pkg.name} v${pkg.version}`) + c.d(` — ${skills.length} skills → ${list.length} location(s)${opt.global ? ' (global)' : ''}\n`));
  for (const t of list) {
    mkdirSync(t.dir, { recursive: true });
    let n = 0;
    for (const s of skills) {
      const dest = join(t.dir, s);
      if (existsSync(dest) && !opt.force) {
        const own = manifest.installs.some((x) => x.dir === t.dir && x.skills.includes(s));
        if (!own) { console.log(c.y(`  skip ${relative(root, dest) || dest} (exists, not installed by ${pkg.name}; use --force)`)); continue; }
      }
      rmSync(dest, { recursive: true, force: true });
      cpSync(join(SKILLS_DIR, s), dest, { recursive: true });
      n++;
    }
    try { chmodSync(join(t.dir, TOOLKIT, 'scripts', 'aas-tools.mjs'), 0o755); } catch { /* windows */ }
    console.log(`  ${c.g('✔')} ${t.name.padEnd(16)} ${c.d(opt.global ? t.dir : relative(root, t.dir))}  ${n} skills`);
    const prev = manifest.installs.find((x) => x.dir === t.dir);
    if (prev) { prev.skills = [...new Set([...prev.skills, ...skills])].sort(); prev.version = pkg.version; } else { manifest.installs.push({ agent: t.id, dir: t.dir, skills, version: pkg.version }); }
  }
  if (!opt.global && !opt.noShim) {
    mkdirSync(join(root, '.aas'), { recursive: true });
    cpSync(join(SKILLS_DIR, TOOLKIT, 'scripts', 'aas-tools.mjs'), join(root, '.aas', 'aas-tools.mjs'));
    try { chmodSync(join(root, '.aas', 'aas-tools.mjs'), 0o755); } catch { /* windows */ }
    console.log(`  ${c.g('✔')} Toolkit          ${c.d('.aas/aas-tools.mjs')}  (node .aas/aas-tools.mjs help)`);
    const gi = join(root, '.gitignore');
    const line = '.aas/logs/\n.aas/device.json\n.aas/evidence-run.json\n';
    if (existsSync(join(root, '.git')) && (!existsSync(gi) || !readFileSync(gi, 'utf8').includes('.aas/logs/'))) {
      writeFileSync(gi, (existsSync(gi) ? readFileSync(gi, 'utf8').replace(/\n?$/, '\n') : '') + `# automotive-android-skills\n${line}`);
      console.log(`  ${c.g('✔')} .gitignore       ${c.d('ignores .aas/logs, device.json, evidence-run.json')}`);
    }
  }
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  console.log(`\n${c.b('Next')}`);
  console.log(`  • Restart / reload your agent so it picks up the skills.`);
  console.log(`  • Ask it, e.g. ${c.b('"Use aaos-figma-delivery: <figma link> → HvacScreen.kt, board 192.168.1.50"')}`);
  console.log(`  • Check your setup: ${c.b(`npx ${pkg.name} doctor`)}`);
  console.log(`  • Agent without SKILL.md support? ${c.b(`npx ${pkg.name} export --agents-md`)}\n`);
}

function list() {
  console.log(c.b(`\n${pkg.name} v${pkg.version} — ${allSkills().length} skills\n`));
  for (const s of allSkills()) {
    const m = skillMeta(s);
    console.log(`  ${c.g(s.padEnd(28))} ${c.d(m.description.slice(0, 110) + (m.description.length > 110 ? '…' : ''))}`);
  }
  console.log(`\nAgents: ${Object.keys(AGENTS).join(', ')}, all  ·  custom: --dir <path>\n`);
}

function uninstall() {
  const root = process.cwd();
  const manifestFile = opt.global ? join(homedir(), MANIFEST) : join(root, MANIFEST);
  const manifest = readManifest(manifestFile);
  if (!manifest.installs.length) { console.log('Nothing installed by this package here.'); return; }
  const only = opt.skills.length ? opt.skills : null;
  for (const inst of manifest.installs) {
    if (opt.agents.length && !opt.agents.includes(inst.agent)) continue;
    const rm = only ? inst.skills.filter((s) => only.includes(s)) : inst.skills;
    for (const s of rm) rmSync(join(inst.dir, s), { recursive: true, force: true });
    inst.skills = inst.skills.filter((s) => !rm.includes(s));
    console.log(`  ${c.g('✔')} removed ${rm.length} skills from ${opt.global ? inst.dir : relative(root, inst.dir)}`);
  }
  manifest.installs = manifest.installs.filter((x) => x.skills.length);
  if (!manifest.installs.length) { rmSync(manifestFile, { force: true }); if (!opt.global) rmSync(join(root, '.aas', 'aas-tools.mjs'), { force: true }); }
  else writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
}

function doctor() {
  const ok = (b, label, hint = '') => console.log(`  ${b ? c.g('✔') : c.y('!')} ${label}${!b && hint ? c.d(` — ${hint}`) : ''}`);
  console.log(c.b('\nEnvironment'));
  ok(Number(process.versions.node.split('.')[0]) >= 18, `Node ${process.versions.node}`, 'Node 18+ required for the toolkit');
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  let adbOk = false; let adbVer = '';
  for (const p of [process.env.AAS_ADB, sdk && join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'), 'adb'].filter(Boolean)) {
    try { adbVer = execFileSync(p, ['version'], { encoding: 'utf8' }).split('\n')[0]; adbOk = true; break; } catch { /* next */ }
  }
  ok(adbOk, adbOk ? adbVer : 'adb not found', 'install Android SDK platform-tools, or set ANDROID_HOME / AAS_ADB');
  if (adbOk) {
    try {
      const devs = execFileSync(process.env.AAS_ADB || 'adb', ['devices'], { encoding: 'utf8' }).split('\n').slice(1).filter((l) => l.trim());
      ok(devs.length > 0, `${devs.length} device(s) connected${devs.length ? ': ' + devs.map((d) => d.split('\t')[0]).join(', ') : ''}`, 'node .aas/aas-tools.mjs device connect <ip>');
    } catch { /* ignore */ }
  }
  ok(existsSync(join(process.cwd(), 'gradlew')) || existsSync(join(process.cwd(), 'gradlew.bat')), 'Gradle wrapper in this folder', 'run from the Android project root');
  console.log(c.b('\nInstalled skills'));
  for (const f of [join(process.cwd(), MANIFEST), join(homedir(), MANIFEST)]) {
    for (const i of readManifest(f).installs) console.log(`  ${c.g('✔')} ${i.agent.padEnd(15)} ${i.skills.length} skills  ${c.d(i.dir)}  v${i.version}`);
  }
  console.log(c.b('\nDetected agents here: ') + detectAgents(process.cwd()).join(', ') + '\n');
}

function exportCmd() {
  // For agents that only read one instructions file (AGENTS.md, system prompt, custom rules).
  const skills = selectedSkills().filter((s) => s !== TOOLKIT);
  if (opt.agentsMd) {
    const file = resolve(opt.out ?? 'AGENTS.md');
    const index = skills.map((s) => { const m = skillMeta(s); return `- **${s}** — ${m.description}`; }).join('\n');
    const block = `<!-- automotive-android-skills:start -->\n## Android Automotive skills\nSkills live in \`.agents/skills/<name>/SKILL.md\` (install with \`npx ${pkg.name} install -a universal\`). When a task matches a skill below, read that SKILL.md first and follow it. Toolkit: \`node .aas/aas-tools.mjs help\`.\n\n${index}\n<!-- automotive-android-skills:end -->\n`;
    let text = existsSync(file) ? readFileSync(file, 'utf8') : '';
    text = text.includes('<!-- automotive-android-skills:start -->') ? text.replace(/<!-- automotive-android-skills:start -->[\s\S]*?<!-- automotive-android-skills:end -->\n?/, block) : text.replace(/\n?$/, text ? '\n\n' : '') + block;
    writeFileSync(file, text);
    console.log(`${c.g('✔')} skill index written to ${relative(process.cwd(), file)} — also run: npx ${pkg.name} install -a universal`);
    return;
  }
  const file = resolve(opt.out ?? 'aaos-skills.md');
  const body = skills.map((s) => readFileSync(join(SKILLS_DIR, s, 'SKILL.md'), 'utf8').replace(/^---[\s\S]*?---\n/, `\n---\n\n# Skill: ${s}\n> ${skillMeta(s).description}\n\n`)).join('\n');
  writeFileSync(file, `# Android Automotive skills (single file)\nUse the matching section below for each task. Toolkit commands: \`node .aas/aas-tools.mjs help\`.\n${body}`);
  console.log(`${c.g('✔')} ${skills.length} skills exported to ${relative(process.cwd(), file)} (paste into your agent's rules / system prompt)`);
}

function help() {
  console.log(`
${c.b(pkg.name)} v${pkg.version}
Agent Skills for Android Automotive (AAOS) platform and in-vehicle apps.

${c.b('Usage')}
  npx ${pkg.name} install [options]     Install skills into your agent(s) (default: detected agents + .agents/skills)
  npx ${pkg.name} list                  List skills
  npx ${pkg.name} uninstall [options]   Remove skills installed by this package
  npx ${pkg.name} doctor                Check Node, adb, devices and installed skills
  npx ${pkg.name} export [--agents-md]  One-file export / AGENTS.md index for agents without SKILL.md support

${c.b('Options')}
  -a, --agent <ids>   ${Object.keys(AGENTS).join(', ')}, all
  -d, --dir <path>    Install into a custom skills directory (your own agent)
  -s, --skill <names> Only these skills (aaos-toolkit is always added)
  -g, --global        User-level install (~/.claude/skills, ~/.copilot/skills, …)
      --force         Overwrite skills with the same name not installed by this package
  -o, --out <file>    Output file for export

${c.b('Examples')}
  npx ${pkg.name} install                         # detected agents + .agents/skills
  npx ${pkg.name} install -a claude-code,github-copilot
  npx ${pkg.name} install -d tools/my-agent/skills # company agent reading SKILL.md from a folder
  npx ${pkg.name} install -g -a claude-code
  npx ${pkg.name} export --agents-md              # add a skill index to AGENTS.md
`);
}

({ install, add: install, init: install, i: install, list, ls: list, uninstall, remove: uninstall, rm: uninstall, doctor, export: exportCmd, help, '--help': help, '-h': help, version: () => console.log(pkg.version), '--version': () => console.log(pkg.version) }[command] ?? (() => { console.error(c.r(`Unknown command "${command}"`)); help(); process.exit(1); }))();
