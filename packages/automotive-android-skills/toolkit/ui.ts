/** UI tree for an agent: states, windows, displays, and what tells similar elements apart. */
import { adb, sh } from '../../../src/adbCore';
import { decodePng, Img, pngStart } from './png';

export type Bounds = [number, number, number, number];
export interface El {
  n: number; cls: string; text: string; desc: string; id: string; pkg: string; window: string; b: Bounds;
  flags: string[];
  /** Own text and description, or the texts inside a button (Compose and custom buttons have them in children). */
  label: string;
  /** Texts beside it in the same row, for an element without a name or with twins. */
  near: string;
  /** "2 of 3 in this column" when several elements look the same in the tree. */
  alike: string;
  /** A container or picture inside a button: can be selected by id, but is not worth a line. */
  part?: boolean;
}

interface Node { tag: string; a: Record<string, string>; kids: Node[] }

const ENT: Record<string, string> = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
const unesc = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') { return ENT[e] ?? m; }
  const c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return c < 32 ? ' ' : c <= 0x10ffff ? String.fromCodePoint(c) : m;
});

function parseXml(xml: string): Node {
  const root: Node = { tag: '', a: {}, kids: [] };
  const stack = [root];
  for (const m of xml.matchAll(/<(\/?)([\w.$-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (m[1]) { if (stack.length > 1) { stack.pop(); } continue; }
    const node: Node = { tag: m[2], a: {}, kids: [] };
    for (const at of m[3].matchAll(/([\w:.-]+)="([^"]*)"/g)) { node.a[at[1]] = unesc(at[2]); }
    stack[stack.length - 1].kids.push(node);
    if (!m[4]) { stack.push(node); }
  }
  return root;
}

const on = (n: Node, k: string) => n.a[k] === 'true';
const acts = (n: Node) => ['clickable', 'long-clickable', 'checkable', 'scrollable'].some((k) => on(n, k)) || /EditText$/.test(n.a.class ?? '');
export const actionable = (e: El) => e.flags.some((f) => /^(clickable|long-clickable|editable|checked|not checked|range)$/.test(f));
const uniq = (l: string[]) => [...new Set(l.filter(Boolean))];
const inside = (i: Bounds, o: Bounds) => i[0] >= o[0] && i[1] >= o[1] && i[2] <= o[2] && i[3] <= o[3];

/** A clickable bar around other controls is not one button: its texts belong to the controls. */
const holdsControls = (n: Node): boolean => n.kids.some((k) => acts(k) || holdsControls(k));

function innerLabels(n: Node): string[] {
  return n.kids.flatMap((k) => (acts(k) ? [] : [(k.a['content-desc'] ?? '').trim(), (k.a.text ?? '').trim(), ...innerLabels(k)]));
}

/** Reads `uiautomator dump`, with and without --windows. */
export function parseTree(xml: string, display = 0): El[] {
  let root = parseXml(xml);
  const displays = root.kids.find((k) => k.tag === 'displays');
  if (displays) {
    const d = displays.kids.find((k) => k.tag === 'display' && k.a.id === String(display));
    if (!d) { return []; }
    root = d;
  }
  const els: El[] = [];
  const walk = (n: Node, area: Bounds | undefined, window: string, button: string) => {
    if (n.tag === 'window') { window = n.a.title ?? ''; }
    if (n.a['visible-to-user'] === 'false') { return; }
    const m = (n.a.bounds ?? '').match(/^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/);
    if (m && n.tag === 'node') {
      let b = m.slice(1).map(Number) as Bounds;
      // What is outside the parent cannot be seen or tapped.
      if (area) { b = [Math.max(b[0], area[0]), Math.max(b[1], area[1]), Math.min(b[2], area[2]), Math.min(b[3], area[3])]; }
      if (b[0] >= b[2] || b[1] >= b[3]) { return; }
      area = b;
      const text = (n.a.text ?? '').trim(), desc = (n.a['content-desc'] ?? '').trim(), id = (n.a['resource-id'] ?? '').replace(/^.*:id\//, '');
      const flags = ['clickable', 'long-clickable', 'scrollable', 'selected', 'focused', 'password'].filter((k) => on(n, k));
      if (on(n, 'checkable')) { flags.push(on(n, 'checked') ? 'checked' : 'not checked'); }
      if (n.a.enabled === 'false') { flags.push('disabled'); }
      if (/EditText$/.test(n.a.class ?? '')) { flags.push('editable'); }
      const range = /(SeekBar|ProgressBar|RatingBar)$/.test(n.a.class ?? ''); // Compose sliders are focusable only
      if (range) { flags.push('range'); }
      const own = uniq([desc, text]).join(' | ');
      // The text inside a button is already the label of the button.
      const repeated = !id && !acts(n) && !!own && uniq([desc, text]).every((t) => button.split(' | ').includes(t));
      if ((own || id || range || acts(n)) && !repeated) {
        els.push({
          n: els.length + 1, cls: (n.a.class ?? '').split('.').pop() ?? '', text, desc, id, pkg: n.a.package ?? '', window, b, flags,
          label: own || (on(n, 'clickable') ? uniq(innerLabels(n)).join(' | ') : ''), near: '', alike: '', part: (!own && !range && !acts(n) && !!button) || undefined,
        });
        if (on(n, 'clickable') && !own && !holdsControls(n)) { button = els[els.length - 1].label; }
      }
    }
    n.kids.forEach((k) => walk(k, area, window, button));
  };
  walk(root, undefined, '', '');
  tellApart(els);
  return els;
}

/** Named elements in the same row, the closest first. A container of the element comes last. */
function rowOf(els: El[], e: El): El[] {
  const [x, y] = center(e);
  const far = (t: El) => (inside(e.b, t.b) ? 1e6 : Math.max(t.b[0] - x, x - t.b[2], 0));
  return els.filter((t) => t !== e && t.label && t.window === e.window && t.b[1] <= y && y < t.b[3] && !inside(t.b, e.b) && (!actionable(t) || inside(e.b, t.b)))
    .sort((p, q) => far(p) - far(q));
}

/** Uses positions, not parents: Compose and many custom views have no container for a row. */
function tellApart(els: El[]) {
  const groups = new Map<string, El[]>();
  for (const e of els.filter(actionable)) {
    const k = [e.window, e.cls, e.id, e.label].join('\u0000');
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  for (const group of groups.values()) {
    for (const e of group) {
      const [x, y] = center(e);
      if (group.length > 1) {
        const column = group.filter((t) => t.b[0] <= x && x < t.b[2]);
        const same = [...(column.length > 1 ? column : group)].sort((p, q) => p.b[1] - q.b[1] || p.b[0] - q.b[0]);
        e.alike = `${same.indexOf(e) + 1} of ${same.length}${column.length > 1 ? ' in this column' : ''}`;
      }
      if (e.label && group.length === 1) { continue; }
      e.near = uniq(rowOf(els, e).slice(0, 2).map((t) => t.label)).join(' | ');
    }
  }
}

export const center = (e: El): [number, number] => [Math.floor((e.b[0] + e.b[2]) / 2), Math.floor((e.b[1] + e.b[3]) / 2)];

export function describe(e: El, density = 0): string {
  const cut = (s: string) => (s.length > 80 ? `${s.slice(0, 80)}…` : s);
  const [x, y] = center(e);
  const dp = (v: number) => Math.round((v * 160) / density);
  const w = density ? dp(e.b[2] - e.b[0]) : 0, h = density ? dp(e.b[3] - e.b[1]) : 0;
  return [`[${e.n}]`, e.cls || 'View', e.label && `"${cut(e.label)}"`, e.id && `id=${e.id}`, e.near && `beside "${cut(e.near)}"`, e.alike && `(${e.alike})`,
    e.flags.length ? `{${e.flags.join(', ')}}` : '', `@(${x},${y})`, density ? `${w}x${h}dp` : '',
    density && e.flags.includes('clickable') && (w < 76 || h < 76) ? '⚠ <76dp' : ''].filter(Boolean).join(' ');
}

export function formatTree(all: El[], density: number, max: number, pkg?: string): string {
  const els = all.filter((e) => !e.part && (!pkg || e.pkg === pkg));
  const lines: string[] = [];
  let window = '';
  for (const e of els.slice(0, max)) {
    const w = `${e.window ? `"${e.window}" ` : ''}${e.pkg}`;
    if (w !== window) { lines.push(`-- window ${w}`); window = w; }
    lines.push(describe(e, density));
  }
  const small = els.filter((e) => describe(e, density).endsWith('⚠ <76dp')).length;
  const unnamed = els.filter((e) => actionable(e) && !e.label && !e.id).length;
  return [`${els.length} elements${pkg ? ` of ${pkg} (${all.length} on the display)` : ''}${small ? `; ${small} touch targets under 76dp` : ''}${unnamed ? `; ${unnamed} actionable without a name` : ''}`,
    ...lines, els.length > max ? `… ${els.length - max} more (use --package or --max)` : ''].filter(Boolean).join('\n');
}

const FILE = '/data/local/tmp/aas_ui.xml';
export class TreeError extends Error {}

/** Never returns an old tree: the file is removed first and an error is reported. */
export async function readTree(display = 0): Promise<El[]> {
  const dump = async (opt: string) => (await sh(`rm -f ${FILE}; uiautomator dump ${opt} ${FILE} >${FILE}.log 2>&1; cat ${FILE} 2>/dev/null || cat ${FILE}.log`, 40000)).out;
  let out = '';
  // Right after a screen change the list of windows can be empty for a moment.
  for (let i = 0; i < 3; i++) {
    out = await dump('--windows');
    if (!out.includes('<displays') || out.includes('<hierarchy')) { break; }
  }
  if (!out.includes('<displays') && !/idle/i.test(out)) { // Android 10 and older have no --windows
    if (display) { throw new TreeError(`No UI tree for display ${display}: this Android version only dumps the main display.`); }
    if (!out.includes('<hierarchy')) { out = await dump(''); }
  }
  if (!out.includes('<hierarchy')) {
    throw new TreeError(/idle/i.test(out) ? 'No UI tree: the screen never becomes idle (animation, video, map). See references/ui-tree.md of the skill android-ui-automation.'
      : `No UI tree: ${out.trim().slice(0, 300) || 'no answer from uiautomator'}`);
  }
  // A plain dump gives the active window, which can be the cluster. So never take another display silently.
  const shown = [...out.matchAll(/<display id="(\d+)"/g)].map((m) => Number(m[1]));
  if (shown.length && !shown.includes(display)) { throw new TreeError(`No window in the UI tree of display ${display}. Displays with windows: ${shown.join(', ')} (use --display).`); }
  return parseTree(out.slice(out.indexOf('<')), display);
}

export interface Selector { id?: string; text?: string; desc?: string; near?: string; pkg?: string; nth?: number }

/** All elements that match. A button and the text inside it count once. */
export function select(els: El[], s: Selector): El[] {
  const low = (v: string) => v.toLowerCase().replace(/\s+/g, ' ').trim();
  const tests: ((a: string, b: string) => boolean)[] = [(a, b) => a === b,
    // Whole words only: "Station 1" is not "Station 16".
    (a, b) => { for (let i = a.indexOf(b); b && i >= 0; i = a.indexOf(b, i + 1)) { if (!/[\p{L}\p{N}_]{2}/u.test(a.slice(Math.max(0, i - 1), i + 1)) && !/[\p{L}\p{N}_]{2}/u.test(a.slice(i + b.length - 1, i + b.length + 1))) { return true; } } return false; }];
  let hits: El[] = [];
  for (const t of tests) {
    hits = els.filter((e) => (!s.pkg || e.pkg === s.pkg)
      && (s.id === undefined || t(low(e.id), low(s.id)))
      && (s.text === undefined || t(low(e.text), low(s.text)) || t(low(e.label), low(s.text)) || (e.label.includes(' | ') && e.label.split(' | ').some((p) => t(low(p), low(s.text!)))))
      && (s.desc === undefined || t(low(e.desc), low(s.desc))));
    if (hits.length) { break; }
  }
  hits = hits.filter((e) => !hits.some((o) => o !== e && actionable(o) && !actionable(e) && inside(e.b, o.b)));
  if (s.near !== undefined) {
    const is = (r: El | undefined, t: (a: string, b: string) => boolean) => !!r && r.label.split(' | ').some((p) => t(low(p), low(s.near!)));
    const found = tests.map((t) => hits.filter((e) => rowOf(els, e).some((r) => is(r, t)))).findIndex((l) => l.length);
    if (found < 0) { return []; }
    hits = hits.filter((e) => rowOf(els, e).some((r) => is(r, tests[found])));
    // Driver and passenger in one row: each button belongs to the text closest to it.
    const closest = hits.filter((e) => is(rowOf(els, e)[0], tests[found]));
    if (closest.length) { hits = closest; }
  }
  if (s.nth !== undefined) {
    const e = [...hits].sort((p, q) => p.b[1] - q.b[1] || p.b[0] - q.b[0])[s.nth - 1];
    return e ? [e] : [];
  }
  return hits;
}

/** What changed between two looks, in few lines. */
export function changes(a: El[], b: El[]): string[] {
  const key = (e: El) => [e.pkg, e.cls, e.id, e.label, e.label ? '' : e.near, e.flags.filter((f) => f !== 'focused').join(',')].join('\u0000');
  const minus = (p: El[], q: El[]) => { const left = q.map(key); return p.filter((e) => { const i = left.indexOf(key(e)); if (i < 0) { return true; } left.splice(i, 1); return false; }); };
  const cut = (l: string[]) => (l.length > 12 ? [...l.slice(0, 12), `… ${l.length - 12} more`] : l);
  return [...cut(minus(a, b).map((e) => `- ${describe(e)}`)), ...cut(minus(b, a).map((e) => `+ ${describe(e)}`))];
}

// ------------------------------------------------------------------ displays and pictures
export interface Display { id: number; unique: string; physical?: string; size: string; name: string }

/** `input`, `am` and the UI tree use the logical number; `screencap` wants the long physical one. */
export async function displays(): Promise<Display[]> {
  return parseDisplays((await sh('dumpsys display')).out);
}

export function parseDisplays(out: string): Display[] {
  const found = new Map<number, Display>();
  for (const m of out.matchAll(/mBaseDisplayInfo=DisplayInfo\{"([^"]*?)(?:, displayId (\d+))?"(.*)/g)) {
    const rest = m[3];
    const id = Number(m[2] ?? rest.match(/displayId (\d+)/)?.[1] ?? NaN);
    const unique = rest.match(/uniqueId "([^"]*)"/)?.[1] ?? '';
    const size = rest.match(/real (\d+) x (\d+)/);
    if (!Number.isNaN(id)) { found.set(id, { id, unique, physical: unique.match(/^local:(\d+)$/)?.[1], size: size ? `${size[1]}x${size[2]}` : '?', name: m[1] }); }
  }
  return [...found.values()].sort((a, b) => a.id - b.id);
}

export async function screenshot(display = 0): Promise<{ img: Img; png: Buffer }> {
  const args = ['exec-out', 'screencap', '-p'];
  if (display) {
    const d = (await displays()).find((x) => x.id === display);
    if (!d) { throw new Error(`There is no display ${display}. Run: aas-tools device displays`); }
    if (!d.physical) { throw new Error(`Display ${display} is virtual (${d.unique}); screencap cannot read it. Use the UI tree: ui-dump --display ${display}`); }
    args.push('-d', d.physical);
  }
  const r = await adb(args, { binary: true, timeoutMs: 30000 });
  const png = pngStart(r.buf);
  if (!png) { throw new Error(`No screenshot: ${(r.buf.toString('utf8').trim() || r.out).slice(0, 300) || 'no answer from screencap'}`); }
  return { img: decodePng(png), png };
}
