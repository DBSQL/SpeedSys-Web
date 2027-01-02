/* A result as lines of text: like SPEEDSYS's report file in DOS, and the short
 * notes that its screen also has. Only what a code or a cleaned report has is there. */
import { CARDS } from './cards.js';
import { CONTROLLERS } from './controllers.js';
import { line as emulator } from './emulator.js';
const has = v => v !== null && v !== undefined && v !== '';
const n = (v, d = 0) => v.toFixed(d);
export const kbs = v => v >= 10000 ? `${n(v / 1024, 1)} MB/s` : `${Math.round(v)} KB/s`;
export const tenths = v => Math.floor(v * 10 + 1e-6) / 10;   /* SPEEDSYS cuts the rest off */
export const mb = v => v >= 1024 ? `${n(v / 1024, 2)} GB` : `${v} MB`;
export const average = (m, x) => { if (m.average) return x(m.average) ?? null; if (!m.read || m.averageMMX) return null; const a = ['read', 'write', 'move'].map(k => x(m[k])); return a.every(has) ? (a[0] + a[1] + a[2]) / 3 : null; };
const way = m => m === 'write-through' ? ' WT' : m === 'write-back' ? ' WB' : m ? ` ${m}` : '';

/* A simple memory graph for results without speeds by block size: one step for each cache level and one for the
 * memory, all equally wide, because reports often don't tell a cache's size. Null if there is nothing to draw. */
export function steps(r) {
  const m = r.memory;
  if (!m || m.blockKB || !m.levels || !m.levels.length) return null;
  const last = Math.max(...m.levels), kb = l => r.cacheKB[l - 1] || (l === last && l > 1 && r.mbCache ? r.mbCache.kb : null);
  const names = m.levels.map(l => `L${l}${kb(l) ? ` ${kb(l) < 1024 ? `${kb(l)} KB` : `${+(kb(l) / 1024).toFixed(1)} MB`}` : ''}`);
  const kinds = Object.fromEntries(['read', 'write', 'move', 'readMMX', 'writeMMX', 'moveMMX', 'average', 'averageMMX'].filter(k => m[k]).map(k => [k, [...m[k].cache, m[k].memory]]).filter(([, v]) => v.length === names.length + 1 && v.every(has)));
  return Object.keys(kinds).length ? { names: [...names, 'Memory'], kinds } : null;
}

/* The level of each cached block in the memory test. 1 or 2 KB of L1 don't show in blocks from 4 KB */
export function levels(r) {
  const m = r.memory, first = r.cacheKB[0] !== null && r.cacheKB[0] < 4 ? 2 : 1;
  return m.levels || m.cacheBlocksKB.map((_, i) => first + i);
}

/* What a drive can do, from its IDENTIFY words or as a report says it */
export function modes(d) {
  const w = d.ata && d.ata.identify;
  if (!w) return { modes: d.modes || '', dma: d.dma || '', ata: '' };
  const top = bits => bits ? 31 - Math.clz32(bits) : -1, u = w[53] & 4 ? w[88] : 0;
  const pio = w[53] & 2 && w[64] & 3 ? (w[64] & 2 ? 4 : 3) : Math.min(w[51] >> 8, 2);
  const name = ['UltraDMA/16', 'UltraDMA/25', 'UltraDMA/33', 'UltraDMA/44', 'UltraDMA/66', 'ATA-100', 'ATA-133'];
  const on = top(u >> 8 & 255), old = top(w[63] >> 8 & 255);
  return {
    modes: [`PIO ${pio}`, w[63] & 255 && `DMA ${top(w[63] & 255)}`, u & 255 && `UDMA ${top(u & 255)}${name[top(u & 255)] ? ` (${name[top(u & 255)]})` : ''}`].filter(Boolean).join(', '),
    dma: on >= 0 ? `UDMA ${on}` : old >= 0 ? `DMA ${old}` : '',
    ata: w[80] > 0 && w[80] < 0xFFFF ? `ATA-${top(w[80])}` : 'ATA',
  };
}

