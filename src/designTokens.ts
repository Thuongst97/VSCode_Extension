/**
 * Convert Figma variables/styles (output of the Figma MCP `get_variable_defs` tool)
 * into Android code: Jetpack Compose theme files or XML resources.
 * Deterministic — the model does not have to write (and pay output tokens for) boilerplate.
 */

export type TokenTarget = 'compose' | 'xml';

export interface ParsedTokens {
  colors: { name: string; argb: string; source: string }[];
  dimens: { name: string; value: number; source: string }[];
  fonts: { name: string; family?: string; size?: number; weight?: number; lineHeight?: number; letterSpacing?: number; source: string }[];
  skipped: string[];
}

export interface GeneratedFile { path: string; content: string }

const KOTLIN_KEYWORDS = new Set(['as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun', 'if', 'in', 'interface', 'is', 'null', 'object', 'package', 'return', 'super', 'this', 'throw', 'true', 'try', 'typealias', 'typeof', 'val', 'var', 'when', 'while']);

/** "Color/Primary 500" → "colorPrimary500" (Kotlin) */
export function camelName(raw: string): string {
  const parts = raw.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) { return 'token'; }
  let s = parts.map((p, i) => (i === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1))).join('');
  if (/^[0-9]/.test(s)) { s = 't' + s; }
  return KOTLIN_KEYWORDS.has(s) ? s + 'Token' : s;
}

/** "Color/Primary 500" → "color_primary_500" (Android resources) */
export function snakeName(raw: string): string {
  let s = raw.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  if (!s) { s = 'token'; }
  return /^[0-9]/.test(s) ? 't_' + s : s;
}

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();

/** Returns AARRGGBB or undefined. Accepts #RGB, #RRGGBB, #RRGGBBAA (CSS order), rgb(), rgba(). */
export function parseColor(v: string): string | undefined {
  const t = v.trim();
  let m = t.match(/^#([0-9a-f]{3})$/i);
  if (m) { const [r, g, b] = m[1].split('').map((c) => c + c); return ('FF' + r + g + b).toUpperCase(); }
  m = t.match(/^#([0-9a-f]{6})$/i);
  if (m) { return ('FF' + m[1]).toUpperCase(); }
  m = t.match(/^#([0-9a-f]{6})([0-9a-f]{2})$/i);
  if (m) { return (m[2] + m[1]).toUpperCase(); }
  m = t.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i);
  if (m) {
    let a = 1;
    if (m[4]) { a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]); }
    return hex2(a * 255) + hex2(+m[1]) + hex2(+m[2]) + hex2(+m[3]);
  }
  return undefined;
}

