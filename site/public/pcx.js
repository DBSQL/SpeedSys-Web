/* Reads the results from a picture of SPEEDSYS's screen, the .PCX file it saves. SPEEDSYS draws
 * every letter from the same 6 x 8 dots, so letters are compared dot for dot and never guessed; a value
 * that something covers is left out. The curves are followed by their colours, to about one dot.
 * What comes out is the text of a report, which report.js cleans and reads like any other. */
import { FONT } from './font.js';

const bad = text => { throw new Error(text); };
const NOT_WHOLE = 'This is not a whole picture of SPEEDSYS\'s screen. It takes the .PCX file, or an exact copy of 640 x 480 dots';

export const isPcx = b => b.length > 128 && b[0] === 10 && b[1] <= 5 && b[2] === 1;

/* The dots as numbers of the 16 colours */
export function unpack(b) {
  const n = i => b[i] | b[i + 1] << 8, w = n(8) - n(4) + 1, h = n(10) - n(6) + 1, planes = b[65], bytes = n(66);
  if (w !== 640 || h !== 480 || b[3] !== 1 || planes !== 4 || bytes < 80 || bytes > 100) bad(NOT_WHOLE);
  const px = new Uint8Array(w * h), row = new Uint8Array(planes * bytes);
  for (let y = 0, i = 128; y < h; y++) {
    for (let to = 0; to < row.length;) {
      if (i >= b.length) bad('This picture is cut off');
      let v = b[i++], times = 1;
      if (v >= 192) { times = v & 63; v = b[i++]; }
      while (times-- && to < row.length) row[to++] = v;
    }
    for (let p = 0; p < planes; p++) for (let x = 0; x < w; x++) if (row[p * bytes + (x >> 3)] & 128 >> (x & 7)) px[y * w + x] |= 1 << p;
  }
  return { w, h, px };
}
/* The same from a picture the browser opened: RGBA values, each to the nearest of VGA's colours */
export function fromColors(rgba, w, h) {
  if (w !== 640 || h !== 480) bad(NOT_WHOLE);
  const VGA = [0, 0xAA, 0xAA00, 0xAAAA, 0xAA0000, 0xAA00AA, 0xAA5500, 0xAAAAAA, 0x555555, 0x5555FF, 0x55FF55, 0x55FFFF, 0xFF5555, 0xFF55FF, 0xFFFF55, 0xFFFFFF];
  const known = new Map(), px = new Uint8Array(w * h);
  for (let i = 0; i < px.length; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2], c = r << 16 | g << 8 | b;
    let n = known.get(c);
    if (n === undefined) { let best = 1e9; VGA.forEach((v, k) => { const d = (r - (v >> 16)) ** 2 + (g - (v >> 8 & 255)) ** 2 + (b - (v & 255)) ** 2; if (d < best) { best = d; n = k; } }); known.set(c, n); }
    px[i] = n;
  }
  return { w, h, px };
}

/* A letter as two numbers of 24 dots */
const LETTERS = new Map();
const learn = (c, hex) => {
  const rows = Array.from({ length: 8 }, (_, y) => parseInt(hex.slice(y * 2, y * 2 + 2), 16) >> 2);
  const key = (rows[0] << 18 | rows[1] << 12 | rows[2] << 6 | rows[3]) * 0x1000000 + (rows[4] << 18 | rows[5] << 12 | rows[6] << 6 | rows[7]);
  if (key && !LETTERS.has(key)) LETTERS.set(key, c);
};
for (const [c, hex] of Object.entries(FONT)) if (c >= ' ' && c <= '~' || c === 'β') learn(c, hex);
learn('(tm)', 'f45c545400000000'); learn('(r)', '5894985400000000');
learn('II', 'fc4848484848fc00'); learn('I', 'e04040404040e000');
 learn('u', '0000484848487440'); learn('β', '3844784444447840');   /* micrometers */

/* All text: { y, x, color, text }. A line's parts can be half a letter apart. Where dots of the same colour
 * are no letter there is a ?, so that a number with a covered digit is never taken for a shorter one. */
