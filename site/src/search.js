/* Finding results by what is in them, charts of the averages, and how one result
 * compares with the others. The table facts has what this needs, read from the codes. */
import { judged, tag } from '../public/emulator.js';
import { PARTS, anyPath } from '../public/links.js';
import { addNames, controllerNames } from './names.js';
import { average, cardId, controller, controllerId, controllerIds, hbas, mb, module, pciControllers, storage, transfer, videoCard } from '../public/text.js';

const VERSION = 10;        /* add 1 when factsOf() or a list of names changes, never less: then every result is read again */
const AT_ONCE = 40;       /* old results read again with one request */
const SAMPLE = 2000;      /* the newest results that others are compared with */
export const FOUND = 100; /* the most results that a search shows */

export const TEXTS = { cpu: 'Processor', chipset: 'Chipset', storage: 'Drive controller', drive: 'Drive', board: 'Mainboard', video: 'Video card' };
export const NUMBERS = {
  cpu_index: { name: 'Processor benchmark', unit: '', digits: 2, like: 'cpu', same: ['cpu'] },
  memory: { name: 'Memory throughput', unit: 'MB/s', digits: 2, like: 'cpu', same: ['chipset', 'cpu'] },
  disk_index: { name: 'Hard drive speed', unit: '', digits: 2, like: 'drive', same: ['drive', 'storage'] },
  disk_read: { name: 'Linear read', unit: 'KB/s', digits: 0, like: 'drive', same: ['drive', 'storage'] },
  disk_buffer: { name: 'Buffered read', unit: 'KB/s', digits: 0, like: 'drive', same: ['drive', 'storage'] },
  disk_access: { name: 'Random access', unit: 'ms', digits: 2, lower: true, like: 'drive', same: ['drive', 'storage'] },
};

/* Only in the search with VGA: writing to video memory */
export const VGA = { vga_13h: { name: 'Mode 13h', unit: 'MB/s' }, vga_x: { name: 'Mode X', unit: 'MB/s' }, vga_101h: { name: 'Mode 101h', unit: 'MB/s' }, vga_vesa: { name: 'VESA Mode', unit: 'MB/s' } };
/* By what each of the two search screens can be sorted */
export const ORDERS = { storage: NUMBERS, vga: { cpu_index: NUMBERS.cpu_index, memory: NUMBERS.memory, ...VGA } };
/* The fields of each screen, in the order of its columns; the mainboard has none */
const FIELDS = { storage: ['cpu', 'chipset', 'storage', 'drive', 'board'], vga: ['cpu', 'chipset', 'video', 'board'] };
/* One of the other screen too if the address asks for it, or nobody would see why there are so few results */
export const fieldsOf = (view, asked) => [...FIELDS[view], ...Object.keys(TEXTS).filter(k => asked[k] && !FIELDS[view].includes(k))];

/* Codes have only capitals, and reports write (tm) and (r) */
const plain = s => (s || '').replace(/\((tm|r|c)\)/gi, '').replace(/\s+/g, ' ').trim().toUpperCase();

/* Similar processors are of the same generation, by their CPUID or else by their name. Cyrix's 6x86MX and M II call
 * themselves 6 but are used like a Pentium */
const CLASSES = { 2: '286', 3: '386', 4: '486', 5: 'Pentium', 6: 'Pentium Pro, II, III or Athlon', 15: 'Pentium 4 or Athlon 64' };
function classOf(c) {
  const name = plain(c.name), family = parseInt((c.cpuid || '')[1], 16);
  if (family) return family === 6 && /CYRIX|6X86|\bM ?II\b/.test(name) ? 5 : family;
  return /5X86|486/.test(name) && !/CX5X86-?[56]/.test(name) ? 4 : /386/.test(name) ? 3 : /286/.test(name) ? 2 : /PENTIUM 4/.test(name) ? 15 : /PENTIUM (PRO|II)|ATHLON|DURON|CELERON/.test(name) ? 6 : /PENTIUM|6X86|\bK[56]\b/.test(name) ? 5 : null;
}
/* An SSD says that nothing turns, and it or a memory card finds a place much faster than any disk can turn to it */
function flashOf(d) {
  const w = d.ata && d.ata.identify;
  return w && w[217] === 1 ? 1 : w && w[217] > 0x400 && w[217] < 0xFFFF || d.averageSeekMs > 3 ? 0 : d.randomAccessMs > 0 ? d.randomAccessMs < 4 ? 1 : 0 : null;
}
/* Within these factors of the own value it is similar; 66 MHz is still half of 133 */
const CLOCK = 2, SIZE = 4, near = (a, b, factor) => a === null || b !== null && b >= a / factor / 1.02 && b <= a * factor * 1.02;
const LIKE = {
  cpu: { can: f => f.cpu_class !== null, is: (f, x) => x.cpu_class === f.cpu_class && near(f.cpu_mhz, x.cpu_mhz, CLOCK),
    text: f => `${CLASSES[f.cpu_class] || `Family ${f.cpu_class}`} class${f.cpu_mhz ? `, ${Math.round(f.cpu_mhz / CLOCK)} to ${Math.round(f.cpu_mhz * CLOCK)} MHz` : ''}` },
  drive: { can: f => f.disk_flash !== null, is: (f, x) => x.disk_flash === f.disk_flash && near(f.disk_mb, x.disk_mb, SIZE),
    text: f => `${f.disk_flash ? 'SSDs and memory cards' : 'hard disks'}${f.disk_mb ? `, ${mb(Math.round(f.disk_mb / SIZE))} to ${mb(Math.round(f.disk_mb * SIZE))}` : ''}` },
};

