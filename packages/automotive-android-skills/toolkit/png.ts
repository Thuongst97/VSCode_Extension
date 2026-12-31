/** Small PNG reader/writer for screenshots (no dependencies). */
import { deflateSync, inflateSync } from 'zlib';

export interface Img { w: number; h: number; px: Uint8Array } // RGB, 3 bytes per pixel
export type Box = [number, number, number, number];

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Some multi-display builds print a warning in front of the picture. */
export function pngStart(buf: Buffer): Buffer | undefined {
  const i = buf.indexOf(SIG);
  return i < 0 ? undefined : buf.subarray(i);
}

export function decodePng(buf: Buffer): Img {
  let w = 0, h = 0, ch = 0, bytes = 1;
  const idat: Buffer[] = [];
  for (let p = 8; p + 8 <= buf.length;) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4);
      ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[d[9]] ?? 0;
      bytes = d[8] / 8;
      if (!ch || (bytes !== 1 && bytes !== 2) || d[12]) { throw new Error('unsupported PNG format'); }
    } else if (type === 'IDAT') { idat.push(d); } else if (type === 'IEND') { break; }
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = ch * bytes, stride = w * bpp;
  if (!w || raw.length < (stride + 1) * h) { throw new Error('damaged PNG'); }
  const px = new Uint8Array(w * h * 3);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let add = 0;
      if (f === 1) { add = a; } else if (f === 2) { add = b; } else if (f === 3) { add = (a + b) >> 1; } else if (f === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] += add;
    }
    for (let x = 0; x < w; x++) {
      const s = x * bpp, t = (y * w + x) * 3;
      px[t] = line[s]; px[t + 1] = line[ch >= 3 ? s + bytes : s]; px[t + 2] = line[ch >= 3 ? s + 2 * bytes : s];
    }
    prev = line;
  }
  return { w, h, px };
}

export function encodePng(img: Img): Buffer {
  const stride = img.w * 3;
  const raw = Buffer.alloc((stride + 1) * img.h);
  for (let y = 0; y < img.h; y++) { raw.set(img.px.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1); }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(img.w, 0); head.writeUInt32BE(img.h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([SIG, chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) { c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return c >>> 0; });
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  let c = 0xffffffff;
  for (const b of body) { c = CRC[(c ^ b) & 255] ^ (c >>> 8); }
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

/** Cut `box` out and resize it to w × h: average when smaller, bilinear when larger. */
export function cropResize(src: Img, box: Box, w: number, h: number): Img {
  const px = new Uint8Array(w * h * 3);
  const sx = (box[2] - box[0]) / w, sy = (box[3] - box[1]) / h;
  const at = (x: number, y: number, c: number) => src.px[(Math.min(src.h - 1, Math.max(0, y)) * src.w + Math.min(src.w - 1, Math.max(0, x))) * 3 + c];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = (y * w + x) * 3;
      if (sx > 1 || sy > 1) {
        const x0 = Math.floor(box[0] + x * sx), x1 = Math.max(x0 + 1, Math.floor(box[0] + (x + 1) * sx));
        const y0 = Math.floor(box[1] + y * sy), y1 = Math.max(y0 + 1, Math.floor(box[1] + (y + 1) * sy));
        const sum = [0, 0, 0]; const n = (x1 - x0) * (y1 - y0);
        for (let j = y0; j < y1; j++) { for (let i = x0; i < x1; i++) { for (let c = 0; c < 3; c++) { sum[c] += at(i, j, c); } } }
        for (let c = 0; c < 3; c++) { px[t + c] = Math.round(sum[c] / n); }
      } else {
        const fx = box[0] + (x + 0.5) * sx - 0.5, fy = box[1] + (y + 0.5) * sy - 0.5;
        const x0 = Math.floor(fx), y0 = Math.floor(fy), dx = fx - x0, dy = fy - y0;
        for (let c = 0; c < 3; c++) {
          px[t + c] = Math.round((at(x0, y0, c) * (1 - dx) + at(x0 + 1, y0, c) * dx) * (1 - dy) + (at(x0, y0 + 1, c) * (1 - dx) + at(x0 + 1, y0 + 1, c) * dx) * dy);
        }
      }
    }
  }
  return { w, h, px };
}

export function isBlank(img: Img): boolean {
  for (let i = 3; i < img.px.length; i++) { if (Math.abs(img.px[i] - img.px[i % 3]) > 6) { return false; } }
  return true;
}

/** Share of changed pixels and the area around them. */
export function compare(a: Img, b: Img): { share: number; box?: Box } {
  if (a.w !== b.w || a.h !== b.h) { return { share: 1, box: [0, 0, b.w, b.h] }; }
  let n = 0; const box: Box = [a.w, a.h, 0, 0];
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const t = (y * a.w + x) * 3;
      if (Math.max(Math.abs(a.px[t] - b.px[t]), Math.abs(a.px[t + 1] - b.px[t + 1]), Math.abs(a.px[t + 2] - b.px[t + 2])) > 24) {
        n++; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
      }
    }
  }
  return { share: n / (a.w * a.h), box: n ? box : undefined };
}