export function texts({ w, h, px }) {
  const out = [], bits = new Uint8Array(w + 6);
  const rows = Array.from({ length: 16 }, () => new Uint8Array(h));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows[px[y * w + x]][y] = 1;
  for (let y = 0; y + 8 <= h; y++) for (let c = 1; c < 16; c++) {
    let some = 0; for (let j = 0; j < 8; j++) some += rows[c][y + j];
    if (some < 3) continue;
    for (let x = 0; x < w; x++) { let v = 0; for (let j = 0; j < 8; j++) if (px[(y + j) * w + x] === c) v |= 128 >> j; bits[x] = v; }
    const at = x => { let a = 0, b = 0; for (let j = 0; j < 8; j++) { let r = 0; for (let i = 0; i < 6; i++) if (bits[x + i] & 128 >> j) r |= 32 >> i; if (j < 4) a = a << 6 | r; else b = b << 6 | r; } return LETTERS.get(a * 0x1000000 + b); };
    let run = null, ink = -99;   /* ink: the last dot that belongs to no letter */
    for (let x = 0; x < w;) {
      const l = bits[x] || bits[x + 1] || bits[x + 2] || bits[x + 3] ? at(x) : null;
      if (!l) { if (bits[x]) { ink = x; if (run && x - run.end < 6 && !run.text.endsWith('?')) run.text += '?'; } x++; continue; }
      const wide = l === '(r)' ? 9 : 6;
      const gap = run ? x - run.end : 99;
      /* The frame at the right of the left boxes ends a text */
      if (gap > 20 || y < 284 && x > 308 && run.x < 304) { run = { y, x, color: c, text: (x - ink < 7 ? '?' : '') + l, end: x + wide }; out.push(run); } else { run.text += (gap >= 2 ? ' ' : '') + (ink >= run.end && x - ink < 7 && !run.text.endsWith('?') ? '?' : '') + l; run.end = x + wide; }
      x += wide;
    }
  }
  return out.filter(r => /[A-Za-z0-9:]/.test(r.text));
}

/* The lines of an area, parts joined from left to right: { y, x, text } */
function lines(all, x0, x1, y0, y1, color) {
  const by = new Map();
  for (const r of all) if (r.x >= x0 && r.x < x1 && r.y >= y0 && r.y < y1 && (!color || r.color === color)) by.set(r.y, [...(by.get(r.y) || []), r]);
  return [...by].sort((a, b) => a[0] - b[0]).map(([y, l]) => { l.sort((a, b) => a.x - b.x); return { y, x: l[0].x, text: l.map(r => r.text).join(' ').replace(/ +/g, ' ').trim() }; });
}

const DISK = ['Average/Max seek time', 'Random seek time', 'Track-to-track seek', 'Random access time', 'Linear verify speed', 'Linear read speed', 'Linear write speed', 'Buffered read speed'];
const NUMBER = /^\d+(\.\d+)?$/, SPEED = /^(?!0 )\d+(\.\d+)? [KM]B\/s$/, TIME = /^(?!0\.00 ms)\d+(\.\d+)? ms$/, TWO = /^(\d+(?:\.\d+)?)(?: ms)? ?\/ ?(\d+(?:\.\d+)?) ms$/;

