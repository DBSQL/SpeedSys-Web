/* Makes public/font.js, the letters of SPEEDSYS's graphics screen, from the original source:
 *   node tools/font.mjs [show] */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const at = p => fileURLToPath(new URL(p, import.meta.url));
const lines = readFileSync(at('../../src/AVVLIB.ASM'), 'latin1').split(/\r?\n/), from = lines.findIndex(l => /^font6x8\s/.test(l)), bytes = [];
for (let i = from; ; i++) {
  const m = /^\S*\s+DB\s+([0-9A-Fh,\s]+?)\s*(;.*)?$/i.exec(lines[i]);
  if (!m || i > from && !/^\s/.test(lines[i])) break;
  bytes.push(...m[1].split(',').map(x => x.trim()).map(x => /h$/i.test(x) ? parseInt(x, 16) : parseInt(x, 10)));
}
const glyph = n => bytes.slice(n * 8, n * 8 + 8);
if (process.argv[2] === 'show') {
  console.log(bytes.length / 8);
  for (let n = +process.argv[3] || 0; n < bytes.length / 8; n += 16) {
    console.log(n);
    for (let y = 0; y < 8; y++) console.log(Array.from({ length: 16 }, (_, i) => (glyph(n + i)[y] ?? 0).toString(2).padStart(8, '0').slice(0, 6).replace(/0/g, '.').replace(/1/g, '#')).join(' '));
  }
}
else {
  const more = { 'β': '3048704848704000', '…': '0000000000005400', '└': 196 - 4, '─': 196 }, hex = g => g.map(b => b.toString(16).padStart(2, '0')).join('');
  const all = [...Array.from({ length: 95 }, (_, i) => [String.fromCharCode(32 + i), hex(glyph(32 + i))]), ...Object.entries(more).map(([c, g]) => [c, typeof g === 'number' ? hex(glyph(g)) : g])];
  if (all.some(([, h]) => h.length !== 16)) throw new Error('A letter is not complete');
  writeFileSync(at('../public/font.js'), `/* Made by tools/font.mjs: the letters of 6 x 8 dots of SPEEDSYS's graphics screen, from src/AVVLIB.ASM.\n * Each is 8 bytes, one for a line, highest bit on the left. Only β and … are new. */\nexport const FONT = {\n${all.map(([c, h]) => `  ${JSON.stringify(c)}: '${h}',`).join('\n')}\n};\n`);
  console.log(all.length);
}
