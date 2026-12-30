/* A result as SPEEDSYS's graphics screen: 640 x 480, everything at its place there, with
 * letters of 6 x 8 dots, but drawn sharp in every size. Every text is set as text. */
import { svg } from './chart.js';
import { DRIVES, PROCESSORS, WIDE, labels, place, scale } from './marks.js';
import { average, clock, kbs, levels, mb, modes, notes, steps, videoWrites } from './text.js';

const has = v => v !== null && v !== undefined;
const step = max => { const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 2.5, 5, 10].find(s => s * p >= max * .999) * p; };
const short = v => String(+v.toFixed(v < 10 ? 2 : 0));

/* address: of the saved result, for a picture. make: what draws an element, see ../src/picture.js */
export function screen(r, address = '', make = svg) {
  const root = make('svg', { class: 'dosscreen', viewBox: '0 0 640 480', role: 'img', 'aria-label': 'The results as on the screen of SPEEDSYS. The other display has them as text.' });
  const add = (tag, a) => root.append(make(tag, a));
  const frame = (x, y, x2, y2) => add('rect', { x: x + .5, y: y + .5, width: x2 - x, height: y2 - y, class: 'f' });
  /* A letter every 6 dots, as wide as the font may be; y is the top of its 8 lines */
  const text = (x, y, t, color = 'white', end = false) => {
    t = String(t);
    if (t) root.append(make('text', { x: end ? x - t.length * 6 : x, y: y + 7, class: `c-${color}${end && x > 610 ? ' over' : ''}`, textLength: t.length * 6 }, t));
  };
  const cut = (t, n) => t.length > n ? `${t.slice(0, n - 1)}…` : t;
  const c = r.cpu, d = r.disk, x = notes(r), way = { 'write-through': ' WT', 'write-back': ' WB' };

  frame(0, 3, 639, 479);
  root.append(make('rect', { x: 616 - r.version.length * 6 - 28, y: 0, width: r.version.length * 6 + 32, height: 8, class: 'black' })); text(616, 0, `Ver ${r.version}`, 'white', true);
  if (address) { add('rect', { x: 14, y: 0, width: address.length * 6 + 8, height: 8, class: 'black' }); text(18, 0, address, 'green'); }

  /* The system */
  frame(8, 11, 304, 140); add('path', { d: 'M8 51.5H304', class: 'f' });
  const row = (y, k, v, at = 14) => { if (v) { text(18, y, k); text(18 + 6 * (at - 1), y, `: ${cut(v, 46 - at)}`); } };
  row(16, 'Processor', `${cut(c.name || 'Unknown', 24)}${c.mhz ? `  ${c.mhz} MHz` : ''}`);
  row(24, 'CPUID (TFMS)', c.cpuid);
  row(32, 'CPU cache(s)', r.cacheKB.map((kb, i) => has(kb) && `L${i + 1}-${kb} KB${i ? '' : way[c.l1Mode] || ''}`).filter(Boolean).join(', '));
  row(40, 'Multiplier', has(c.multiplier) && `x ${c.multiplier.toFixed(1)}`);
  row(56, 'Memory size', has(r.memoryMB) && `${r.memoryMB} MB`); row(64, 'Memory speed', has(r.memoryBandwidth) && `${r.memoryBandwidth.toFixed(2)} MB/s`);
  const wrote = videoWrites(r); row(72, 'VGA write', wrote.length && `${wrote.map(([mode, v]) => `${mode} ${(v / 1024).toFixed(v < 102400 ? 1 : 0)}`).join(', ')} MB/s`);
  row(80, 'Mainboard', r.board || 'Unknown');
  row(88, 'BIOS', r.bios && `${r.biosDate ? `${r.biosDate} ` : ''}${r.bios}`);
  row(104, 'Hard drive', d && (d.sizeMB ? mb(d.sizeMB) : 'found')); if (d) { text(18, 112, '└─Model'); text(96, 112, `: ${cut(d.model || 'Unknown', 33)}`); }
  row(120, 'Chipset', r.chipset || 'Unknown'); row(128, 'OS version', r.os);
  /* The notes below: eleven lines */
  const emulator = ([k]) => k === 'Emulator';
  /* All bus clocks in one line, and the video memory has its own above */
  const buses = [['ISA', r.isa], ['PCI', r.pciBus], ['AGP', r.agpBus]].filter(([, b]) => clock(b)), isBus = ([k]) => / bus clock$/.test(k);
  if (buses.length > 1) x.system.splice(x.system.findIndex(isBus), 0, [buses.map(b => b[0]).join('/'), `${buses.map(([, b]) => clock(b).slice(0, -4)).join(' / ')} MHz`]);
  [...x.system.filter(emulator), ...x.system.filter(l => !emulator(l) && !/multiplier|L1 cache|Random access|^VGA mode/.test(l[0]) && !(buses.length > 1 && isBus(l))), ...x.drive.filter(l => !/^ATA /.test(l[0]))].slice(0, 12)
    .forEach(([k, v], i) => { text(18, 144 + i * 8, k); text(126, 144 + i * 8, `: ${cut(v, 27)}`); });
  frame(8, 244, 304, 275); text(18, 249, `System Speed Test  Ver ${r.version}`);
  text(18, 263, r.windows ? 'Tested under Windows' : r.v86 ? 'Tested in V86 mode' : r.picture ? 'From a picture, not verified' : r.unverified ? 'From a text report, not verified' : 'From a result code', r.windows || r.v86 || r.unverified ? 'yellow' : 'white');

  /* The bars. Labels are in columns of 6 dots */
  const bar = (top, name, v, sets) => {
    if (!v) return;
    const s = scale(sets, v), dot = col => 8 + col * 358 / WIDE.columns, y = [top + 4, top + 12, top + 41, top + 49];
    frame(8, top, 366, top + 64); frame(12, top + 26, 362, top + 38);
    add('rect', { x: 13, y: top + 28, width: Math.min(v / s.end, 1) * 349, height: 9, class: 'fill' });
    text(24, top + 28, v.toFixed(2)); text(356, top + 28, name, 'white', true);
    for (const m of labels(s, WIDE)) {
      const up = m.row < 2, at = Math.round(dot(place(m.value, s.end, WIDE.columns))) + .5, beside = m.x > m.at, edge = up ? top + 26 : top + 38, x0 = Math.max(12, dot(m.x));
      add('path', { d: beside ? `M${at} ${edge}V${y[m.row] + 4.5}H${Math.max(at, x0 - 1)}` : `M${at} ${edge}V${up ? y[m.row] + 8 : y[m.row]}`, class: 'f' });
      text(x0, y[m.row], m.name);
    }
  };
  bar(291, 'Processor benchmark', c.benchmark, PROCESSORS); bar(395, 'Hard drive speed', d && d.index, DRIVES);

  /* Dotted lines, the scale on the right and curves. Texts go over them, as there */
  const plot = (x0, y0, x1, y1, unit, lines, down, across, curves, clear) => {
    const y = v => y1 - v / unit * lines;
    for (let i = 1; y1 - i * lines > y0; i++) add('path', { d: `M${x0} ${Math.round(y1 - i * lines) + .5}H${x1}`, class: 'dots' });
    for (const px of down) add('path', { d: `M${Math.round(px) + .5} ${y0}V${y1}`, class: 'dots' });
    for (const [color, points] of curves) add('polyline', { points: points.map((v, i) => `${across(i, points.length).toFixed(1)},${Math.max(y0, y(v)).toFixed(1)}`).join(' '), class: `curve c-${color}` });
    for (let i = 1; y1 - i * lines - 8 >= clear; i++) text(x1 - 3, Math.round(y1 - i * lines) - 8, short(i * unit), 'white', true);
  };

  /* The drive */
  frame(312, 11, 622, 271);
  if (d) {
    const can = modes(d), graphs = [['brown', d.verifyMeaningless ? null : d.verify], ['lgray', d.write], ['yellow', d.read]].filter(([, k]) => k && k.graph && k.graph.length > 1).map(([color, k]) => [color, k.graph]);
    const max = Math.max(1, ...graphs.flatMap(g => g[1]));
    if (graphs.length) plot(313, 12, 622, 259, step(max / 4.6), 32, [1, 2, 3, 4, 5, 6, 7].map(i => 313 + i * 38.6), (i, n) => 313 + i * 309 / (n - 1), graphs, 24);
    text(318, 16, `HDD <${cut(d.model || 'Unknown', 26)}>`); text(618, 16, d.test === 'full' ? 'FULL TEST' : 'FAST TEST', 'yellow', true);
    text(318, 24, cut([can.modes.replace(/ \(.*?\)/, ''), d.firmware && `Firmware: ${d.firmware}`].filter(Boolean).join('  '), 50));
    const ms = v => `${v.toFixed(2)} ms`, both = has(d.averageSeekMs) || has(d.maxSeekMs);
    const list = [['red', 'Average/Max seek time', both && `${d.averageSeekMs ?? '-'} / ${has(d.maxSeekMs) ? ms(d.maxSeekMs) : '-'}`], ['magenta', 'Random seek time', has(d.randomSeekMs) && ms(d.randomSeekMs)],
      ['dgreen', 'Track-to-track seek', has(d.trackToTrackMs) && ms(d.trackToTrackMs)], ['blue', 'Random access time', has(d.randomAccessMs) && ms(d.randomAccessMs)],
      ['magenta', 'Buffered read speed', has(d.bufferedRead) && kbs(d.bufferedRead)], ['brown', 'Linear verify speed', d.verifyMeaningless ? 'not meaningful' : has(d.verify.average) && kbs(d.verify.average)],
      ['yellow', 'Linear read speed', has(d.read.average) && kbs(d.read.average)], ['lgray', 'Linear write speed', has(d.write.average) && kbs(d.write.average)]].filter(l => l[2]);
    /* Below them how fast the interface is. The PIO modes are only in the report. A code without a data speed says that it did not work */
    const ata = k => (x.drive.find(l => l[0] === k) || [])[1], speed = v => v ? (/[\d.]+ [KM]B\/s/.exec(v) || ['NA'])[0] : r.more ? null : 'NA', regs = ata('ATA registers');
    if (regs) [['ATA register access', regs.split(',')[0]], ['ATA command time', (/^[\d.]+ us/.exec(ata('ATA command') || '') || [])[0]], ['ATA 16-bit data', speed(ata('ATA 16-bit data'))], ['ATA 32-bit data', speed(ata('ATA 32-bit data'))]]
      .filter(l => l[1]).forEach(([k, v], i) => { const y = 35 + (list.length + i) * 8; text(318, y, k, 'cyan'); text(456, y, `: ${v}`, 'cyan'); });
    list.forEach(([color, k, v], i) => { text(318, 32 + i * 8, k, color); text(456, 32 + i * 8, ':', color); text(564, 32 + i * 8, v, color, true); });
    if (graphs.length) { text(318, 261, 'Start of the drive'); text(618, 261, 'End   (KB/s)', 'white', true); } else text(318, 261, r.picture ? 'The graph could not be read' : 'A text report has no drive graph');
  } else text(318, 16, 'No drive was tested');

  /* The memory: SPEEDSYS's graph has 25 dots for each doubling of the block, from 4 KB */
  frame(372, 280, 622, 472);
  const m = r.memory;
  if (m) {
    const simple = steps(r), wide = simple && 249 / simple.names.length;
    const kinds = [['yellow', 'Reading', 'read'], ['blue', 'Writing', 'write'], ['green', 'Moving', 'move'], ['brown', 'MMX read', 'readMMX'], ['lgray', 'MMX write', 'writeMMX'], ['magenta', 'MMX move', 'moveMMX'], ['yellow', 'Average', 'average'], ['yellow', 'MMX average', 'averageMMX']].filter(([, , k]) => simple ? simple.kinds[k] : m[k] && m[k].points);
    const of = x => m.averageMMX ? x(m.averageMMX) : average(m, x);
    const curves = m.blockKB ? kinds.map(([color, , k]) => [color, m[k].points]) : simple ? kinds.map(([color, , k]) => [color, simple.kinds[k].flatMap(v => [v, v])]) : [], start = m.blockKB ? m.blockKB[0] : 4;
    const speeds = [...levels(r).map((l, i) => [`Cache level ${l}${m.cacheBlocksKB && r.cacheKB[l - 1] ? ` (${r.cacheKB[l - 1]} KB)` : ''}`, of(s => s.cache[i])]), [m.averageMMX ? 'MMX throughput' : 'Memory throughput', of(s => s.memory)]].filter(l => has(l[1]));
    if (curves.length) plot(373, 281, 622, 463, step(Math.max(1, ...curves.flatMap(g => g[1])) / 3.1), 32, simple ? simple.names.slice(1).map((_, i) => 373 + (i + 1) * wide) : [50, 100, 150, 200].map(i => 373 + i), i => simple ? 373 + (i + 1 >> 1) * wide : 373 + 24.9 * Math.log2(m.blockKB[i] / start), curves, 292 + speeds.length * 8);
    text(379, 284, simple ? 'Speed of each cache level' : 'Results testing memory-timing'); text(618, 284, '(MB/s)', 'white', true);
    speeds.forEach(([k, v], i) => { text(379, 292 + i * 8, k); text(520, 292 + i * 8, `- ${v.toFixed(2)} MB/s`); });
    if (curves.length) {
      const y = 300 + speeds.length * 8, half = Math.ceil(kinds.length / 2);
      kinds.forEach(([color, name], i) => { const col = kinds.length > 3 && i >= half ? 0 : 1, line = y + (kinds.length > 3 ? i % half : i) * 8; add('path', { d: `M${438 + col * 84} ${line + 3.5}h12`, class: `curve c-${color}` }); text(454 + col * 84, line, name); });
      if (simple) simple.names.forEach((t, i) => text(Math.round(373 + (i + .5) * wide - t.length * 3), 464, t));
      else [[`${short(start)} KB`, 379], [short(start * 4), 423], [short(start * 16), 473], [short(start * 64), 523], [short(start * 256), 573]].forEach(([t, px], i) => text(i ? px - t.length * 3 : px, 464, t)); if (!simple) text(620, 464, short(start * 1024), 'white', true);
    }
  } else text(379, 284, 'The memory was not tested');
  return root;
}
