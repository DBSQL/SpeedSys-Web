/* Finding results by what is in them, charts of the averages, and how one result
 * compares with the others. The table facts has what this needs, read from the codes. */
import { judged, tag } from '../public/emulator.js';
import { average, controller, module, pciControllers, storage, videoCard } from '../public/text.js';

const VERSION = 4;        /* add 1 when factsOf() or a list of names changes: then every result is read again */
const AT_ONCE = 40;       /* old results read again with one request */
const SAMPLE = 2000;      /* the newest results that others are compared with */
export const FOUND = 50;  /* results on a page */

export const TEXTS = { cpu: 'Processor', chipset: 'Chipset', storage: 'Drive controller', drive: 'Drive', board: 'Mainboard', video: 'Video card' };
export const NUMBERS = {
  cpu_index: { name: 'Processor benchmark', unit: '', digits: 2, same: ['cpu'] },
  memory: { name: 'Memory throughput', unit: 'MB/s', digits: 2, same: ['chipset', 'cpu'] },
  disk_index: { name: 'Hard drive speed', unit: '', digits: 2, same: ['drive', 'storage'] },
  disk_read: { name: 'Linear read', unit: 'KB/s', digits: 0, same: ['drive', 'storage'] },
  disk_buffer: { name: 'Buffered read', unit: 'KB/s', digits: 0, same: ['drive', 'storage'] },
  disk_access: { name: 'Random access', unit: 'ms', digits: 2, lower: true, same: ['drive', 'storage'] },
};

/* Codes have only capitals, and reports write (tm) and (r) */
const plain = s => (s || '').replace(/\((tm|r|c)\)/gi, '').replace(/\s+/g, ' ').trim().toUpperCase();

export function factsOf(r) {
  const c = r.cpu, d = r.disk, m = r.memory;
  const some = v => v > 0 && Number.isFinite(v) ? v : null;
  const f = {
    cpu: plain(c.name) + (c.name && c.mhz ? ` ${c.mhz} MHZ` : ''), chipset: plain(r.chipset), board: plain(r.board), video: plain(videoCard(r)), drive: d ? plain(d.model) : '',
    storage: plain(r.disk && controller(r) || pciControllers(r).join(' / ')),
    cpu_index: some(c.benchmark), memory: m ? some(average(m, s => s.memory)) : null, disk_index: d && some(d.index), disk_read: d && some(d.read.average), disk_buffer: d && some(d.bufferedRead), disk_access: d && some(d.randomAccessMs),
    odd: r.windows || r.v86 ? 1 : 0,
    emulator: r.emulator ? r.emulator.certain ? r.emulator.name || 'unknown' : '?' : null,
  };
  f.words = [f.emulator && f.emulator !== '?' && plain(f.emulator), f.cpu, f.chipset, f.board, f.video, f.drive, f.storage, plain(r.bios), plain(r.os), ...(storage(r) || []).flatMap(c => [plain(c.name === 'Unknown' ? '' : c.name), ...c.drives.map(x => plain(x.text))]), c.cpuid, plain(r.version), ...r.modules.map(x => { const s = module(x); return plain(`${s.type || ''} ${s.part || ''}`); }), ...r.pci.map(p => `${p.vendor}:${p.device}`)].filter(Boolean).join(' | ').slice(0, 3000);
  return f;
}

const COLUMNS = [...Object.keys(TEXTS), ...Object.keys(NUMBERS), 'odd', 'emulator', 'words'];
/* Not marked as emulated, by anybody; the same rule as judged() */
const UNMARKED = '(r.ruling IS 0 OR r.ruling IS NULL AND r.said = 0 AND f.emulator IS NULL)';
/* The tag for a line of a list: r needs emulator from facts, said and ruling */
export const tagOf = ({ emulator: e, said, ruling }) => tag(judged({ emulator: e ? e === '?' ? { name: null, certain: false } : { name: e, certain: true } : null }, { said, ruling }).emulator);
/* Saves what is in a result, to be found */
export function keep(env, id, r) {
  const f = factsOf(r);
  return env.DB.prepare(`INSERT OR REPLACE INTO facts (id, version, ${COLUMNS.join(', ')}) VALUES (?, ?${', ?'.repeat(COLUMNS.length)})`).bind(id, VERSION, ...COLUMNS.map(k => f[k]));
}
/* Results from before this table existed, or from before a change of factsOf() */
export async function catchUp(env, decode) {
  const { results } = await env.DB.prepare('SELECT r.id, r.code FROM results r LEFT JOIN facts f ON f.id = r.id WHERE f.id IS NULL OR f.version <> ? LIMIT ?').bind(VERSION, AT_ONCE).all();
  for (const { id, code } of results) {
    let r; try { r = decode(code); } catch { r = null; }
    /* One that can't be read any more still gets a line, or it would be tried each time */
    await (r ? keep(env, id, r) : env.DB.prepare('INSERT OR REPLACE INTO facts (id, version) VALUES (?, ?)').bind(id, VERSION)).run();
  }
}