/* The controller of the drive that was tested, or '' if that is not known. Older codes have the boot drive's, or only the chip on the VL-bus */
const named = p => Object.hasOwn(CONTROLLERS, p.vendor + p.device) ? CONTROLLERS[p.vendor + p.device] : '';
const byId = p => `${Object.hasOwn(VENDORS, p.vendor) ? VENDORS[p.vendor] : 'PCI'} ${p.vendor}:${p.device}`;
/* The number at the end of a name such as Intel 8086:3A20, or ''; r.names has the site's names for these */
const idIn = text => (/^[^:]*\b([0-9A-F]{4}:[0-9A-F]{4})$/i.exec(text) || ['', ''])[1].toUpperCase();
const known = (r, text) => r.names && Object.hasOwn(r.names, idIn(text)) ? r.names[idIn(text)] : text;
export const controller = r => known(r, tested(r));
/* The numbers of the tested drive's controller, if SPEEDSYS has no name for it, or '', and those of all such controllers */
export const controllerId = r => idIn(tested(r));
export const controllerIds = r => [...new Set([tested(r), ...(r.controllers || []).map(c => plainName(r, c)), ...(r.hbas || []).map(c => c.name)].map(idIn).filter(Boolean))].slice(0, 20);
function tested(r) {
  const own = (r.controllers || []).find(c => c.drives.some(d => d.tested));
  if (own) return plainName(r, own);
  const p = Number.isInteger(r.storagePci) ? r.pci[r.storagePci] : null;
  return p ? named(p) || byId(p) : r.storage || r.vlbIde || '';
}
const plainName = (r, c) => { const p = Number.isInteger(c.pci) ? r.pci[c.pci] : null; return p ? named(p) || byId(p) : c.name || ''; };
const nameOf = (r, c) => known(r, plainName(r, c));
/* What kind a controller is, for its label. A code has a PCI device's number but not its class, so its name must tell, or
 * a drive on an IDE port. Whatever else has a name in a code is a VL-bus or ISA IDE chip */
const kindOf = (name, pci, port) => /SATA|Serial ATA/i.test(name) ? 'SATA' : port ? 'IDE' : /SCSI|\bSAS\b|53C\d/i.test(name) ? 'SCSI' : /IDE|ATA|UDMA/.test(name) ? 'IDE'
  : !name || name === 'Unknown' || pci || /^PCI|RAID/i.test(name) ? 'Other' : 'IDE';
/* "IDE HBA1": each kind is counted for itself */
const labelled = all => { const n = {}; return all.map(({ kind, ...c }) => ({ label: `${kind} HBA${n[kind] = (n[kind] || 0) + 1}`, ...c })); };
/* The controllers as { label, name } for a result without a list of drives */
export function hbas(r) {
  if (r.hbas && r.hbas.length) return r.hbas.map(c => ({ ...c, name: known(r, c.name) }));
  const name = controller(r);
  return name ? labelled([{ kind: kindOf(name, Number.isInteger(r.storagePci)), name }]) : [];
}
/* How the tested IDE drive was probably read, '' if nobody can tell. Without a PCI bus, or on a VL-bus or ISA controller, it is
 * taken to be PIO. On PCI it is the slowest UDMA mode that allows the fastest measured speed, with 2 % for measuring; up to
 * 16.7 MB/s it can be PIO or DMA, so nothing is said */
const UDMA = [16.7, 25, 33.3, 44.4, 66.7, 100, 133.3];
export function transfer(r) {
  const d = r.disk, own = (r.controllers || []).find(c => c.drives.some(x => x.tested));
  if (!d || r.windows) return '';
  const onPci = own ? own.pci !== null : Number.isInteger(r.storagePci), name = controller(r), kind = kindOf(name, onPci, !!own && own.drives.some(x => x.port));
  const fastest = Math.max(d.bufferedRead || 0, d.read.average || 0, d.read.max || 0) * 1.024 / 1000;
  if (!fastest || /^(SATA|SCSI)$/.test(kind) || kind !== 'IDE' && !d.ata && !d.modes && !d.firmware) return '';
  /* A picture doesn't have the list of PCI devices. One with bus clocks would have PCI's */
  const pci = r.pci.length > 0 || !!r.pciBus;
  if (!pci && r.picture && !has(r.isa.mhz) && !/^(VLB|Legacy) IDE$/.test(name)) return '';
  if (!onPci && (!pci || /^(VLB|Legacy) IDE$/.test(name) || r.vlbIde && name === r.vlbIde)) return 'PIO';
  const mode = UDMA.findIndex(v => fastest <= v * 1.02);
  return mode > 0 ? `UDMA ${mode}` : '';
}
/* Every controller with its drives as { label, name, drives: [{ label, text, extra }] }, like the storage box of the screen.
 * What a drive's line has is the size and the model, or only the model. Null for codes and reports without a list */