/* A bus clock with three digits; ~ if it was only worked out from another bus */
const mhz = b => `${b.estimated ? '~' : ''}${+b.mhz < 1000 ? (+b.mhz).toPrecision(3) : Math.round(b.mhz)} MHz`;

/* The front side bus: the processor's clock divided by its multiplier, as no result has it itself. It is the real clock, not
 * the double or quadruple one of the data. A 286 or 386 runs at the clock of its bus. An Athlon's is never below 100 MHz:
 * then its clock was measured wrong */
function fsbOf(c) {
  const name = plain(c.name), clock = c.tscMHz || c.mhz, by = c.multiplier || (/\b80?[23]86/.test(name) ? 1 : 0), fsb = clock > 0 && by > 0 ? clock / by : 0;
  return !fsb || /ATHLON|DURON|SEMPRON/.test(name) && fsb < 95 ? '' : `${c.multiplier && c.multiplierAssumed ? '~' : ''}${fsb < 1000 ? fsb.toPrecision(3) : Math.round(fsb)}`;
}

/* The memory of a video card in KB. Its BIOS often leaves out a part that it uses itself, so it is the next of the sizes
 * that cards have: 0.25, 0.5, 1, 2, 4, 8, 16 MB and so on */
const cardKB = kb => kb && Math.max(256, 2 ** Math.ceil(Math.log2(kb)));

/* The controller of the tested drive only. Where the result doesn't say which one it was, an IDE drive was on the board's
 * only IDE controller, if there is just one; else it is not known */
function ofTested(r) {
  const d = r.disk, all = pciControllers(r);
  return d && (controller(r) || (d.ata || d.firmware || d.modes) && all.length === 1 && /IDE|ATA/.test(all[0]) && all[0]) || '';
}

export function factsOf(r) {
  const c = r.cpu, d = r.disk, m = r.memory, v = r.videoMemory || null, w = r.video || null;
  const some = v => v > 0 && Number.isFinite(v) ? v : null;
  const f = {
    cpu: plain(c.name) + (c.name && c.mhz ? ` ${c.mhz} MHZ` : ''), chipset: plain(r.chipset), board: plain(r.board), video: plain(videoCard(r)), video_id: cardId(r) || null, drive: d ? plain(d.model) : '',
    storage: plain(ofTested(r)), storage_id: d && controllerId(r) || null,
    cpu_index: some(c.benchmark), memory: m ? some(average(m, s => s.memory)) : null, disk_index: d && some(d.index), disk_read: d && some(d.read.average), disk_buffer: d && some(d.bufferedRead), disk_access: d && some(d.randomAccessMs),
    cpu_class: classOf(c), cpu_mhz: some(c.mhz), disk_flash: d ? flashOf(d) : null, disk_mb: d && some(d.sizeMB),
    bus: r.pciBus ? `PCI ${mhz(r.pciBus)}` : r.isa.mhz ? `ISA ${mhz(r.isa)}` : '', fsb: fsbOf(c), transfer: transfer(r),
    vga_kb: v && cardKB(some(v.kb)), vga_vesa: v && some(v.kbs), vga_13h: w && some(w.mode13h), vga_x: w && some(w.modeX), vga_101h: w && some(w.mode101h),
    odd: r.windows || r.v86 ? 1 : 0,
    emulator: r.emulator ? r.emulator.certain ? r.emulator.name || 'unknown' : '?' : null,
  };
  f.words = [f.emulator && f.emulator !== '?' && plain(f.emulator), f.cpu, f.chipset, f.board, plain(r.eisaId), f.video, r.card && f.video_id, ...controllerIds(r), f.drive, f.storage, ...pciControllers(r).map(plain), plain(r.bios), plain(r.os), ...(r.hbas ? hbas(r) : []).map(c => plain(c.name === 'Unknown' ? '' : c.name)), ...(storage(r) || []).flatMap(c => [plain(c.name === 'Unknown' ? '' : c.name), ...c.drives.map(x => plain(x.text))]), c.cpuid, plain(r.version), ...r.modules.map(x => { const s = module(x); return plain(`${s.type || ''} ${s.part || ''}`); }), ...r.pci.map(p => `${p.vendor}:${p.device}`)].filter(Boolean).join(' | ').slice(0, 3000);
  return f;
}