/* The curves, as lines "name : values". Each value is where the curve is in that column, by the scale at the right. */
function curves({ w, px: dots }, all, found) {
  const px = dots.slice(), out = [];
  for (const r of all) for (let y = r.y; y < r.y + 8; y++) for (let x = r.x; x < r.end; x++) if (px[y * w + x] === r.color) px[y * w + x] = 0;
  /* What 32 lines are worth. The scale's numbers are 32 lines apart; those of the seek times are between them. */
  const scale = (x0, zero) => {
    const all32 = all.filter(r => r.color === 15 && r.x > x0 && r.x < x0 + 60 && r.y < zero && r.y > zero - 240 && (zero - r.y) % 32 === 0 && NUMBER.test(r.text)).map(r => r.text / ((zero - r.y) / 32));
    const mid = all32.sort((a, b) => a - b)[all32.length >> 1];
    return all32.filter(v => Math.abs(v - mid) < mid * .02).length > 1 ? mid : 0;
  };
  const follow = (color, xs, y0, y1, zero, unit, digits) => {
    let last = null, seen = 0;
    const at = xs.map(x => {
      for (const d of [0, 1, -1, 2, -2]) {
        const runs = [];
        for (let y = y0; y <= y1; y++) if (px[y * w + Math.round(x) + d] === color) { if (runs.length && runs.at(-1)[1] === y - 1) runs.at(-1)[1] = y; else runs.push([y, y]); }
        if (!runs.length) continue;
        const best = runs.map(([a, b]) => (a + b) / 2).sort((a, b) => last === null ? 0 : Math.abs(a - last) - Math.abs(b - last))[0];
        seen++; return last = best;
      }
      return null;
    });
    if (seen < xs.length * .6) return null;   /* others are drawn over it, or there is none */
    const value = y => Math.max(0, (zero - y) / 32 * unit).toFixed(digits).replace(/\.0$/, '');
    return at.map((y, i) => {
      if (y !== null) return value(y);
      let a = i, b = i; while (a >= 0 && at[a] === null) a--; while (b < at.length && at[b] === null) b++;
      return value(a < 0 ? at[b] : b >= at.length ? at[a] : at[a] + (at[b] - at[a]) * (i - a) / (b - a));
    }).join(' ');
  };
  const add = (name, values) => { if (values) out.push(`${name} : ${values}`); };

  /* A curve must have the average that is printed for it, or something else was followed */
  const agrees = (values, label, unit) => {
    const line = found.find(l => l.startsWith(label)), said = line && parseFloat(line.slice(label.length)) * (/MB\/s/.test(line) ? 1000 : 1);
    if (!values || !said) return null;
    const list = values.split(' '), mean = list.reduce((a, b) => a + +b, 0) / list.length;
    return Math.abs(mean - said) <= Math.max(said * .07, unit / 16) ? values : null;
  };
  const drive = scale(560, 272), across = Array.from({ length: 60 }, (_, i) => 314 + i * 5);
  if (drive) for (const [name, color] of [['Drive read', 14], ['Drive verify', 6], ['Drive write', 7]]) if (all.some(r => r.color === color && r.x < 330 && r.text.startsWith(`Linear ${name.slice(6)}`))) add(name, agrees(follow(color, across, 24, 271, 272, drive, 0), `Linear ${name.slice(6)} speed : `, drive));

  const memory = scale(575, 464), first = all.filter(r => r.color === 15 && r.y === 464 && r.x > 372 && r.x < 400).map(r => parseInt(r.text, 10))[0];
  if (memory && first >= 1 && first <= 64) {
    const kinds = all.filter(r => r.x > 530 && r.x < 550 && r.y > 290 && /^(MMX )?(Reading|Writing|Moving)$/.test(r.text)).map(r => {
      for (let y = r.y; y < r.y + 8; y++) { const c = px[y * w + 528]; if (c && c !== 3 && c !== 11) { for (let x = 518; x < 538; x++) if (px[y * w + x] === c) px[y * w + x] = 0; return [r.text, c]; } }
      return [r.text, 0];
    });
    /* From 4 KB to 4 MB or so, or to 64 MB: at each quarter of a doubling */
    const to64 = all.some(r => r.color === 15 && r.y === 464 && r.x > 372 && /(^| )64M$/.test(r.text)), quarters = to64 ? 56 : 40;
    const steps = Array.from({ length: quarters + 1 }, (_, i) => 373 + i * 249 / quarters), before = out.length;
    for (const [text, color] of kinds) if (color) add(`Memory ${{ R: 'read', W: 'write', M: 'move' }[text.replace('MMX ', '')[0]]}${text.startsWith('MMX') ? ' MMX' : ''}`, follow(color, steps, 290, 472, 473, memory, memory < 100 ? 1 : 0));
    if (out.length > before) add('Memory first block', `${first} KB`);
  }
  return out.length ? ['Graphs from the picture', ...out] : [];
}