export function storage(r) {
  if (!r.controllers || !r.controllers.some(c => c.drives.length)) return null;
  const d = r.disk;
  return labelled(r.controllers.map(c => ({ kind: kindOf(nameOf(r, c), c.pci !== null, c.drives.some(x => x.port)), name: nameOf(r, c) || 'Unknown', drives: c.drives.map(x => {
    const [, size, rest] = /^([\d.]+ ?[KMGT]B)(?: (.*))?$/.exec(x.text) || [0, '', x.text];
    return { label: x.port ? `${x.port} ${x.kind}` : `${x.kind} ${x.bios}`, extra: x.kind === 'ATAdevice', size: x.tested && d ? d.sizeMB ? mb(d.sizeMB) : 'found' : size, text: x.tested && d ? d.model || '' : rest || '' };
  }) })));
}
/* The video card: a report says it, a code has its place in the PCI list or what its BIOS says. r.card is the site's name
 * for one that only has numbers */
export const videoCard = r => r.card && cardId(r) ? r.card : cardOf(r);
/* The PCI numbers of a video card without a name here, such as 10DE:00FE, or '' */
export const cardId = r => idIn(cardOf(r));
function cardOf(r) {
  const p = Number.isInteger(r.videoPci) ? r.pci[r.videoPci] : null, key = p && p.vendor + p.device;
  return p ? Object.hasOwn(CARDS, key) ? CARDS[key] : byId(p) : r.videoCard || r.videoName || '';
}
/* The size and speed of the video memory, as SPEEDSYS writes them */
export const videoMemory = r => {
  const v = r.videoMemory;
  return v ? [has(v.kb) && (v.kb > 9999 ? `${Math.floor(v.kb / 1024)} MB` : `${v.kb} KB`), has(v.kbs) && (v.kb ? `(${kbs(v.kbs)})` : kbs(v.kbs))].filter(Boolean).join(' ') : '';
};
/* All disk controllers on the PCI bus */
export const pciControllers = r => [...new Set(r.pci.map(named).filter(Boolean))];

/* A bus clock; ~ if it was only worked out from another bus */
export const clock = b => b && has(b.mhz) ? `${b.estimated ? '~' : ''}${n(b.mhz, 2)} MHz` : null;
/* The clock measured with the time stamp counter; the name's MHz is a rounded or nominal one */
export const tsc = r => r.cpu.tscMHz ? `${n(r.cpu.tscMHz, 2)} MHz` : null;
/* What SPEEDSYS shows behind it: MMX, and SSE of an Intel or 3DNow! of an AMD processor. Codes and reports don't have the
 * bit for 3DNow!, but the signature tells it: K6-2 and later, and all Athlons. Of others it is not known, and left out */
export function extensions(r) {
  const c = r.cpu, yes = x => x ? 'Yes' : 'No', bits = parseInt(c.features, 16), id = parseInt(c.cpuid, 16), family = id >> 8 & 15, model = id >> 4 & 15;
  if (c.extensions) return c.extensions;   /* read from a picture */
  if (!c.features) return '';
  const now = !/^AMD/i.test(c.name) || !c.cpuid ? null : family === 6 || family === 15 && !(id >> 20) ? true : family !== 5 ? null : model >= 8 ? true : model < 4 || model === 6 || model === 7 ? false : null;
  return [`MMX:${yes(bits & 1 << 23)}`, /^Intel/i.test(c.name) ? `IA SSE:${yes(bits & 1 << 25)}` : now !== null ? `3DNow!:${yes(now)}` : ''].filter(Boolean).join(' ');
}
/* The tested ways to write video memory, as [mode, KB/s] */
export const videoWrites = r => r.video ? [['13h', r.video.mode13h], ['X', r.video.modeX], ['101h', r.video.mode101h]].filter(([, v]) => has(v)) : [];

