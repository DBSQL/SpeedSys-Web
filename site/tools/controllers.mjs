/* Makes public/controllers.js: the names of PCI disk controllers from SPEEDSYS's own list.
 *   node tools/controllers.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
const at = p => new URL(p, import.meta.url), SHORT = { '8086': 'Intel', '1106': 'VIA', '1039': 'SiS', '10B9': 'ALi', '1022': 'AMD', '1002': 'ATI', '105A': 'Promise', '1095': 'CMD', '1103': 'HighPoint', '9004': 'Adaptec', '9005': 'Adaptec',
  '1000': 'NCR/LSI', '1045': 'OPTi', '10AD': 'Winbond', '1060': 'UMC', '104B': 'BusLogic', '1077': 'QLogic', '1078': 'Cyrix', '10DE': 'NVIDIA', '1191': 'Artop/Acard', '1283': 'ITE', '1055': 'SMSC', '1066': 'PicoPower', '1042': 'PC Tech', '1080': 'Contaq/Cypress', '1166': 'ServerWorks' };
let vendor = null, name = '';
/* Cards that SPEEDSYS's own additions name, not yet in that file */
const out = { '105A3D75': 'Promise PDC20775 SATAII150 TX2plus' }, hex = (lo, hi) => (parseInt(hi, 16) << 8 | parseInt(lo, 16)).toString(16).toUpperCase().padStart(4, '0');
for (const l of readFileSync(at('../../src/PCIDEV.ASM'), 'latin1').split(/\r?\n/)) {
  const m = /^(?:PCIDevData\d )?DB ((?:0?[0-9A-F]{2}h,)+)'(.*)'\s*$/i.exec(l);
  if (!m) continue;
  const b = m[1].split(',').filter(Boolean).map(x => x.replace(/h$/i, ''));
  if (+b[0] === 2 && b.length === 3) { vendor = hex(b[1], b[2]); name = SHORT[vendor] || m[2].split(/[ ,/(]/)[0]; continue; }
  if (!vendor || +b[0] !== 0 || !/\b(E?IDE|SCSI|RAID|S?ATA|ATAPI|FastTra[ck]\d*|Ultra(33|66|100|133))\b/i.test(m[2]) || /\b(USB|Audio|Modem|Ethernet|VGA)\b|1394|to ISA/i.test(m[2])) continue;
  const key = vendor + hex(b[1], b[2]), plain = b.length === 3;   /* without a subsystem or revision: for all of them */
  if (!out[key] || plain) out[key] = `${m[2].toLowerCase().startsWith(name.toLowerCase()) ? '' : `${name} `}${m[2].replace(/^LSI(?=53C)/, '')}`.replace(/''/g, "'").replace(/[^\x20-\x7e]/g, '').replace(/ Controller\b.*$/, '').replace(/\s+/g, ' ').trim();
}
const keys = Object.keys(out).sort();
writeFileSync(at('../public/controllers.js'), `/* PCI disk controllers, by vendor and device. Made by tools/controllers.mjs from SPEEDSYS's list, src/PCIDEV.ASM. */\nexport const CONTROLLERS = {\n${keys.map(k => `  '${k}': ${JSON.stringify(out[k])},`).join('\n')}\n};\n`);
console.log(keys.length);