/* 4.80's screen has the bus clocks in one line, and the speeds of writing to video memory. The report has a line for each,
 * and other names for some */
export function split(label, value) {
  const buses = /^((?:ISA|PCI)(?:\/(?:PCI|AGP))+)(?: bus)?$/.exec(label);
  if (buses) {
    const names = buses[1].split('/'), clocks = value.replace(/ MHz$/, '').split(/ ?\/ ?/);
    return names.length === clocks.length && clocks.every(c => /^~?\d+\.\d+$/.test(c)) ? names.map((n, i) => [`${n} bus clock`, `${clocks[i]} MHz`]) : [];
  }
  if (/^VGA mode (13h|X|101h)$/.test(label) && /^\d+((\.\d)? MB| KB)\/s$/.test(value)) return [[label, `${value}, 32 bits`]];
  if (label === 'Storage Ctl1') return value === 'Unknown' ? [] : [['Storage Ctrl', value]];
  /* Newer ones have a label for each kind, "IDE HBA1", on the screen and in the report */
  /* With and without spaces, both give the same text, as before */
  const rom = /^(VGA BIOS|SYS BIOS|Opt ROM\d)$/.test(label) && /^([0-9A-F]{4}), ?([\d.]+KB)(?:, ?(\d+ns))?(?: (.+))?$/.exec(value);
  if (rom) return [[label.startsWith('Opt') ? 'Option ROM' : label, rom.slice(1).filter(Boolean).join(',').replace(/,([^,]*)$/, rom[4] ? ', $1' : ',$1')]];
  if (label === 'VGA write') return [...value.matchAll(/\b(13h|X|101h) (\d+(?:\.\d)?)(?=,| MB\/s$)/g)].map(m => [`VGA mode ${m[1]}`, `${m[2]} MB/s, 32 bits`]);
  return [[label, value]];
}

/* The ATA lines in the drive's window, as the report's: four of them, or two in the first builds of 4.80.
 * The window's frame is as near as a letter's dot and of the same colour, so there can be a ? before them.
 * They get the older names of the report, so that the same picture always gives the same text. parse() has the newer ones */
export function ataLines(texts) {
  const get = label => { for (const t of texts) { const m = /^\??((?:ATA|Raw) [^:]*?) ?: ?(.*)$/.exec(t); if (m && m[1] === label) return m[2]; } return ''; };
  const out = [], put = (k, v, ok) => { if (ok.test(v)) out.push([k, v]); };
  const data = (bits, v) => put(`ATA ${bits}-bit data`, v === 'NA' ? bits === 16 ? 'not readable' : 'not supported' : v, /^\d+(\.\d+)? [KM]B\/s$|^not /);
  const [ns, us] = (get('ATA register/command') || get('ATA register')).split(/ ?\/ ?/), two = get('ATA 16-bit/32-bit').replace(/^(\d+) ?\/ ?(\d+ KB\/s)$/, '$1 KB/s / $2').split(/ \/ /);
  put('ATA registers', get('ATA registers') || get('ATA register access') || ns, /^\d+ ns$/);
  data(16, get('Raw 16-bit PIO') || get('ATA 16-bit raw') || get('ATA 16-bit data') || (get('ATA data') === 'not readable' ? 'NA' : two[0])); data(32, get('Raw 32-bit PIO') || get('ATA 32-bit raw') || get('ATA 32-bit data') || two[1] || '');
  put('ATA command', get('ATA commands') || get('ATA command time') || us || '', /^\d+\.\d+ us$/);
  return out;
}

