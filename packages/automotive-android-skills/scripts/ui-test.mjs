// Tests ui-dump, tap, wait-for, scroll-to and screenshot against recorded screens (fixtures/compose.xml is a real dump).
import { spawnSync } from 'child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const tool = join(here, '../skills/aaos-toolkit/scripts/aas-tools.mjs');
const dir = mkdtempSync(join(tmpdir(), 'aas-ui-'));
const tree = join(dir, 'tree.xml');
let failed = 0;
const ok = (c, m, extra = '') => { console.log(`${c ? 'ok' : 'FAIL'} - ${m}${c ? '' : `\n${extra}`}`); if (!c) failed++; };
const run = (...args) => {
  const r = spawnSync('node', [tool, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, AAS_ADB: join(here, 'fixtures/fake-adb.mjs'), FAKE_DIR: dir, ANDROID_SERIAL: 'fake' } });
  return { code: r.status, out: r.stdout + r.stderr };
};
const show = (f) => { copyFileSync(join(here, 'fixtures', f), tree); rmSync(join(dir, 'input.log'), { force: true }); rmSync(join(dir, 'next.xml'), { force: true }); };
const input = () => (existsSync(join(dir, 'input.log')) ? readFileSync(join(dir, 'input.log'), 'utf8').trim() : '');
const check = (m, args, code, pattern, sent) => {
  const r = run(...args);
  ok(r.code === code && pattern.test(r.out) && (sent === undefined || input() === sent), m, `code ${r.code}\n${r.out}\nsent: ${input()}`);
  return r;
};

show('compose.xml');
const dump = check('Compose button gets the text of its child', ['ui-dump'], 0, /View "Save" id=save \{clickable\}/).out;
ok(/Button beside "Profile2" \(2 of 3 in this column\)/.test(dump), 'icon without a name shows its row', dump);
ok(/SeekBar \{range\}/.test(dump) && /id=ac \{clickable, not checked\}/.test(dump) && /"Defrost" \{clickable, disabled\}/.test(dump), 'slider, switch and disabled state', dump);
ok(!/TextView "Save"/.test(dump), 'text inside a button is not listed twice', dump);
check('two icons in one row: refuses', ['device', 'tap', '--near', 'Profile2'], 1, /elements match, nothing was tapped/, '');
check('"Station 1" is not "Station 11"', ['device', 'tap', '--text', 'station 1'], 0, /"Station 1"/, 'input tap 1380 54');
show('compose.xml');
const n = dump.match(/\[(\d+)\] Button beside "Profile2" .*@\(256/)[1];
check('--index taps the element of the last dump', ['device', 'tap', '--index', n], 0, /tapped/, 'input tap 256 120');
show('compose.xml');
writeFileSync(join(dir, 'next.xml'), readFileSync(tree, 'utf8').replace('Status: ready', 'Status: saved'));
const d = check('--diff prints only the change', ['device', 'tap', '--id', 'save', '--diff'], 0, /- .*Status: ready.*\n\+ .*Status: saved/).out;
ok(d.split('\n').filter((l) => /^[-+] /.test(l)).length === 2, 'no other change', d);
check('wait-for', ['device', 'wait-for', '--text', 'Status: saved'], 0, /id=status/);
check('wait-for times out', ['device', 'wait-for', '--text', 'Status: ready', '--timeout', '0'], 1, /not found/);
check('wait-for --gone', ['device', 'wait-for', '--gone', '--text', 'Status: ready'], 0, /gone/);
check('scroll-to stops at the end', ['device', 'scroll-to', '--text', 'Station 99'], 1, /end was reached/);

show('car.xml');
check('--index of another screen: refuses', ['device', 'tap', '--index', n], 1, /screen changed/, '');
check('driver and passenger: refuses', ['device', 'tap', '--desc', 'raise temperature'], 1, /2 elements match/, '');
check('--near takes the closest', ['device', 'tap', '--desc', 'raise temperature', '--near', '68°'], 0, /tapped/, 'input tap 970 720');
show('car.xml');
check('--nth counts from the left', ['device', 'tap', '--desc', 'raise temperature', '--nth', '1'], 0, /tapped/, 'input tap 230 720');
check('cluster on its own display', ['ui-dump', '--display', '2'], 0, /window "Cluster".*\n\[1\] TextView "P" \{selected\}/);
check('never another display silently', ['ui-dump', '--display', '3'], 1, /Displays with windows: 0, 2/);
check('list of displays', ['device', 'displays'], 0, /2: HDMI Screen 400x600\n3: VD 400x500 \(virtual/);
show('car.xml');
check('screenshot of the cluster uses the physical number', ['screenshot', 'c.png', '--display', '2'], 0, /64x48 on display 2/, 'screencap -p -d 4619827551948147201');
check('screenshot --region', ['screenshot', 'r.png', '--region', '16,8,32,24'], 0, /enlarged 6\.0x/);
const png = readFileSync(join(dir, 'r.png'));
ok(png.readUInt32BE(0) === 0x89504e47 && png.readUInt32BE(16) === 96 && png.readUInt32BE(20) === 96, 'region is a PNG of 96x96');
check('no screenshot of a virtual display', ['screenshot', '--display', '3'], 1, /virtual/);
writeFileSync(tree, 'ERROR: could not get idle state.\n');
check('animated screen: clear error, no old tree', ['ui-dump'], 1, /never becomes idle/);
writeFileSync(tree, '<hierarchy rotation="0"><node class="android.widget.EditText" package="a" text="A &amp; &#10;B" enabled="true" bounds="[-5,0][90,90]"/></hierarchy>');
check('dump without --windows, entities, negative bounds', ['ui-dump'], 0, /EditText "A & +B" \{editable\} @\(42,45\)|EditText "A & +B" \{editable\} @\(45,45\)/);
rmSync(dir, { recursive: true, force: true });
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('all UI tests passed');