const COLUMNS = [...Object.keys(TEXTS), 'video_id', 'storage_id', ...Object.keys(NUMBERS), 'cpu_class', 'cpu_mhz', 'disk_flash', 'disk_mb', 'bus', 'fsb', 'transfer', 'vga_kb', ...Object.keys(VGA), 'odd', 'emulator', 'words'];
/* Not marked as emulated, by anybody; the same rule as judged() */
const UNMARKED = '(r.ruling IS 0 OR r.ruling IS NULL AND r.said = 0 AND f.emulator IS NULL)';
/* The tag for a line of a list: r needs emulator from facts, said and ruling */
export const tagOf = ({ emulator: e, said, ruling }) => tag(judged({ emulator: e ? e === '?' ? { name: null, certain: false } : { name: e, certain: true } : null }, { said, ruling }).emulator);
/* Saves what is in a result, to be found, and looks for names of its video card and controllers */
export async function keep(env, id, r) {
  await addNames(env, r);
  const f = factsOf(r);
  await env.DB.prepare(`INSERT OR REPLACE INTO facts (id, version, ${COLUMNS.join(', ')}) VALUES (?, ?${', ?'.repeat(COLUMNS.length)})`).bind(id, VERSION, ...COLUMNS.map(k => f[k])).run();
}
/* Results from before a change of factsOf(), or whose video card or controller got another name */
export async function catchUp(env, decode) {
  const { results } = await env.DB.prepare('SELECT r.id, r.code, r.mhz FROM facts f JOIN results r ON r.id = f.id WHERE f.version < ? LIMIT ?').bind(VERSION, AT_ONCE).all();
  for (const { id, code, mhz } of results) {
    let r; try { r = judged(decode(code), { mhz }); } catch { r = null; }
    /* One that can't be read any more still gets a line, or it would be tried each time */
    await (r ? keep(env, id, r) : env.DB.prepare('INSERT OR REPLACE INTO facts (id, version) VALUES (?, ?)').bind(id, VERSION).run());
  }
}

/* Every word must be in its column; no wildcards */
export async function search(env, params, decode) {
  await catchUp(env, decode);
  const asked = {}, where = ['r.hidden = 0'], values = [];
  for (const k of ['q', ...Object.keys(TEXTS)]) {
    asked[k] = (params.get(k) || '').trim().slice(0, 200);
    /* Also in the names that the owner's links have, where a space is in place of other characters */
    const named = k === 'q' ? '' : Object.hasOwn(PARTS, k) ? ` AND l.part = '${k}'` : null;
    /* The address of a page on The Retro Web finds the results with a link to it */
    const page = anyPath(asked[k]);
    if (page) { where.push(`EXISTS (SELECT 1 FROM links l WHERE l.id = r.id${named || ''} AND l.path = ?)`); values.push(page); continue; }
    for (const w of plain(asked[k]).split(' ').filter(Boolean).slice(0, 8)) {
      const here = `instr(f.${k === 'q' ? 'words' : k}, ?) > 0`, other = named === null ? '' : w.replace(/[^A-Z0-9]+/g, ' ').trim();
      where.push(other ? `(${here} OR EXISTS (SELECT 1 FROM links l WHERE l.id = r.id${named} AND instr(l.name, ?) > 0))` : here); values.push(w, ...(other ? [other] : []));
    }
  }
  const view = params.get('view') === 'vga' ? 'vga' : 'storage', by = Object.hasOwn(ORDERS[view], params.get('sort') || '') ? params.get('sort') : '';
  if (by) where.push(`f.${by} IS NOT NULL`);
  const checked = params.get('checked') === '1';
  if (checked) where.push("r.source NOT IN ('report', 'picture')");
  const emulated = ['no', 'only'].includes(params.get('emulated')) ? params.get('emulated') : '';
  if (emulated) where.push(emulated === 'no' ? UNMARKED : `NOT ${UNMARKED}`);
  const from = `FROM results r JOIN facts f ON f.id = r.id WHERE ${where.join(' AND ')}`;
  const { results } = await env.DB.prepare(`SELECT r.id, r.cpu AS title, r.drive AS disk, r.created, r.source, r.said, r.ruling, f.* ${from} ORDER BY ${by ? `f.${by} ${ORDERS[view][by].lower ? 'ASC' : 'DESC'}, ` : ''}r.created DESC, r.id LIMIT ?`).bind(...values, FOUND).all();
  const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...values).first();
  const known = {};
  for (const k of fieldsOf(view, asked)) known[k] = (await env.DB.prepare(`SELECT f.${k} AS v FROM facts f JOIN results r ON r.id = f.id WHERE r.hidden = 0 AND f.${k} <> '' GROUP BY f.${k} ORDER BY COUNT(*) DESC LIMIT 100`).all()).results.map(x => x.v);
  return { asked, view, by, checked, emulated, count: n, results: results.map(r => ({ ...r, tag: tagOf(r) })), known };
}

