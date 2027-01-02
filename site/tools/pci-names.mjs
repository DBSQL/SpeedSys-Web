/* Makes src/pci-names.js and src/pci-storage.js: names of video cards and disk controllers that SPEEDSYS's own lists
 * (public/cards.js and controllers.js) don't have.
 *   node tools/pci-names.mjs pci.ids
 * The list is at https://pci-ids.ucw.cz/. After a new one, add 1 to VERSION in src/search.js, so that it is used for old results too. */
import { readFileSync, writeFileSync } from 'node:fs';
import { CARDS } from '../public/cards.js';
import { CONTROLLERS } from '../public/controllers.js';
import { VENDORS } from '../public/text.js';
const at = p => new URL(p, import.meta.url);
/* These make hardly anything but graphics, so that most of their devices count */
const MAKERS = { '1002': 'ATI', '10DE': 'NVIDIA', '5333': 'S3', '102B': 'Matrox', '1013': 'Cirrus Logic', '121A': '3dfx', '1023': 'Trident', '100C': 'Tseng Labs', '1163': 'Rendition', '3D3D': '3Dlabs', '10C8': 'NeoMagic',
  '126F': 'Silicon Motion', '102C': 'Chips and Technologies', '105D': 'Number Nine', '1142': 'Alliance', '18CA': 'XGI', '12D2': 'NVIDIA / SGS Thomson', '10EA': 'IGS' };
const OTHERS = { '1A03': 'ASPEED', '104A': 'STMicroelectronics', '104C': 'Texas Instruments', '1014': 'IBM', '1011': 'DEC', '100E': 'Weitek', '15AD': 'VMware', '80EE': 'VirtualBox' };
const VIDEO = /\b(GUI|S?VGA|[23]D|Graphics?|GMA|Iris|UHD|GeForce|Radeon|Rage|Quadro|Voodoo|Permedia|Kyro|PowerVR|Geode.*Video|Display|i740|DC-?100|Chrome9|UniChrome|ProSavage|Framebuffer|GPU|QXL)\b/i;
const NOT = /\b(Bridge|Audio|Modem|Sound|Capture|Decoder|Encoder|Tuner|TV|USB|xHCI|[OEU]HCI|UCSI|1394|FireWire|Ethernet|Network|LAN|Host|Memory|Codec|IDE|SATA|SCSI|RAID|AHCI|ISA|LPC|SMBus|SMU|PCIe|Root|Port|Switch|Southbridge|Northbridge|ACPI|Controller Hub|Thermal|Processor to|DRAM|MCP\S*|nForce\d?\S*|Coprocessor|HDMI|InfiniBand|NVSwitch|NVMe|Serial|Type-C|Co-processor|Dummy|GART|Signal|Performance|DMA)\b/i;
/* Of these the part in [] is what is on the box: NV38GL [Quadro FX 1300] */
const BOXED = /^(1002|10DE|5333|102B)$/;

/* The same for disk controllers */
const DISKS = { '105A': 'Promise', '1103': 'HighPoint', '1191': 'Artop/Acard', '1101': 'Initio', '197B': 'JMicron', '13C1': '3ware', '104B': 'BusLogic', '1044': 'DPT', '1069': 'Mylex', '1DE1': 'Tekram', '10CD': 'AdvanSys', '9004': 'Adaptec', '9005': 'Adaptec',
  '1000': 'LSI', '1077': 'QLogic', '17D3': 'Areca', '134A': 'DTC', '1095': 'Silicon Image' };
const DISK = /\b(E?IDE|PATA|e?S?ATA(PI)?|ATA-?\d+|SATA\S*|SATALink|SCSI|S?RAID\S*|AHCI|SAS\S*|NVMe|SSD|(Mass )?Storage|Fibre Channel|UDMA\S*|Ultra ?(33|66|100|133|DMA)\S*|DiskOnChip)\b/i;
const NO_DISK = /\b(Ethernet|Network|NIC|iSCSI|FCoE|USB|xHCI|Audio|Modem|Bridge|Switch|1394|FireWire|VGA|Graphics|Recovery|Encrypt\S*|Card Reader|Parallel Port|SPI|Serial Port|UART|SMBus|Flash Interface)\b/i;
/* Network cards with a part for storage; nobody starts DOS from them */
const LEFT_OUT = /^(1425|15B3)$/;

let vendor = '', maker = '', diskMaker = '';
const out = {}, disks = {}, clean = s => s.replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
for (const l of readFileSync(process.argv[2], 'utf8').split(/\r?\n/)) {
  const v = /^([0-9a-f]{4}) {2}(.*)$/.exec(l), d = /^\t([0-9a-f]{4}) {2}(.*)$/.exec(l);
  if (v) { vendor = v[1].toUpperCase(); maker = MAKERS[vendor] || VENDORS[vendor] || OTHERS[vendor] || v[2].replace(/ ?[([].*/, '').replace(/,? (Inc|Corp|Corporation|Co|Ltd|Limited|GmbH|LLC|Technology|Technologies|Semiconductors?|Electronics|Systems?)\b\.?/gi, '').replace(/[ ,.]+$/, ''); diskMaker = DISKS[vendor] || maker; continue; }
  if (/^C [0-9a-f]{2} /.test(l)) break;   /* the classes */
  if (!d || !vendor) continue;
  const id = d[1].toUpperCase(), all = d[2];
  if (!Object.hasOwn(CONTROLLERS, vendor + id) && !LEFT_OUT.test(vendor) && (DISKS[vendor] || DISK.test(all)) && !NO_DISK.test(all)) (disks[vendor] ||= { maker: diskMaker, devices: {} }).devices[id] = clean(all);
  if (Object.hasOwn(CARDS, vendor + id) || !(MAKERS[vendor] || VIDEO.test(all)) || NOT.test(all.replace(/\bMemory$/, '')) && !/Graphics|VGA/i.test(all)) continue;
  if (/\b(Audio|Bridge)\b/i.test(all)) continue;
  const box = /\[([^\]]*[A-Za-z]{2}[^\]]{2,})\]/.exec(all), name = (BOXED.test(vendor) && box ? box[1] + all.slice(box.index + box[0].length) : all);
  (out[vendor] ||= { maker, devices: {} }).devices[id] = clean(name);
}
const version = /Version:\s*(\S+)/.exec(readFileSync(process.argv[2], 'utf8'))[1];
function write(file, what, all) {
  let n = 0;
  const text = Object.keys(all).sort().map(v => `  '${v}': [${JSON.stringify(all[v].maker)}, {\n${Object.entries(all[v].devices).sort().map(([id, name]) => { n++; return `    '${id}': ${JSON.stringify(name)},`; }).join('\n')}\n  }],`).join('\n');
  writeFileSync(at(file), `/* Names of ${what} by PCI vendor and device. Made by tools/pci-names.mjs from pci.ids ${version}, the list of the
 * PCI ID Project, https://pci-ids.ucw.cz/, (c) Martin Mares and Albert Pool, which may be used under the GNU General Public
 * License, version 2 or later, or the 3-clause BSD License. Only on the server: it is too large for the pages. */
export const NAMES = {\n${text}\n};
`);
  console.log(file, n);
}
write('../src/pci-names.js', 'video cards', out);
write('../src/pci-storage.js', 'disk controllers', disks);