/* The part "Additional Tests", as [label, value] */
export function notes(r) {
  const own = r.more, ofDrive = ([k]) => /^(ATA |Raw |Read 1|Random 4)/.test(k), emu = r.emulator ? [['Emulator', emulator(r.emulator)]] : [];
  if (own) {   /* a text report has them itself, but the word on the emulator can be another by now */
    /* A bus that was not found is left out */
    const all = own.filter(([k, v]) => k !== 'Emulator' && !(k === 'ISA bus clock' && !/MHz/.test(v))).map(([k, v]) => [k, (/^(VGA BIOS|SYS BIOS|Option ROM)$/.test(k) ? v.replace(/^([0-9A-F]{4}), ?([\d.]+KB)(?:, ?(\d+ns))?/, (_, ...p) => p.slice(0, 3).filter(Boolean).join(', ')) : / HBA\d$|^Storage Ctrl$/.test(k) ? known(r, v) : v)]), at = all.findIndex(([k]) => k === 'Random access');
    all.splice(at < 0 ? all.findLastIndex(l => !ofDrive(l)) + 1 : at, 0, ...emu);
    return { system: all.filter(l => !ofDrive(l)), drive: all.filter(ofDrive) };
  }
  const c = r.cpu, b = r.mbCache, d = r.disk, a = d && d.ata, isa = r.isa;
  const rom = o => `${o.segment}, ${o.kb}KB${has(o.ns) ? `, ${o.ns}ns` : ''}`;
  const row = (label, v) => v ? [[label, v]] : [];
  return {
    system: [
      ...row('CPU multiplier', has(c.multiplier) && `${n(c.multiplier, 1)}${c.multiplierAssumed ? ' (worked out from the clock speed)' : ''}`),
      ...row('CPU L1 cache', (has(r.cacheKB[0]) || c.l1Mode) && `${has(r.cacheKB[0]) ? `${r.cacheKB[0]} KB` : 'unknown size'}${way(c.l1Mode)}`),
      ...row('CPU bugs', c.bugs.join(', ')),
      ...row('Cyrix ID registers', c.cyrixDir && c.cyrixDir.map(x => `${x}h`).join(', ')),
      ...row('ISA bus clock', has(isa.mhz) && `${n(isa.mhz, 2)} MHz (${n(1000 / isa.mhz)} ns)`),
      ...row('PCI bus clock', clock(r.pciBus)), ...row('AGP bus clock', clock(r.agpBus)),
      ...row('ISA 8-bit read', has(isa.mhz) && has(isa.readNs) && `${isa.readNs} ns`),
      ...row('MB Cache', b && (b.kb ? `${b.kb}KB${way(b.mode)}${has(b.ns) && has(b.ramNs) ? ` (${n(b.ns)}ns/${n(b.ramNs)}ns)` : ''}` : 'not found')),
      ...row('Random access', b && has(b.ramNs) && [has(b.l1Ns) && `L1 ${+n(b.l1Ns, 1)} ns`, b.kb && has(b.ns) && `MB Cache ${+n(b.ns, 1)} ns`, `RAM ${+n(b.ramNs, 1)} ns`].filter(Boolean).join(', ')),
      ...(storage(r) || hbas(r)).map(c => [c.label, c.name]), ...row('VLB IDE', r.controllers && r.vlbIde && !r.controllers.some(c => c.name === r.vlbIde) && r.vlbIde), ...emu,
      ...(r.optionRoms || []).map(o => [o.video ? 'VGA BIOS' : 'Option ROM', rom(o) + (o.name && !o.video ? `, ${o.name}` : '')]),
      ...row('SYS BIOS', r.systemBios && has(r.systemBios.ns) && rom(r.systemBios)),
      ...videoWrites(r).map(([mode, v]) => [`VGA mode ${mode}`, `${kbs(v)}, 32 bits`]),
    ],
    drive: [
      ...row('ATA registers', a && has(a.registerNs) && `${a.registerNs} ns`),
      ...row('Raw 16-bit PIO', a && has(a.data16Ns) && `${a.data16Ns} ns, ${kbs(a.data16KBs)}`),
      ...row('Raw 32-bit PIO', a && has(a.data32Ns) && `${a.data32Ns} ns, ${kbs(a.data32KBs)}`),
      ...row('ATA commands', a && has(a.commandUs) && `${n(tenths(a.commandUs), 1)} us`),
      ...row(d && d.sequential ? `Read ${d.sequential.map(s => s.sectors).join('/')} sect.` : '', d && d.sequential && `${d.sequential.map(s => has(s.kbs) ? s.kbs : '-').join(' / ')} KB/s`),
      ...row('Random 4 KB reads', d && has(d.random4KPerSecond) && `${n(d.random4KPerSecond, 1)} per s, ${Math.floor(d.random4KPerSecond * 4)} KB/s`),
    ],
  };
}

