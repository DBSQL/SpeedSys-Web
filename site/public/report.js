/* Reads SPEEDSYS's text report (sstrepNN.txt), of 4.78 and newer, in the browser and on
 * the server. A report with a "Result code:" is only a way to carry the code. For the
 * others clean() keeps the lines known here and nothing else, because a report can also
 * have serial numbers (drive, memory, processor), the computer's and the user's name
 * and comments. What clean() makes is saved, and parse() reads it like a decoded code. */
import { inReport } from './emulator.js';
const START = /System Speed Test\s+Ver (\d{1,2})\.(\d\d)(?: beta (\d{1,2})|[^\x00-\x7f]+(\d{1,2}))?/;
const OLDEST = 478, MAX_LINES = 400;

export const isReport = text => START.test(text);
/* A file's bytes. Only ASCII matters, so the code page doesn't. */
export const textOf = bytes => Array.from(bytes, b => String.fromCharCode(b)).join('');

const SECTIONS = [['drives', /ATA\/ATAPI Device Information/, 'ATA/ATAPI Device Information'], ['mmx', /MMX\S* Cache\/Memory Benchmark/, 'MMX Cache/Memory Benchmark'],
  ['memory', /Cache\/Memory Benchmark/, 'Cache/Memory Benchmark'], ['modules', /Memory Modules Information/, 'Memory Modules Information'],
  ['pci', /PCI\S* Device Information/, 'PCI Device Information'], ['more', /^Additional Tests/, 'Additional Tests'], ['graph', /^Graphs from the picture/, 'Graphs from the picture'], ['skip', /Device Information/, '']];
const LABELS = {
  top: ['Picture', 'CPU is in V86 mode', 'Processor', 'Original CPU Clock', 'Frequency via TSC', 'External clock', 'CPUID (TFMS)', 'Feature', 'CPU Name String', 'L1 Cache size', 'L2 Cache size', 'L3 Cache size',
    'CPU speed index', 'Total memory size', 'Memory Bandwidth', 'PCI Video', 'AGP Video', 'Mainboard chipset', 'Mainboard model', 'BIOS vendor', 'OS version',
    'Hard drive 0', 'Hard drive 1', 'Hard drive 2', 'Hard drive 3', 'Hard drive 4', 'Hard drive 5', 'Hard drive 6', 'Hard drive 7'],
  disk: ['Model (PM)', 'Average/Max seek time', 'Random seek time', 'Track-to-track seek', 'Random access time', 'Linear verify speed', 'Min/Max verify speed',
    'Linear read speed', 'Min/Max read speed', 'Linear write speed', 'Min/Max write speed', 'Buffered read speed', 'Hard Drive speed index'],
  drives: ['Firmware Revision', 'Maximum Transfer Mode', 'Selected DMA Transfer Mode'],
  modules: ['Memory Module Size', 'Memory Type', 'SDRAM Cycle time (tCYC)', 'Manufacturer', "Manufacturer's Part Number"],
  more: ['EISA board ID', 'CPU multiplier', 'CPU L1 cache', 'ISA bus clock', 'PCI bus clock', 'AGP bus clock', 'VGA mode 13h', 'VGA mode X', 'VGA mode 101h', 'MB Cache', 'Storage Ctrl', ...['IDE', 'SATA', 'SCSI', 'Other'].flatMap(k => [1, 2, 3, 4, 5, 6].map(i => `${k} HBA${i}`)), 'VLB IDE', 'Emulator', 'ISA 8-bit read', 'Random access', 'Writing back', 'VGA BIOS', 'SYS BIOS', 'Option ROM', 'OptionROM', 'UserROM',
    'ATA registers', 'Raw 16-bit PIO', 'Raw 32-bit PIO', 'ATA 16-bit raw', 'ATA 32-bit raw', 'ATA commands', 'ATA 16-bit data', 'ATA 32-bit data', 'ATA command', 'Read 1/8/63 sect.', 'Read 1/8/max sect', 'Random 4 KB reads'],
};
/* Older names, shown as the newer ones. clean() keeps them, so that a saved report stays the same text */
const RENAMED = { OptionROM: 'Option ROM', UserROM: 'Option ROM', 'ATA 16-bit data': 'Raw 16-bit PIO', 'ATA 32-bit data': 'Raw 32-bit PIO', 'ATA 16-bit raw': 'Raw 16-bit PIO', 'ATA 32-bit raw': 'Raw 32-bit PIO', 'ATA command': 'ATA commands' };
/* Some versions worked out a PIO mode from a measured time ("104 ns, ~PIO 4"). It is never shown, but stays in the saved text */
const measured = (label, v) => /^(ATA|Raw) /.test(label) ? v.split(/, ?/).filter(x => !/PIO/.test(x)).join(', ') : v;
const DRAWN = ['read', 'verify', 'write'], SPED = ['read', 'write', 'move'];
LABELS.graph = [...DRAWN.map(k => `Drive ${k}`), ...['', ' MMX'].flatMap(x => SPED.map(k => `Memory ${k}${x}`)), 'Memory first block'];
const bad = text => { throw new Error(text); };