/* The text of a report with what the picture shows */
export function fromPicture(image) {
  const all = texts(image), title = all.find(r => r.y < 8 && /Ver \d/.test(r.text)), version = title && /Ver (\d\.\d\d)(?:β(\d+))?/.exec(title.text);
  if (!version) bad(NOT_WHOLE);
  const out = [`System Speed Test  Ver ${version[1]}${version[2] ? ` beta ${version[2]}` : ''}`, 'Picture : screen'], more = [];
  const put = (k, v) => { if (v) out.push(`${k} : ${v}`); }, note = (k, v) => { if (v) more.push(`${k} : ${v}`); };

  /* The boxes on the left. They end at the message window, which newer versions have at the height of the memory graph */
  const five = all.some(r => r.color === 15 && r.text === 'Processor benchmark' && r.y > 340) || all.some(r => r.x < 100 && r.y > 284 && r.y < 330 && /^(System Speed Test|Tests? complete|Press |Use keys)/.test(r.text));
  const left = lines(all, 9, 304, 12, five ? 286 : 244), find = (re, from = left) => { for (const l of from) { const m = re.exec(l.text); if (m) return m; } return null; };
  const value = (re, ok) => { const m = find(re), v = m ? m[1].trim() : ''; return ok && !ok.test(v) ? '' : v; };
  put('Processor', value(/^Processor ?: ?(.*)/).replace(/\(tm\) (?=XP|III)/, '(tm)').replace(/ ?\?/g, '') || 'Unknown');
  const tsc = find(/^Speed via TSC ?: ?(\d+\.\d+ MHz)(?: MMX\W*(?:tm\W+)?(Yes|No))?(?: (IA SSE|3DNow!)\W*(?:tm\W+)?(Yes|No))?/);
  if (tsc) put('Frequency via TSC', tsc[1] + (tsc[2] ? `, MMX:${tsc[2]}${tsc[3] ? ` ${tsc[3]}:${tsc[4]}` : ''}` : ''));
  const clock = find(/^Extern\. clock ?: ?(\d+\.\d+ MHz) x\D{0,3}(\d+\.\d+)$/); if (clock) put('External clock', `${clock[1]} x ${clock[2]}`); put('CPUID (TFMS)', value(/^CPUID \(TFMS\) ?: ?(.*)/));
  const caches = value(/^CPU cache\(s\) ?: ?(.*)/).split(/, ?/).map(s => /^L(\d)-(\d+ [KM]B)( W[TB])?$/.exec(s)).filter(Boolean);
  for (const [, n, size, way] of caches) { put(`L${n} Cache size`, size); if (n === '1' && way) note('CPU L1 cache', size + way); }
  put('CPU speed index', index('Processor benchmark'));
  const memory = left.map(l => /^Memory (?!Bandwidth|speed)(.*?) ?: ?(\d+ [KM]B)\b/.exec(l.text)).find(Boolean); put('Total memory size', memory && memory[2]);
  put('Memory Bandwidth', value(/^Mem(?:ory)? (?:bandwidth|speed) ?: ?(.*)/i, SPEED));
  const video = value(/^(?:AGP|PCI)(?!\/| bus)[^:]*: ?(.*)/) || value(/^Video ?: ?(.*)/) || value(/^VESA OEM ?: ?(.*)/); put('PCI Video', video.replace(/ ?\S*\?$/, ''));   /* cut off at the frame */

  /* The drives, and which one was tested */
  const box = c => lines(all, 313, 622, 12, 272, c), head = box(15).map(l => /^HDD ?(\d) ?(?:<(.*?)>?)?( FAST| FULL|$)/.exec(l.text)).find(Boolean);
  const drives = left.map(l => /^Hard drive (\d) ?: ?(.*)$/.exec(l.text)).filter(Boolean), models = left.map(l => /(?:Model \([PS][MS]\)|^[PSTQ]:[MS] ATAdevice) ?: ?(.*)$/.exec(l.text)).filter(Boolean).map(m => m[1]);
  const tested = head ? drives.find(d => d[1] === head[1]) || [0, head[1], ''] : null;
  if (tested) {
    const own = /^(\d+(?:\.\d+)? [KMGT]B) (?!\d+C )(.+)$/.exec(tested[2]), size = /\d+(\.\d+)? [KMG]B/.exec(tested[2]);
    const listed = models.find(m => head[2] && m.startsWith(head[2]));   /* the frame can cut it off there */
    const model = listed || head[2] || own && own[2] || (models.length === drives.length && models[drives.indexOf(tested)]) || '';
    put(`Hard drive ${tested[1]}`, own ? own[1] : size ? tested[2] : 'found'); put('Model (PM)', model.replace(/ ?\S*\?$/, ''));
    if (all.some(r => /FULL TEST/.test(r.text) && r.x > 500)) out.push('Tested in FULL mode'); else out.push('Tested in FAST mode');
    const colors = new Set(all.filter(r => r.x > 312 && r.x < 330 && r.y < 272).map(r => r.color));
    for (const c of colors) for (const l of box(c)) for (const k of DISK) {
      const m = l.text.startsWith(k) && /^ ?: ?(.*)$/.exec(l.text.slice(k.length));
      const two = m && /^Average/.test(k) && TWO.exec(m[1]);
      if (two) put(k, `${two[1]} ms / ${two[2]} ms`); else if (m && (/time|seek$/.test(k) ? TIME : SPEED).test(m[1])) put(k, m[1]); else if (m && /^(not meaningful|Invalid)/.test(m[1])) put(k, m[1]);
    }
    const speed = index('Hard drive speed'); if (+speed) put('Hard Drive speed index', speed);
    const can = box(15).map(l => /^(?:.*(?:Supports|[KM]B),? )?(PIO \d.*)$/.exec(l.text)).find(Boolean), ata = box(11);
    const mode = can && /^PIO (\d)(?:,? U?DMA (\d))?(?: ?\((\d)\))?/.exec(can[1]);
    for (const l of ataLines(ata.map(l => l.text))) note(...l);
    if (mode && model) more.unshift('ATA/ATAPI Device Information', `Master <ATA> ${model}`, `Maximum Transfer Mode : PIO ${mode[1]}${mode[2] ? `, ${/UDMA/.test(can[1]) ? 'UDMA' : 'DMA'} ${mode[2]}` : ''}`, 'Additional Tests');
    else more.unshift('Additional Tests');
  } else more.unshift('Additional Tests');

  put('Mainboard chipset', value(/^Chipset ?: ?(.*)/)); put('Mainboard model', value(/^Mainboard ?: ?(.*)/));
  if (five && find(/^Memory manage/)) put('CPU is in V86 mode', 'Yes');
  put('BIOS vendor', value(/^BIOS ?: ?(.*)/)); put('OS version', value(/^OS version ?: ?(.*)/));
  for (const l of [...left, ...(five ? [] : lines(all, 9, 366, 356, 395, 15))]) { const m = /^([A-Z][^:]*?) ?: ?(.+)$/.exec(l.text); if (m && !/\?/.test(m[2].replace(/\?$/, l.y > 130 ? '' : '?'))) split(m[1], five ? m[2].replace(/ ?\?$/, '') : m[2]).forEach(l => note(...l)); }

  /* The memory: averages of reading, writing and moving, one line for each cache */
  const right = lines(all, 373, 622, 281, 472, 15), speeds = right.map(l => /^(.*cache.*?|Memory throughput) ?-? ?(\d+\.\d+) MB\/s/i.exec(l.text)).filter(Boolean), ram = speeds.find(m => /^Memory/.test(m[1]));
  /* With MMX the averages are those of the MMX test, and are not to be compared with the others */
  const mmx = right.some(l => /MMX Reading/.test(l.text)) || !!find(/MMX(?:\(tm\))? ?: ?Yes/);
  if (ram) { more.unshift(mmx ? 'MMX Cache/Memory Benchmark' : 'Cache/Memory Benchmark', ...speeds.filter(m => m !== ram).map((m, i) => `Cache Level ${i + 1} : ${m[2]} MB/s`), `Memory : ${ram[2]} MB/s`); }
  more.push(...curves(image, all, out));
  if (!ram && !out.some(l => /index : |read speed : /.test(l))) bad('This picture was saved before the tests were done, so it has no results');
  return [...out, ...more, 'End of report.'].join('\n');

  /* The number in one of the bars */
  function index(name) {
    const at = all.find(r => r.color === 15 && r.text === name && r.y > 280), n = at && all.find(r => r.color === 15 && r.y === at.y && r.x < 100);
    return n && NUMBER.test(n.text) ? n.text : '';
  }
}