const TYPE = { 1: 'FPM', 2: 'EDO', 4: 'SDRAM', 7: 'DDR SDRAM', 8: 'DDR2 SDRAM' };
/* A memory module, from its SPD bytes or as a report says it */
export function module(m) {
  if (!m.spd) return { type: m.type, mb: m.sizeMB, ns: m.cycleNs, part: m.part, by: m.by };
  const s = m.spd, bank = s[31], one = bank && !(bank & bank - 1);   /* two bits: banks of different size */
  const sync = s[2] === 4 || s[2] === 7, ns = (s[9] >> 4) + (s[9] & 15) / 10;
  return { type: TYPE[s[2]] || `type ${s[2]}`, mb: one && (s[2] === 4 || s[2] === 7 && bank >= 8) ? bank * 4 * s[5] : null,
    ns: sync && (s[9] & 15) < 10 && ns ? ns : null, part: m.part, by: `JEDEC bank ${m.makerBank}, ${m.maker}h` };
}

export const VENDORS = { '8086': 'Intel', '1106': 'VIA', '1039': 'SiS', '10B9': 'ALi', '1045': 'OPTi', '1022': 'AMD', '1002': 'ATI', '5333': 'S3', '102B': 'Matrox',
  '10DE': 'NVIDIA', '121A': '3dfx', '9004': 'Adaptec', '1013': 'Cirrus Logic', '10EC': 'Realtek', '10B7': '3Com', '1060': 'UMC', '105A': 'Promise',
  '1095': 'CMD / Silicon Image', '1103': 'HighPoint', '1102': 'Creative', '100B': 'National Semiconductor', '1078': 'Cyrix' };