function parseFont(v: string) {
  if (!/^\s*Font\s*\(/i.test(v)) { return undefined; }
  const field = (k: string) => {
    const m = v.match(new RegExp(k + String.raw`\s*:\s*("([^"]*)"|[^,)]+)`, 'i'));
    return m ? (m[2] ?? m[1]).trim() : undefined;
  };
  const num = (k: string) => {
    const s = field(k);
    if (s === undefined || /auto/i.test(s)) { return undefined; }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : undefined;
  };
  const size = num('size');
  let lineHeight = num('lineHeight');
  const lh = field('lineHeight');
  // "150%" or a bare 150 for a 14px font are percentages, not pixels
  if (size && lineHeight !== undefined && ((lh ?? '').endsWith('%') || lineHeight > size * 3)) { lineHeight = +((size * lineHeight) / 100).toFixed(2); }
  return { family: field('family'), size, weight: num('weight'), lineHeight, letterSpacing: num('letterSpacing') };
}

export function parseTokens(input: unknown): ParsedTokens {
  let obj: any = input;
  if (typeof input === 'string') {
    try { obj = JSON.parse(input); } catch { obj = Object.fromEntries(input.split(/\r?\n/).map((l) => l.split(/:\s*/, 2)).filter((p) => p.length === 2)); }
  }
  const out: ParsedTokens = { colors: [], dimens: [], fonts: [], skipped: [] };
  const flat: [string, string][] = [];
  const walk = (o: any, prefix: string) => {
    for (const [k, v] of Object.entries(o ?? {})) {
      const name = prefix ? `${prefix}/${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) { walk(v, name); } else { flat.push([name, String(v)]); }
    }
  };
  walk(obj, '');
  for (const [name, value] of flat) {
    const color = parseColor(value);
    if (color) { out.colors.push({ name, argb: color, source: value }); continue; }
    const font = parseFont(value);
    if (font) { out.fonts.push({ name, ...font, source: value }); continue; }
    const n = value.trim().match(/^(-?\d+(?:\.\d+)?)(px|dp)?$/i);
    if (n) { out.dimens.push({ name, value: parseFloat(n[1]), source: value }); continue; }
    out.skipped.push(`${name}: ${value}`);
  }
  return out;
}

const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

function uniq<T extends { name: string }>(items: T[], f: (s: string) => string): (T & { id: string })[] {
  const seen = new Map<string, number>();
  return items.map((it) => {
    let id = f(it.name);
    const c = seen.get(id) ?? 0;
    seen.set(id, c + 1);
    if (c) { id = `${id}${c + 1}`; }
    return { ...it, id };
  });
}

const WEIGHTS: Record<number, string> = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Normal', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };

export function generate(tokens: ParsedTokens, target: TokenTarget, pkg = 'com.example.ui.theme', prefix = ''): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const header = `// Generated by Token Guard from Figma variables. Re-generate instead of editing by hand.\n`;
  const pre = (s: string) => (prefix ? `${prefix} ${s}` : s);
  if (target === 'compose') {
    const pkgDir = pkg.replace(/\./g, '/');
    if (tokens.colors.length) {
      const rows = uniq(tokens.colors, (n) => camelName(pre(n))).map((c) => `val ${c.id} = Color(0x${c.argb}) // ${c.name}`);
      files.push({ path: `${pkgDir}/FigmaColors.kt`, content: `${header}package ${pkg}\n\nimport androidx.compose.ui.graphics.Color\n\n${rows.join('\n')}\n` });
    }
    if (tokens.dimens.length) {
      const rows = uniq(tokens.dimens, (n) => camelName(n)).map((d) => `    val ${d.id} = ${fmtNum(d.value)}.dp // ${d.name}`);
      files.push({ path: `${pkgDir}/FigmaDimens.kt`, content: `${header}package ${pkg}\n\nimport androidx.compose.ui.unit.dp\n\nobject ${prefix ? camelName(prefix).replace(/^./, (c) => c.toUpperCase()) : ''}FigmaDimens {\n${rows.join('\n')}\n}\n` });
    }
    if (tokens.fonts.length) {
      const rows = uniq(tokens.fonts, (n) => camelName(n)).map((f) => {
        const args = [
          f.size !== undefined ? `fontSize = ${fmtNum(f.size)}.sp` : '',
          f.weight !== undefined ? `fontWeight = FontWeight.${WEIGHTS[Math.round(f.weight / 100) * 100] ?? `W${f.weight}`}` : '',
          f.lineHeight !== undefined ? `lineHeight = ${fmtNum(f.lineHeight)}.sp` : '',
          f.letterSpacing !== undefined && f.letterSpacing !== 0 ? `letterSpacing = ${fmtNum(f.letterSpacing)}.sp` : '',
        ].filter(Boolean);
        return `    // ${f.name}${f.family ? ` — font family "${f.family}": map it to your FontFamily` : ''}\n    val ${f.id} = TextStyle(${args.join(', ')})`;
      });
      files.push({
        path: `${pkgDir}/FigmaTypography.kt`,
        content: `${header}package ${pkg}\n\nimport androidx.compose.ui.text.TextStyle\nimport androidx.compose.ui.text.font.FontWeight\nimport androidx.compose.ui.unit.sp\n\nobject FigmaTypography {\n${rows.join('\n')}\n}\n`,
      });
    }
  } else {
    if (tokens.colors.length) {
      const rows = uniq(tokens.colors, (n) => snakeName(pre(n))).map((c) => `    <color name="${c.id}">#${c.argb}</color> <!-- ${c.name.replace(/--/g, '-')} -->`);
      files.push({ path: 'res/values/figma_colors.xml', content: `<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by Token Guard from Figma variables. -->\n<resources>\n${rows.join('\n')}\n</resources>\n` });
    }
    const dims = [
      ...uniq(tokens.dimens, (n) => snakeName(pre(n))).map((d) => `    <dimen name="${d.id}">${fmtNum(d.value)}dp</dimen>`),
      ...uniq(tokens.fonts.filter((f) => f.size !== undefined), (n) => snakeName(pre(n)) + '_size').map((f) => `    <dimen name="${f.id}">${fmtNum(f.size!)}sp</dimen>`),
    ];
    if (dims.length) {
      files.push({ path: 'res/values/figma_dimens.xml', content: `<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by Token Guard from Figma variables. -->\n<resources>\n${dims.join('\n')}\n</resources>\n` });
    }
  }
  return files;
}