/* The averages of a number for each processor, drive and so on. Not of tests under Windows or in V86 mode,
 * and only with emulated=1 of emulated and possibly emulated ones */
export async function charts(env, params, decode) {
  await catchUp(env, decode);
  const what = Object.hasOwn(TEXTS, params.get('what') || '') ? params.get('what') : 'cpu';
  const by = Object.hasOwn(NUMBERS, params.get('by') || '') ? params.get('by') : { cpu: 'cpu_index', chipset: 'memory', board: 'memory', video: 'cpu_index' }[what] || 'disk_read', emulated = params.get('emulated') === '1';
  const { results } = await env.DB.prepare(`SELECT f.${what} AS name, COUNT(*) AS n, AVG(f.${by}) AS mean, MIN(f.${by}) AS low, MAX(f.${by}) AS high FROM facts f JOIN results r ON r.id = f.id
    WHERE r.hidden = 0 AND f.odd = 0${emulated ? '' : ` AND ${UNMARKED}`} AND f.${what} <> '' AND f.${by} IS NOT NULL GROUP BY f.${what} ORDER BY mean ${NUMBERS[by].lower ? 'ASC' : 'DESC'}, name LIMIT 200`).all();
  return { what, by, emulated, rows: results };
}

/* One result among similar ones: for each number the values of those with a similar processor or drive, and the averages of
 * the same processor, drive ... Where nobody can tell what is similar, like is null and it is among all */
export async function compare(env, id, r, decode, emulated) {
  await catchUp(env, decode);
  const saved = await env.DB.prepare('SELECT mhz FROM results WHERE id = ?').bind(id).first(), own = factsOf(judged(r, { mhz: saved && saved.mhz, names: await controllerNames(env, r) }));
  const { results } = await env.DB.prepare(`SELECT ${[...Object.keys(TEXTS), ...Object.keys(NUMBERS), 'cpu_class', 'cpu_mhz', 'disk_flash', 'disk_mb'].map(k => `f.${k}`).join(', ')} FROM facts f JOIN results r ON r.id = f.id WHERE r.hidden = 0 AND f.odd = 0${emulated ? '' : ` AND ${UNMARKED}`} AND r.id <> ? ORDER BY r.created DESC LIMIT ?`).bind(id, SAMPLE).all();
  const all = [];
  for (const [k, { name, unit, digits, lower = false, like, same }] of Object.entries(NUMBERS)) {
    if (own[k] === null) continue;
    const by = LIKE[like], known = by.can(own), among = known ? results.filter(x => by.is(own, x)) : results;
    const values = among.map(x => x[k]).filter(v => v !== null).sort((a, b) => a - b), worse = values.filter(v => lower ? v > own[k] : v < own[k]).length;
    all.push({ name, unit, digits, lower, similar: like, like: known ? by.text(own) : null, own: own[k], n: values.length, better: values.length ? worse / values.length : null,
      values: values.length <= 300 ? values : Array.from({ length: 300 }, (_, i) => values[Math.round(i * (values.length - 1) / 299)]),
      same: same.filter(s => own[s]).map(s => { const a = among.filter(x => x[s] === own[s] && x[k] !== null).map(x => x[k]);
        return { what: TEXTS[s], key: s, name: own[s], n: a.length, mean: a.length ? a.reduce((x, y) => x + y, 0) / a.length : null }; }) });
  }
  return { odd: !!own.odd, all };
}