export function report(r) {
  const out = [], rule = ` ${'─'.repeat(75)}`, c = r.cpu, d = r.disk, m = r.memory, x = notes(r);
  const put = (...l) => out.push(...l), row = (k, v) => { if (has(v) && v !== false) put(`${k.padEnd(18)}: ${v}`); };
  const title = t => put(rule, '', `                ${t}`, '');
  put(rule, `System Speed Test  Ver ${r.version}`, rule, '');
  if (!r.picture) row('CPU is in V86 mode', r.v86 ? 'Yes' : 'No'); if (r.windows) row('Windows', 'Yes');
  row('Processor', `${c.name || 'Unknown'}${c.mhz ? `  ${c.mhz} MHz` : ''}`);
  row('Frequency via TSC', tsc(r)); row('CPUID (TFMS)', c.cpuid);
  row('Feature', c.features && `${c.features}h  MMX(tm):${parseInt(c.features, 16) & 0x800000 ? 'Yes' : 'No'}`);
  r.cacheKB.forEach((kb, i) => row(`L${i + 1} Cache size`, has(kb) && `${kb} KB`));
  row('CPU speed index', has(c.benchmark) && n(c.benchmark, 2));
  put(''); row('Total memory size', has(r.memoryMB) && `${r.memoryMB} MB`); row('Memory Bandwidth', has(r.memoryBandwidth) && `${n(r.memoryBandwidth, 2)} MB/s`); row('Video', videoCard(r)); row('VESA video memory', videoMemory(r));
  if (d) {
    put(''); row('Hard drive', d.sizeMB ? mb(d.sizeMB) : 'found');
    const sub = (k, v) => { if (v) put(`                  ${k.padEnd(23)}: ${v}`); }, ms = v => has(v) ? `${n(v, 2)} ms` : null, two = (a, b) => (has(a) || has(b)) && `${a ?? '-'} / ${b ?? '-'}`;
    const speed = v => has(v) ? kbs(v) : null;
    put(`           └───── Model (PM): ${d.model || 'Unknown'}`, `                  Tested in ${d.test === 'full' ? 'FULL' : 'FAST'} mode`);
    sub('Average/Max seek time', two(ms(d.averageSeekMs), ms(d.maxSeekMs))); sub('Random seek time', ms(d.randomSeekMs)); sub('Track-to-track seek', ms(d.trackToTrackMs)); sub('Random access time', ms(d.randomAccessMs));
    if (d.verifyMeaningless) sub('Linear verify speed', 'not meaningful');
    for (const k of ['verify', 'read', 'write']) if (!(k === 'verify' && d.verifyMeaningless)) { sub(`Linear ${k} speed`, speed(d[k].average)); sub(`Min/Max ${k} speed`, two(speed(d[k].min), speed(d[k].max))); }
    sub('Buffered read speed', speed(d.bufferedRead)); sub('Hard Drive speed index', has(d.index) && n(d.index, 2));
  }
  for (const [i, c] of (storage(r) || []).entries()) { put(...(i ? [] : [''])); row(c.label, c.name); for (const x of c.drives) row(x.label, [x.size, x.text].filter(Boolean).join(' ') || 'Unknown'); }
  put(''); row('Mainboard chipset', r.chipset || 'Unknown'); row('Mainboard model', r.board || 'Unknown'); row('BIOS vendor', r.bios && `${r.bios}${r.biosDate ? ` (${r.biosDate})` : ''}`); row('OS version', r.os);

  const can = d && modes(d);
  if (d && (can.modes || d.firmware)) {
    title('ATA/ATAPI Device Information');
    put(`───<${can.ata || 'ATA'}>─ ${d.model || 'Unknown'}`);
    for (const [k, v] of [['Firmware Revision', d.firmware], ['Maximum Transfer Mode', can.modes], ['Selected DMA Transfer Mode', can.dma]]) if (v) put(`           ${k.padEnd(30)}: ${v}`);
    const w = d.ata && d.ata.identify;
    if (w && (w[217] === 1 || w[217] > 0x400 && w[217] < 0xFFFF)) put(`           ${'Spindle Speed'.padEnd(30)}: ${w[217] === 1 ? 'None (solid state)' : `${w[217]} RPM`}`);
  }
  if (m && (m.average || m.averageMMX)) {
    title(`${m.averageMMX ? 'MMX(tm) ' : ''}Cache/Memory Benchmark, averages`);
    const a = m.average || m.averageMMX; m.levels.forEach((l, i) => row(`Cache Level ${l}`, `${n(a.cache[i], 2)} MB/s`)); row('Memory', `${n(a.memory, 2)} MB/s`);
  } else if (m) for (const [k, name] of [['', ''], ['MMX', 'MMX(tm) ']]) if (m[`read${k}`]) {
    if (!k) title('Cache/Memory Benchmark'); else put('', `                ${name}Cache/Memory Benchmark`);
    const line = '─'.repeat(14), cell = v => has(v) ? `${n(v, 2).padStart(9)} MB/s` : '        -     ', head = ['Read', 'Write', 'Move', 'Average'].map((t, i) => (k && i < 3 ? `MMX ${t}` : t));
    const kinds = { read: m[`read${k}`], write: m[`write${k}`], move: m[`move${k}`] };
    const cells = (t, f) => `│ ${t.padEnd(14)}│${[kinds.read, kinds.write, kinds.move].map(f).concat(average(kinds, f)).map(cell).join('│')}│`;
    put(`                ┌${Array(4).fill(line).join('┬')}┐`, `                │${head.map(t => t.padStart(7 + Math.ceil(t.length / 2)).padEnd(14)).join('│')}│`, `┌${line}─┼${Array(4).fill(line).join('┼')}┤`,
      ...levels(r).map((l, i) => cells(`Cache Level ${l}`, s => s.cache[i])), cells('Memory', s => s.memory), `└${line}─┴${Array(4).fill(line).join('┴')}┘`);
  }
  if (r.modules.length) {
    title('Memory Modules Information');
    r.modules.map(module).forEach((s, i) => {
      put(`<Module ${i + 1}>`);
      for (const [k, v] of [['Memory Type', s.type], ['Memory Module Size', s.mb && mb(s.mb)], ['SDRAM Cycle time (tCYC)', s.ns && `${n(s.ns, 1)} ns`], ['Manufacturer', s.by], ["Manufacturer's Part Number", s.part]]) if (v) put(`           ${k.padEnd(30)}: ${v}`);
    });
  }
  if (r.pci.length) {
    title('PCI/AGP Device Information');
    for (const p of r.pci) {
      put(`VEN_${p.vendor}, DEV_${p.device}, REV_${p.revision}${p.subVendor ? `, SUBSYS_${p.subDevice}${p.subVendor}` : ''}${Object.hasOwn(VENDORS, p.vendor) ? `  ${VENDORS[p.vendor]}` : ''}`);
    }
  }
  title('Additional Tests');
  for (const [k, v] of x.system) row(k, v);
  if (x.drive.length) { put('', 'Hard drive'); for (const [k, v] of x.drive) row(k, v); }
  put(rule, '', 'End of report.');
  return out.join('\n');
}
