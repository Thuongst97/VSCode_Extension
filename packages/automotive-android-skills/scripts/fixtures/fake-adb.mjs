#!/usr/bin/env node
// Answers like adb for ui-test.mjs. FAKE_DIR/tree.xml is the screen; "input …" is written to FAKE_DIR/input.log.
import { appendFileSync, copyFileSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';

const dir = process.env.FAKE_DIR;
const args = process.argv.slice(2);
if (args[0] === '-s') args.splice(0, 2);
const cmd = args.slice(1).join(' ');
const say = (s) => process.stdout.write(s);
if (args[0] === 'exec-out' && cmd.startsWith('screencap')) {
  appendFileSync(join(dir, 'input.log'), `${cmd}\n`);
  say('[Warning] Multiple displays were found, but no display id was specified!\n'); // seen on multi-display builds
  say(readFileSync(new URL('./screen.png', import.meta.url)));
} else if (cmd.includes('uiautomator dump')) say(readFileSync(join(dir, 'tree.xml')));
else if (cmd.startsWith('input')) {
  appendFileSync(join(dir, 'input.log'), `${cmd}\n`);
  if (existsSync(join(dir, 'next.xml'))) copyFileSync(join(dir, 'next.xml'), join(dir, 'tree.xml'));
} else if (cmd === 'dumpsys display') say('mBaseDisplayInfo=DisplayInfo{"Built-in Screen", displayId 0", real 1024 x 768, uniqueId "local:4619827259835644672"\n  mBaseDisplayInfo=DisplayInfo{"HDMI Screen", displayId 2", real 400 x 600, uniqueId "local:4619827551948147201"\n  mBaseDisplayInfo=DisplayInfo{"VD", displayId 3", real 400 x 500, uniqueId "virtual:x"\n');
else if (cmd.startsWith('wm density')) say('Physical density: 160\n');
else if (cmd.startsWith('getprop')) say('Fake\n13\n33\ntrue\nPhysical size: 1024x768\nPhysical density: 160\n');