/* What to tell somebody whose code the decoder refuses; its own words are for programmers */
export const trouble = e => /does not know|older than/.test(e.message) ? 'This result is from a newer SPEEDSYS than this site knows'
  : 'The result code is damaged or cut off. Copy the report from the old PC again, or scan the QR code again';

/* The code in a report, null if it has none. A damaged one must not make it a report without. */
export function codeIn(text) {
  const at = /^[^\w\n]*Result code\s*:/m.exec(text);
  if (!at) return null;
  let code = '';
  for (const l of text.slice(at.index + at[0].length).split(/\r\n|\r|\n/).map(l => l.trim())) {
    if (!l) { if (code) break; continue; }
    if (/^-{9,}$|^End of report/.test(l) || !/[\x21-\x7e]/.test(l)) break;
    code += l;
  }
  return /^[0-9A-Z\-$*.:]+$/.test(code) ? code : bad(trouble({ message: '' }));
}

/* The lines that are kept, as [section, label, value] */
function lines(text) {
  const at = START.exec(text) || bad('This is not a report from SPEEDSYS');
  if (+at[1] * 100 + +at[2] < OLDEST) bad('This report is from an older SPEEDSYS. It takes 4.78 or newer');
  const out = [];
  let section = 'top', drive = false, end = false;
  for (const raw of text.slice(at.index + at[0].length).split(/\r\n|\r|\n/).slice(1)) {
    /* The frames and trees are not ASCII, or - + | after a conversion */
    const l = raw.replace(/[^\x20-\x7e]/g, ' ').replace(/^[^A-Za-z0-9<[]+/, '').replace(/\s+/g, ' ').trim().slice(0, section === 'graph' ? 600 : 120);
    if (/^End of report/.test(l)) { end = true; break; }
    const s = !l.includes(':') && SECTIONS.find(x => x[1].test(l));
    if (s) { section = s[0]; drive = false; if (s[2]) out.push([section, '', s[2]]); continue; }
    let m;
    if (section === 'memory' || section === 'mmx') {
      if ((m = /^(Cache Level \d|Memory)(?: :)?((?: [\d.]+ MB\/s){3}|(?: [\d.]+ MB\/s)$)/.exec(l.replace(/ ?[|+-] ?/g, ' ').replace(/ +/g, ' ')))) out.push([section, m[1], m[2].trim()]);
    } else if (section === 'pci') {
      if ((m = /VEN_[0-9A-F]{4}, DEV_[0-9A-F]{4}, REV_[0-9A-F]{2}(, SUBSYS_[0-9A-F]{8})?/.exec(l))) out.push([section, '', m[0]]);
    } else if (section === 'drives' && (m = /(Master|Slave)\W*<([^>]*)>\W*(.*)$/.exec(l))) {
      drive = /^ATA(-\d+)?$/.test(m[2]);
      if (drive) out.push([section, '', `${m[1]} <${m[2]}> ${m[3]}`]);
    } else if (section === 'modules' && (m = /^<Slot \w+>/.exec(l))) out.push([section, '', m[0]]);
    else if (section === 'top' && (m = /^Tested in (FAST|FULL) mode/.exec(l))) out.push([section, '', m[0]]);
    else if (section !== 'skip' && (section !== 'drives' || drive)) {
      const c = l.replace(/ ?: ?/, ':').indexOf(':'), flat = l.replace(/ ?: ?/, ':'), label = flat.slice(0, c);
      if (c > 0 && (LABELS[section].includes(label) || section === 'top' && LABELS.disk.includes(label))) out.push([section, label, flat.slice(c + 1)]);
    }
    if (out.length > MAX_LINES) bad('This report is too long');
  }
  if (!end || !out.some(x => x[1] === 'Processor')) bad('This report is not complete');
  const beta = +(at[3] || at[4] || 0);
  return { version: `${+at[1]}.${at[2]}`, beta, out };
}

/* The same report always gives the same text, also when it is cleaned again */
export function clean(text) {
  const { version, beta, out } = lines(text);
  return [`System Speed Test  Ver ${version}${beta ? ` beta ${beta}` : ''}`, ...out.map(([, k, v]) => k ? `${k} : ${v}` : v), 'End of report.'].join('\n');
}

/* find: the decoder's emulator(), for reports that don't say it themselves */
export function parse(text, find) {
  const { version, beta, out } = lines(text);
  const get = (section, label) => { const x = out.find(l => l[0] === section && l[1] === label); return x ? x[2] : ''; };
  const top = label => get('top', label), more = label => get('more', label);
  const num = (s, re = /(\d+(?:\.\d+)?)/) => { const m = re.exec(s); return m ? +m[1] : null; };
  const size = s => { const m = /(\d+(?:\.\d+)?) ?([KMG])B/.exec(s); return m ? +m[1] * { K: 1, M: 1024, G: 1048576 }[m[2]] : null; };   /* KB */

  const cpu = /^(.*?)\s*(?:(\d+) MHz)?$/.exec(top('Processor')), bios = /^(.*?)\s*(?:\((\d\d\/\d\d\/\d\d)\))?$/.exec(top('BIOS vendor'));
  const l1 = more('CPU L1 cache'), way = s => /\bWT\b/.test(s) ? 'write-through' : /\bWB\b/.test(s) ? 'write-back' : null;
  const cache = more('MB Cache'), access = more('Random access');
  /* ~ is a clock worked out from the other bus */
  const clock = label => { const m = /^(~?)(\d+(?:\.\d+)?) MHz/.exec(more(label)); return m ? { mhz: +m[2], estimated: !!m[1] } : null; };
  /* Newer reports have a line for each controller, the boot drive's first, but don't say which drive is on which */
  const hbas = out.filter(l => l[0] === 'more' && / HBA\d$/.test(l[1])).map(([, label, name]) => ({ label, name })), tested = disk();
  const own = hbas.length === 1 || tested && tested.bios === 0 ? hbas[0] : null;
  const r = {
    version: version + (beta ? `\u03b2${beta}` : ''), beta, unverified: true, picture: !!top('Picture'), windows: /windows/i.test(top('OS version')), v86: /^Yes/.test(top('CPU is in V86 mode')),
    cpu: { name: cpu[1], mhz: cpu[2] ? +cpu[2] : null, tscMHz: num(top('Frequency via TSC'), /^(\d+\.\d+) MHz/),
      extensions: (/, (MMX:(?:Yes|No)(?: (?:IA SSE|3DNow!):(?:Yes|No))?)$/.exec(top('Frequency via TSC')) || ['', ''])[1],
      cpuid: (/^[0-9A-F]{4}\b/.exec(top('CPUID (TFMS)')) || [null])[0], features: (/^[0-9A-F]{8}(?=h)/.exec(top('Feature')) || [null])[0], cyrixDir: null,
      multiplier: num(more('CPU multiplier')) ?? num(top('External clock'), /x (\d+(?:\.\d+)?)/), multiplierAssumed: false, l1Mode: way(l1), bugs: [], benchmark: num(top('CPU speed index')) },
    memoryMB: size(top('Total memory size')) / 1024 || null, cacheKB: [size(top('L1 Cache size')) ?? size(l1), size(top('L2 Cache size')), size(top('L3 Cache size'))],
    memoryBandwidth: num(top('Memory Bandwidth')), bios: bios[1], biosDate: bios[2] || '', board: top('Mainboard model'), eisaId: more('EISA board ID'), chipset: top('Mainboard chipset'), os: top('OS version'),
    storage: hbas.length ? own && own.name !== 'Unknown' ? own.name : '' : more('Storage Ctrl') || more('VLB IDE'), hbas, videoCard: top('AGP Video') || top('PCI Video'),
    isa: { mhz: num(more('ISA bus clock'), /([\d.]+) MHz/), ns: null, readNs: num(more('ISA 8-bit read')) ?? num(more('ISA bus clock'), /read ([\d.]+) ns/) },
    pciBus: clock('PCI bus clock'), agpBus: clock('AGP bus clock'), video: null,
    mbCache: cache ? { kb: size(cache) || 0, mode: way(cache), l1Ns: num(access, /L1 ([\d.]+) ns/), ns: num(access, /MB Cache ([\d.]+) ns/) ?? num(cache, /\(([\d.]+)ns\//), ramNs: num(access, /RAM ([\d.]+) ns/) ?? num(cache, /\/([\d.]+)ns\)/) } : null,
    memory: null, disk: tested, modules: [], more: out.filter(l => l[0] === 'more' && l[1]).map(l => [RENAMED[l[1]] || l[1], measured(l[1], l[2])]),
    pci: out.filter(l => l[0] === 'pci' && l[2].startsWith('VEN_')).map(([, , l]) => {
      const [, vendor, device, revision, sub] = /VEN_(.{4}), DEV_(.{4}), REV_(.{2})(?:, SUBSYS_(.{8}))?/.exec(l), has = sub && sub !== '00000000';
      return { vendor, device, revision, subVendor: has ? sub.slice(4) : null, subDevice: has ? sub.slice(0, 4) : null };
    }),
  };
  /* Writes of 32 bits to video memory in KB/s, as in a code: the last of the three speeds, in KB/s or MB/s */
  const wrote = ['13h', 'X', '101h'].map(mode => { const m = /(\d+(?:\.\d+)?) ([KM])B\/s/.exec(more(`VGA mode ${mode}`) || ''); return m && +m[1] ? Math.round(m[1] * (m[2] === 'M' ? 1024 : 1)) : null; });
  if (wrote.some(Boolean)) r.video = { mode13h: wrote[0], modeX: wrote[1], mode101h: wrote[2] };
  for (const [section, mmx] of [['memory', ''], ['mmx', 'MMX']]) {
    const rows = out.filter(l => l[0] === section && l[1]).map(l => [l[1], l[2].match(/[\d.]+/g).map(Number)]), ram = rows.find(x => x[0] === 'Memory');
    if (!ram) continue;
    r.memory ||= { levels: rows.filter(x => x !== ram).map(x => +x[0].slice(12)) };
    /* A picture only has the averages */
    if (ram[1].length === 1) { r.memory[mmx ? 'averageMMX' : 'average'] = { cache: rows.filter(x => x !== ram).map(x => x[1][0]), memory: ram[1][0] }; continue; }
    ['read', 'write', 'move'].forEach((kind, i) => { r.memory[kind + mmx] = { cache: r.memory.levels.map(n => (rows.find(x => x[0] === `Cache Level ${n}`) || [0, []])[1][i] ?? null), memory: ram[1][i] }; });
  }
  if (r.memory && !r.memory.read && !r.memory.average && !r.memory.averageMMX) r.memory = null;
  if (r.picture) {
    const graph = k => { const v = get('graph', k); return /^\d+(\.\d+)?( \d+(\.\d+)?){9,99}$/.test(v) ? v.split(' ').map(Number) : null; };
    for (const k of DRAWN) if (r.disk) r.disk[k].graph = graph(`Drive ${k}`);
    const first = num(get('graph', 'Memory first block'));
    if (first && r.memory) for (const x of ['', ' MMX']) for (const k of SPED) {
      const points = graph(`Memory ${k}${x}`);
      if (points && (points.length === 41 || points.length === 57)) { r.memory.blockKB = points.map((_, i) => first * 2 ** (i / 4)); r.memory[k + x.trim()] = { points, max: Math.max(...points), cache: [], memory: null }; }
    }
  }
  for (const [section, k, v] of out) {
    if (section !== 'modules') continue;
    if (/^<Slot/.test(v) && !k) r.modules.push({ type: null, sizeMB: null, cycleNs: null, part: '', by: '' });
    const m = r.modules.at(-1);
    if (!m) continue;
    if (k === 'Memory Module Size') m.sizeMB = size(v) / 1024 || null; else if (k === 'Memory Type') m.type = v;
    else if (/^SDRAM Cycle/.test(k)) m.cycleNs = num(v); else if (k === 'Manufacturer') m.by = v; else if (/Part/.test(k)) m.part = v;
  }
  r.emulator = inReport(r, more('Emulator'), find);
  return r;

  /* The first drive with a read speed, or else the first one */
  function disk() {
    const all = [];
    for (const [section, k, v] of out) {
      if (section !== 'top') continue;
      if (k.startsWith('Hard drive ')) all.push({ '': v, bios: +k.slice(11) }); else if (all.length && (LABELS.disk.includes(k) || !k)) all.at(-1)[k || 'test'] = v;
    }
    const kbs = s => { const m = /(\d+(?:\.\d+)?) ([KM])B\/s/.exec(s || ''); return m ? Math.round(+m[1] * (m[2] === 'M' ? 1024 : 1)) : null; };
    const d = all.find(x => kbs(x['Linear read speed'])) || all[0];
    if (!d) return null;
    const pair = s => (s || '').split(' / '), ms = s => num(s || '', /(\d+(?:\.\d+)?) ms/);
    const lin = kind => { const [a, b] = pair(d[`Min/Max ${kind} speed`]); return { average: kbs(d[`Linear ${kind} speed`]), min: kbs(a), max: kbs(b) }; };
    const seek = pair(d['Average/Max seek time']), model = d['Model (PM)'] || '';
    const ata = {}; let mine = false;
    for (const [section, k, v] of out) {
      if (section !== 'drives') continue;
      if (!k) mine = !!model && v.replace(/^\w+ <[^>]*> /, '') === model; else if (mine) ata[k] ??= v;
    }
    const some = out.find(l => /^Read 1\/8\//.test(l[1])), speeds = some && all.length === 1 ? some[2].split(' / ').map(s => num(s)) : [];
    const factor = some && /MB\/s/.test(some[2]) ? 1024 : 1, last = some && /63/.test(some[1]) ? 63 : null;
    return { bios: d.bios, test: /FULL/.test(d.test) ? 'full' : 'fast', verifyMeaningless: /Invalid|not meaningful/.test(d['Linear verify speed'] || ''), model, sizeMB: Math.round((size(d['']) || 0) / 1024) || null,
      maxSeekMs: ms(seek[1]), averageSeekMs: ms(seek[0]), randomSeekMs: ms(d['Random seek time']), trackToTrackMs: ms(d['Track-to-track seek']), randomAccessMs: ms(d['Random access time']),
      verify: lin('verify'), read: lin('read'), write: lin('write'), bufferedRead: kbs(d['Buffered read speed']), index: num(d['Hard Drive speed index'] || ''),
      ata: null, firmware: ata['Firmware Revision'] || '', modes: ata['Maximum Transfer Mode'] || '', dma: ata['Selected DMA Transfer Mode'] || '',
      sequential: last && speeds.length === 3 && speeds.some(v => v) ? [1, 8, last].map((sectors, i) => ({ sectors, kbs: speeds[i] && Math.round(speeds[i] * factor) })) : null,
      random4KPerSecond: all.length === 1 ? num(more('Random 4 KB reads')) : null };
  }
}
