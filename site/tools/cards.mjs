/* Makes public/cards.js: the names of PCI video cards from SPEEDSYS's own list.
 *   node tools/cards.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
const at = p => new URL(p, import.meta.url), hex = (lo, hi) => (parseInt(hi, 16) << 8 | parseInt(lo, 16)).toString(16).toUpperCase().padStart(4, '0');
const VIDEO = /\b(GUI|VGA|SVGA|3D|2D|Graphics?|GeForce\S*|Radeon|Rage|Quadro\S*|Voodoo\S*|Video (Accelerator|Adapter)|Display)\b/i, OTHER = /\b(Bridge|Audio|Modem|Sound|Capture|Decoder|Tuner|USB|1394|Ethernet|Host|Memory Controller|Codec|IDE|SCSI|ISA)\b/i;
let vendor = null, name = '';
const out = {};
for (const l of readFileSync(at('../../src/PCIDEV.ASM'), 'latin1').split(/\r?\n/)) {
  const m = /^(?:PCIDevData\d )?DB ((?:0?[0-9A-F]{2}h,)+)'(.*)'\s*$/i.exec(l);
  if (!m) continue;
  const b = m[1].split(',').filter(Boolean).map(x => x.replace(/h$/i, ''));
  if (+b[0] === 2 && b.length === 3) { vendor = hex(b[1], b[2]); name = m[2].replace(/ ?\(.*/, '').trim(); continue; }
  if (!vendor || +b[0] !== 0 || !VIDEO.test(m[2]) || OTHER.test(m[2])) continue;
  const key = vendor + hex(b[1], b[2]);   /* without a subsystem or revision: for all of them */
  if (!out[key] || b.length === 3) out[key] = `${m[2].toLowerCase().startsWith(name.toLowerCase()) ? '' : `${name} `}${m[2]}`.replace(/''/g, "'").replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
}
const keys = Object.keys(out).sort();
writeFileSync(at('../public/cards.js'), `/* PCI video cards, by vendor and device. Made by tools/cards.mjs from SPEEDSYS's list, src/PCIDEV.ASM. */\nexport const CARDS = {\n${keys.map(k => `  '${k}': ${JSON.stringify(out[k])},`).join('\n')}\n};\n`);
console.log(keys.length);
