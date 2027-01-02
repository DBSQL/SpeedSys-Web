/* A result as SPEEDSYS's graphics screen: 640 x 480, everything at its place there, with
 * letters of 6 x 8 dots, but drawn sharp in every size. Every text is set as text. */
import { svg } from './chart.js';
import { DRIVES, PROCESSORS, WIDE, labels, place, scale } from './marks.js';
import { average, clock, controller, extensions, hbas, kbs, levels, mb, modes, notes, steps, storage, tsc, videoCard, videoMemory, videoWrites } from './text.js';

const has = v => v !== null && v !== undefined;
const step = max => { const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 2.5, 5, 10].find(s => s * p >= max * .999) * p; };
const short = v => String(+v.toFixed(v < 10 ? 2 : 0));

/* address: of the saved result, for a picture. make: what draws an element, see ../src/picture.js */
export function screen(r, address = '', make = svg) {
  const root = make('svg', { class: 'dosscreen', viewBox: '0 0 640 480', role: 'img', 'aria-label': 'The results as on the screen of SPEEDSYS. The other display has them as text.' });
  const add = (tag, a) => root.append(make(tag, a));
  const frame = (x, y, x2, y2) => add('rect', { x: x + .5, y: y + .5, width: x2 - x, height: y2 - y, class: 'f' });
  /* A letter every 6 dots, as wide as the font may be; y is the top of its 8 lines */
  /* The graphs have only a left and a bottom line */
  const corner = (x, y, x2, y2) => add('path', { d: `M${x + .5} ${y}V${y2 + .5}H${x2}`, class: 'f' });
  const text = (x, y, t, color = 'white', end = false) => {
    t = String(t);
    if (t) root.append(make('text', { x: end ? x - t.length * 6 : x, y: y + 7, class: `c-${color}${end && x > 610 ? ' over' : ''}`, textLength: t.length * 6 }, t));
  };
  const cut = (t, n) => t.length > n ? `${t.slice(0, n - 1)}…` : t;
  const c = r.cpu, d = r.disk, x = notes(r), way = { 'write-through': ' WT', 'write-back': ' WB' };

  frame(0, 3, 639, 479);
  root.append(make('rect', { x: 616 - r.version.length * 6 - 28, y: 0, width: r.version.length * 6 + 32, height: 8, class: 'black' })); text(616, 0, `Ver ${r.version}`, 'white', true);
  if (address) { add('rect', { x: 14, y: 0, width: address.length * 6 + 8, height: 8, class: 'black' }); text(18, 0, address, 'green'); }

  /* The boxes on the left: processor, mainboard, video, storage, ROMs. A line is [label, value, colour, more, its colour, where the : is, the label's colour] */
  const val = k => (x.system.find(l => l[0] === k) || [])[1], line = (k, v, color, more = '', tint, at = 13, own) => v ? [[k, String(v), color, more, tint, at, own]] : [];
  /* All bus clocks are in one line */
  const buses = [['ISA', r.isa], ['PCI', r.pciBus], ['AGP', r.agpBus]].filter(([, b]) => clock(b)), bus = buses.length === 1 ? `${buses[0][0]} bus clock` : '';
  /* A ROM is slow, and its time orange, if it takes twice as long as the fastest and 50 ns more */
  const roms = x.system.flatMap(([k, v]) => { const m = /^(?:VGA BIOS|Option ROM|SYS BIOS)$/.test(k) && /^([0-9A-F]{4}, [\d.]+KB)(?:, (\d+)ns)?(?:, ?(.*))?$/.exec(v); return m ? [{ kind: k[0], place: m[1], ns: m[2] && +m[2], name: m[3] || '' }] : []; });
  const best = Math.min(...roms.map(o => o.ns || Infinity)), rom = (o, k) => {
    const slow = o.ns >= best * 2 && o.ns - best >= 50, time = o.ns ? `, ${o.ns}ns` : '', own = o.name && ` ${o.name}`;
    return [[k, o.place + (slow ? ', ' : time + own), 'white', slow ? time.slice(2) : '', 'brown', 8, 'white', slow ? own : '']];
  };
  const bios = (r.bios || '').replace(/,? inc\.?$/i, '').replace(/ modular bios\b/i, '');
  const drives = storage(r), ctl = hbas(r), on = ctl.length === 1 || controller(r) ? 1 : 0, boxes = [[
    ...line('Processor', `${cut(c.name || 'Unknown', 22)}${c.mhz ? `  ${c.mhz} MHz` : ''}`), ...line('CPUID (TFMS)', c.cpuid),
    ...line('CPU cache(s)', r.cacheKB.map((kb, i) => has(kb) && `L${i + 1}-${kb} KB${i ? '' : way[c.l1Mode] || ''}`).filter(Boolean).join(', ')),
    ...line('Speed via TSC', tsc(r) && `${tsc(r)}  ${extensions(r)}`.trim()), ...line('Multiplier', has(c.multiplier) && `x ${c.multiplier.toFixed(1)}`), ...line('CPU bugs', c.bugs.join(', ')),
  ], [
    ...line('Mainboard', r.board), ...line('EISA board ID', r.eisaId), ...line('BIOS', bios && cut(bios, r.biosDate ? 21 : 32), 'white', r.biosDate && ` (${r.biosDate})`, 'green'), ...line('Chipset', r.chipset), ...line('OS version', r.os),
    ...line('Emulator', val('Emulator')), ...line('MB Cache', val('MB Cache')), ...line('Memory size', has(r.memoryMB) && `${r.memoryMB} MB`),
    ...line(bus || buses.map(b => b[0]).join('/'), bus ? val(bus) : buses.length && `${buses.map(([, b]) => clock(b).slice(0, -4)).join(' / ')} MHz`), ...line('Memory manager'.slice(0, 13), r.v86 && 'V86 mode, may slow the tests'),
  ], [
    ...line(r.videoName && !has(r.videoPci) ? 'VESA OEM' : 'Video', videoCard(r)), ...line('VESA memory', videoMemory(r)), ...videoWrites(r).flatMap(([mode, v]) => line(`VGA mode ${mode}`, kbs(v))),
  ], drives ? drives.flatMap(c => [...line(c.label, c.name), ...c.drives.flatMap(x => line(x.label, (x.size ? x.size.padEnd(11) + x.text : x.text).trim() || 'Unknown', 'white', '', '', 13, x.extra ? 'yellow' : 'white'))]) : [
    /* Below its controller, or first if nobody knows which that is */
    ...ctl.slice(0, on).flatMap(c => line(c.label, c.name)), ...line('Hard drive', d && `${(d.sizeMB ? mb(d.sizeMB) : 'found').padEnd(11)}${d.model || ''}`.trim()), ...ctl.slice(on).flatMap(c => line(c.label, c.name)),
  ], [
    ...roms.filter(o => o.kind === 'V').flatMap(o => rom(o, 'VGA BIOS')), ...roms.filter(o => o.kind === 'O').slice(0, 6).flatMap((o, i) => rom(o, `Opt ROM${i + 1}`)), ...roms.filter(o => o.kind === 'S').flatMap(o => rom(o, 'SYS BIOS')),
  ]].filter(b => b.length);
  /* 8 lines between the boxes, or none if they would not fit. What is below 286 is only in the report */
  const gap = boxes.reduce((h, b) => h + b.length * 8 + 16, 2) <= 286 ? 8 : 0;
  let top = 10;
  for (const b of boxes) {
    const fit = b.slice(0, Math.max(0, Math.floor((286 - top - 8) / 8)));
    if (!fit.length) break;
    fit.forEach(([k, v, color, more, tint, at, own, rest = ''], i) => {
      const y = top + 6 + i * 8, start = 18 + at * 6, room = 47 - at - 2 - more.length, t = cut(v, room);
      text(18, y, k, own); text(start, y, own === 'yellow' ? ':' : `: ${t}`, own === 'yellow' ? own : color); if (own === 'yellow') text(start + 12, y, t); text(start + 12 + t.length * 6, y, more, tint); text(start + 12 + (t.length + more.length) * 6, y, cut(rest, room - t.length));
    });
    frame(8, top, 304, top + 8 + fit.length * 8); top += 8 + fit.length * 8 + gap;
    if (fit.length < b.length) break;
  }
  frame(8, 292, 366, 323); text(18, 296, `System Speed Test  Ver ${r.version}`);
  text(18, 312, r.windows ? 'Tested under Windows' : r.v86 ? 'Tested in V86 mode' : r.picture ? 'From a picture, not verified' : r.unverified ? 'From a text report, not verified' : 'From a result code', r.windows || r.v86 || r.unverified ? 'yellow' : 'white');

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
  bar(331, 'Processor benchmark', c.benchmark, PROCESSORS); bar(403, 'Hard drive speed', d && d.index, DRIVES);

  /* Dotted lines, the scale on the right and curves. Texts go over them, as there */
  const plot = (x0, y0, x1, y1, unit, lines, down, across, curves, clear) => {
    const y = v => y1 - v / unit * lines;
    for (let i = 1; y1 - i * lines > y0; i++) add('path', { d: `M${x0} ${Math.round(y1 - i * lines) + .5}H${x1}`, class: 'dots' });
    for (const px of down) add('path', { d: `M${Math.round(px) + .5} ${y0}V${y1}`, class: 'dots' });
    for (const [color, points] of curves) add('polyline', { points: points.map((v, i) => `${across(i, points.length).toFixed(1)},${Math.max(y0, y(v)).toFixed(1)}`).join(' '), class: `curve c-${color}` });
    for (let i = 1; y1 - i * lines - 8 >= clear; i++) text(x1 - 3, Math.round(y1 - i * lines) - 8, short(i * unit), 'white', true);
  };

  /* The drive */
  corner(312, 16, 622, 272);
  if (d) {
    const can = modes(d), graphs = [['brown', d.verifyMeaningless ? null : d.verify], ['lgray', d.write], ['yellow', d.read]].filter(([, k]) => k && k.graph && k.graph.length > 1).map(([color, k]) => [color, k.graph]);
    const max = Math.max(1, ...graphs.flatMap(g => g[1]));
    if (graphs.length) plot(313, 16, 622, 259, step(max / 4.6), 32, [1, 2, 3, 4, 5, 6, 7].map(i => 313 + i * 38.6), (i, n) => 313 + i * 309 / (n - 1), graphs, 24);
    /* The time from one track to the next has a scale of its own, above the other's */
    const seek = d.trackToTrackGraph;
    if (seek && seek.length > 1) {
      const unit = step(Math.max(.01, d.maxSeekMs || 0, ...seek) / 4.6), y = v => Math.max(24, 259 - v / unit * 32);
      add('polyline', { points: seek.map((v, i) => `${(313 + i * 309 / (seek.length - 1)).toFixed(1)},${y(v).toFixed(1)}`).join(' '), class: 'curve c-dgreen' });
      for (let i = 1; 259 - i * 32 - 16 >= 24; i++) text(619, 259 - i * 32 - 16, short(i * unit), 'dgreen', true);
      text(618, 251, '(ms)', 'dgreen', true);
    }
    text(318, 16, `HDD <${cut(d.model || 'Unknown', 26)}>`); text(618, 16, d.test === 'full' ? 'FULL TEST' : 'FAST TEST', 'yellow', true);
    text(318, 24, cut([can.modes.replace(/ \(.*?\)/, ''), d.firmware && `Firmware: ${d.firmware}`].filter(Boolean).join('  '), 50));
    /* As in SPEEDSYS the numbers end in one column and the units start in the next */
    const speeds = (y, k, v, color) => {
      const m = /^(.*\d) ([KM]B\/s|[mnu]s)$/.exec(v); text(318, y, k, color); text(456, y, ':', color);
      if (m) { text(537, y, m[1], color, true); text(540, y, m[2], color); } else text(v === 'NA' ? 537 : 564, y, v, color, true);
    };
    const ms = v => `${v.toFixed(2)} ms`, both = has(d.averageSeekMs) || has(d.maxSeekMs);
    const list = [['red', 'Average/Max seek time', both && `${d.averageSeekMs ?? '-'} / ${has(d.maxSeekMs) ? ms(d.maxSeekMs) : '-'}`], ['magenta', 'Random seek time', has(d.randomSeekMs) && ms(d.randomSeekMs)],
      ['dgreen', 'Track-to-track seek', has(d.trackToTrackMs) && ms(d.trackToTrackMs)], ['blue', 'Random access time', has(d.randomAccessMs) && ms(d.randomAccessMs)],
      ['magenta', 'Buffered read speed', has(d.bufferedRead) && kbs(d.bufferedRead)], ['brown', 'Linear verify speed', d.verifyMeaningless ? 'not meaningful' : has(d.verify.average) && kbs(d.verify.average)],
      ['yellow', 'Linear read speed', has(d.read.average) && kbs(d.read.average)], ['lgray', 'Linear write speed', has(d.write.average) && kbs(d.write.average)]].filter(l => l[2]);
    /* Below them how fast the interface is. A code without a data speed says that it did not work */
    const ata = k => (x.drive.find(l => l[0] === k) || [])[1], speed = v => v ? (/[\d.]+ [KM]B\/s/.exec(v) || ['NA'])[0] : r.more ? null : 'NA', regs = ata('ATA registers');
    if (regs) [['ATA registers', regs.split(',')[0]], ['ATA commands', (/^[\d.]+ us/.exec(ata('ATA commands') || '') || [])[0]], ['Raw 16-bit PIO', speed(ata('Raw 16-bit PIO'))], ['Raw 32-bit PIO', speed(ata('Raw 32-bit PIO'))]]
      .filter(l => l[1]).forEach(([k, v], i) => speeds(32 + (list.length + i) * 8, k, v, 'cyan'));
    list.forEach(([color, k, v], i) => speeds(32 + i * 8, k, v, color));
    if (graphs.length) { text(318, 261, 'Start of the drive'); text(618, 261, 'End   (KB/s)', 'white', true); } else text(318, 261, r.picture ? 'The graph could not be read' : 'A text report has no drive graph');
  } else text(318, 16, 'No drive was tested');

  /* The memory: SPEEDSYS's graph has 25 dots for each doubling of the block, from 4 KB to 4 MB. For a processor with more
   * than 2 MB of cache it goes to 64 MB, with other marks below */
  corner(372, 280, 622, 472);
  const m = r.memory;
  if (m) {
    const simple = steps(r), wide = simple && 249 / simple.names.length;
    const kinds = [['yellow', 'Reading', 'read'], ['blue', 'Writing', 'write'], ['green', 'Moving', 'move'], ['brown', 'MMX read', 'readMMX'], ['lgray', 'MMX write', 'writeMMX'], ['magenta', 'MMX move', 'moveMMX'], ['yellow', 'Average', 'average'], ['yellow', 'MMX average', 'averageMMX']].filter(([, , k]) => simple ? simple.kinds[k] : m[k] && m[k].points);
    const of = x => m.averageMMX ? x(m.averageMMX) : average(m, x);
    const curves = m.blockKB ? kinds.map(([color, , k]) => [color, m[k].points]) : simple ? kinds.map(([color, , k]) => [color, simple.kinds[k].flatMap(v => [v, v])]) : [], start = m.blockKB ? m.blockKB[0] : 4;
    const doublings = m.blockKB ? Math.log2(m.blockKB.at(-1) / start) : 10, large = doublings > 10.5;
    const speeds = [...levels(r).map((l, i) => [`Cache level ${l}${m.cacheBlocksKB && r.cacheKB[l - 1] ? `${r.cacheKB[l - 1] < 10000 ? ' ' : ''}(${r.cacheKB[l - 1]} KB)` : ''}`, of(s => s.cache[i])]), [m.averageMMX ? 'MMX throughput' : 'Memory throughput', of(s => s.memory)]].filter(l => has(l[1]));
    if (curves.length) plot(373, 281, 622, 463, step(Math.max(1, ...curves.flatMap(g => g[1])) / 3.1), 32, simple ? simple.names.slice(1).map((_, i) => 373 + (i + 1) * wide) : large ? [409, 444, 480, 516, 552, 587] : [50, 100, 150, 200].map(i => 373 + i), i => simple ? 373 + (i + 1 >> 1) * wide : 373 + 249 / doublings * Math.log2(m.blockKB[i] / start), curves, 292 + speeds.length * 8);
    text(379, 284, simple ? 'Speed of each cache level' : 'Results testing memory-timing'); text(618, 284, '(MB/s)', 'white', true);
    speeds.forEach(([k, v], i) => { text(379, 292 + i * 8, k); text(520, 292 + i * 8, `- ${v.toFixed(2)} MB/s`); });
    if (curves.length) {
      const y = 300 + speeds.length * 8, half = Math.ceil(kinds.length / 2);
      kinds.forEach(([color, name], i) => { const col = kinds.length > 3 && i >= half ? 0 : 1, line = y + (kinds.length > 3 ? i % half : i) * 8; add('path', { d: `M${438 + col * 84} ${line + 3.5}h12`, class: `curve c-${color}` }); text(454 + col * 84, line, name); });
      if (simple) simple.names.forEach((t, i) => text(Math.round(373 + (i + .5) * wide - t.length * 3), 464, t));
      else if (large) { text(379, 464, '4'); [['16', 403], ['64', 439], ['256', 475], ['1M', 511], ['4M', 547], ['16M', 583], ['64M', 620]].forEach(([t, px]) => text(px, 464, t, 'white', true)); }
      else [[`${short(start)} KB`, 379], [short(start * 4), 423], [short(start * 16), 473], [short(start * 64), 523], [short(start * 256), 573]].forEach(([t, px], i) => text(i ? px - t.length * 3 : px, 464, t)); if (!simple && !large) text(620, 464, short(start * 1024), 'white', true);
    }
  } else text(379, 284, 'The memory was not tested');
  return root;
}
