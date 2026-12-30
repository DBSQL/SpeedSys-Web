/* Results as PNG pictures, to be shown on message boards: SPEEDSYS's graphics screen dot for
 * dot, and a small banner. Many boards refuse SVG, and Workers can't draw, so this has its own
 * lines, letters and PNG file. The screen itself is laid out in ../public/screen.js. */
import { screen } from '../public/screen.js';
import { average } from '../public/text.js';
import { tag } from '../public/emulator.js';
import { FONT } from '../public/font.js';

/* The colours of style.css; at most 16, so that a dot takes 4 bits */
const COLORS = { black: '000000', white: 'ffffff', lgray: 'aaaaaa', cyan: '55ffff', teal: '00aaaa', bar: '5555ff', yellow: 'ffff55', blue: '7c7cff', green: '55ff55', dgreen: '00b400', brown: 'cc7a1e', red: 'ff6060', magenta: 'ff55ff' };
const NUMBER = Object.fromEntries(Object.keys(COLORS).map((k, i) => [k, i]));
const LETTERS = Object.fromEntries(Object.entries(FONT).map(([c, h]) => [c, Array.from({ length: 8 }, (_, y) => parseInt(h.slice(y * 2, y * 2 + 2), 16))]));

class Picture {
  constructor(w, h) { this.w = w; this.h = h; this.dots = new Uint8Array(w * h); }
  dot(x, y, color) { if (x >= 0 && x < this.w && y >= 0 && y < this.h) this.dots[y * this.w + x] = NUMBER[color]; }
  fill(x, y, w, h, color) {
    const from = Math.max(0, x), to = Math.min(this.w, x + w), n = NUMBER[color];
    if (from < to) for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) this.dots.fill(n, j * this.w + from, j * this.w + to);
  }
  frame(x, y, w, h, color) { this.fill(x, y, w, 1, color); this.fill(x, y + h - 1, w, 1, color); this.fill(x, y, 1, h, color); this.fill(x + w - 1, y, 1, h, color); }
  line(x, y, x2, y2, color, every = 1) {
    const n = Math.max(Math.abs(x2 - x), Math.abs(y2 - y)) || 1;
    for (let i = 0; i <= n; i += every) this.dot(Math.round(x + (x2 - x) * i / n), Math.round(y + (y2 - y) * i / n), color);
  }
  text(x, y, t, color, size = 1) {
    for (const c of t) {
      (LETTERS[c] || LETTERS['?']).forEach((bits, j) => { if (bits) for (let i = 0; i < 6; i++) if (bits & 128 >> i) { if (size === 1) this.dot(x + i, y + j, color); else this.fill(x + i * size, y + j * size, size, size, color); } });
      x += 6 * size;
    }
  }
  async png() {
    const row = this.w >> 1, raw = new Uint8Array((row + 1) * this.h);
    for (let y = 0, i = 0, to = 0; y < this.h; y++) { to++; for (let x = 0; x < row; x++, i += 2) raw[to++] = this.dots[i] << 4 | this.dots[i + 1]; }   /* the width is even */
    const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, this.w); v.setUint32(4, this.h); head[8] = 4; head[9] = 3;
    return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('PLTE', Uint8Array.from(Object.values(COLORS).join('').match(/../g), h => parseInt(h, 16))), part('IDAT', packed), part('IEND', new Uint8Array(0))]).arrayBuffer();
  }
}
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
function part(name, data) {
  const b = new Uint8Array(data.length + 12), v = new DataView(b.buffer);
  v.setUint32(0, data.length); b.set(new TextEncoder().encode(name), 4); b.set(data, 8);
  let c = 0xFFFFFFFF;
  for (let i = 4; i < data.length + 8; i++) c = CRC[(c ^ b[i]) & 255] ^ c >>> 8;
  v.setUint32(data.length + 8, ~c >>> 0);
  return b;
}

/* Draws the few kinds of SVG elements that screen() makes */
function element(p, tag, a, text) {
  const all = (a.class || '').split(' '), named = all.find(c => c.startsWith('c-')), color = named ? named.slice(2) : { f: 'cyan', dots: 'teal', black: 'black', fill: 'bar' }[all[0]], at = Math.floor;
  if (tag === 'rect') { if (all[0] === 'f') p.frame(at(a.x), at(a.y), a.width + 1, a.height + 1, color); else p.fill(at(a.x), at(a.y), Math.max(1, Math.round(a.width)), a.height, color); }
  if (tag === 'path') {
    let x = 0, y = 0;
    for (const [, c, n] of a.d.matchAll(/([MHVh])([\d. -]+)/g)) {
      const [i, j] = n.trim().split(' ').map(Number), x0 = x, y0 = y;
      if (c === 'M') { x = i; y = j; continue; }
      if (c === 'V') y = i; else x = c === 'h' ? x + i : i;
      p.line(at(x0), at(y0), at(x), at(y), color, all[0] === 'dots' ? 4 : 1);
    }
  }
  if (tag === 'polyline') a.points.split(' ').map(s => s.split(',').map(Number)).forEach(([x, y], i, l) => { if (i) p.line(Math.round(l[i - 1][0]), Math.round(l[i - 1][1]), Math.round(x), Math.round(y), color); });
  if (tag === 'text') {
    const x = Math.round(a.x), y = a.y - 7;
    if (all.includes('over')) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.text(x + i, y + j, text, 'black');
    p.text(x, y, text, color);
  }
}

export function large(r, address) {
  const p = new Picture(640, 480);
  screen(r, address, (tag, a, text) => { element(p, tag, a, text); return { append() {} }; });
  return p.png();
}

/* 468 x 60, the usual size of a banner */
export function small(r, address) {
  const p = new Picture(468, 60), c = r.cpu, cut = (t, n) => t.length > n ? `${t.slice(0, n - 1)}…` : t, short = v => v.toFixed(v < 1000 ? 2 : 0);
  p.frame(0, 0, 468, 60, 'cyan');
  const mhz = c.mhz ? ` ${c.mhz} MHz` : '';
  p.text(8, 6, cut(c.name || 'Unknown processor', 37 - mhz.length) + mhz, 'white', 2);
  const speed = r.memory && average(r.memory, s => s.memory), odd = cut(tag(r.emulator).replace(', says the submitter', ''), 30) || (r.windows ? 'under Windows' : r.v86 ? 'in V86 mode' : r.unverified ? 'not verified' : '');
  let x = 8;
  for (const [k, v] of [['CPU', c.benchmark && short(c.benchmark)], ['MEM', speed && speed.toFixed(0) + 'MB/s'], ['HDD', r.disk && r.disk.index && short(r.disk.index)]]) {
    if (!v) continue;
    p.text(x, 26, k, 'cyan', 2); p.text(x + 42, 26, v, 'yellow', 2);
    x += 42 + v.length * 12 + 18;
  }
  const end = `${odd && `${odd}  `}${address}`;
  p.text(460 - address.length * 6, 47, address, 'green'); if (odd) p.text(460 - end.length * 6, 47, odd, 'yellow');
  p.text(8, 47, cut([r.chipset, r.disk && r.disk.model].filter(Boolean).join(', '), 73 - end.length), 'lgray');
  return p.png();
}