/* Every word must be in its column; no wildcards */
export async function search(env, params, decode) {
  await catchUp(env, decode);
  const asked = {}, where = ['r.hidden = 0'], values = [];
  for (const k of ['q', ...Object.keys(TEXTS)]) {
    asked[k] = (params.get(k) || '').trim().slice(0, 100);
    for (const w of plain(asked[k]).split(' ').filter(Boolean).slice(0, 8)) { where.push(`instr(f.${k === 'q' ? 'words' : k}, ?) > 0`); values.push(w); }
  }
  const by = Object.hasOwn(NUMBERS, params.get('sort') || '') ? params.get('sort') : '';
  if (by) where.push(`f.${by} IS NOT NULL`);
  const checked = params.get('checked') === '1', page = Math.min(1e4, Math.max(0, parseInt(params.get('page'), 10) || 0));
  if (checked) where.push("r.source NOT IN ('report', 'picture')");
  const emulated = ['no', 'only'].includes(params.get('emulated')) ? params.get('emulated') : '';
  if (emulated) where.push(emulated === 'no' ? UNMARKED : `NOT ${UNMARKED}`);
  const from = `FROM results r JOIN facts f ON f.id = r.id WHERE ${where.join(' AND ')}`;
  const { results } = await env.DB.prepare(`SELECT r.id, r.cpu AS title, r.drive AS disk, r.created, r.source, r.said, r.ruling, f.* ${from} ORDER BY ${by ? `f.${by} ${NUMBERS[by].lower ? 'ASC' : 'DESC'}, ` : ''}r.created DESC, r.id LIMIT ? OFFSET ?`).bind(...values, FOUND + 1, page * FOUND).all();
  const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...values).first();
  const known = {};
  for (const k of Object.keys(TEXTS)) known[k] = (await env.DB.prepare(`SELECT f.${k} AS v FROM facts f JOIN results r ON r.id = f.id WHERE r.hidden = 0 AND f.${k} <> '' GROUP BY f.${k} ORDER BY COUNT(*) DESC LIMIT 100`).all()).results.map(x => x.v);
  return { asked, by, checked, emulated, page, count: n, more: results.length > FOUND, results: results.slice(0, FOUND).map(r => ({ ...r, tag: tagOf(r) })), known };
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

/* One result among the others: for each number the others' values, and the averages of the same processor, drive ... */
export async function compare(env, id, r, decode, emulated) {
  await catchUp(env, decode);
  const own = factsOf(r);
  const { results } = await env.DB.prepare(`SELECT ${[...Object.keys(TEXTS), ...Object.keys(NUMBERS)].map(k => `f.${k}`).join(', ')} FROM facts f JOIN results r ON r.id = f.id WHERE r.hidden = 0 AND f.odd = 0${emulated ? '' : ` AND ${UNMARKED}`} AND r.id <> ? ORDER BY r.created DESC LIMIT ?`).bind(id, SAMPLE).all();
  const all = [];
  for (const [k, { name, unit, digits, lower = false, same }] of Object.entries(NUMBERS)) {
    if (own[k] === null) continue;
    const values = results.map(x => x[k]).filter(v => v !== null).sort((a, b) => a - b), worse = values.filter(v => lower ? v > own[k] : v < own[k]).length;
    all.push({ name, unit, digits, lower, own: own[k], n: values.length, better: values.length ? worse / values.length : null,
      values: values.length <= 300 ? values : Array.from({ length: 300 }, (_, i) => values[Math.round(i * (values.length - 1) / 299)]),
      same: same.filter(s => own[s]).map(s => { const a = results.filter(x => x[s] === own[s] && x[k] !== null).map(x => x[k]);
        return { what: TEXTS[s], key: s, name: own[s], n: a.length, mean: a.length ? a.reduce((x, y) => x + y, 0) / a.length : null }; }) });
  }
  return { odd: !!own.odd, all };
}
