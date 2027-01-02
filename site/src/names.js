/* Names for video cards and disk controllers that SPEEDSYS only knows by their PCI numbers, such as NVIDIA 10DE:00FE. The
 * tables pci_names and pci_storage have those that were in a result. */
import { cardId, controllerIds } from '../public/text.js';
import { NAMES as CARDS } from './pci-names.js';
import { NAMES as DISKS } from './pci-storage.js';

/* renew: the results to read again after another name. Any controller of a result has its name in words, which always have the number, too */
const KINDS = {
  card: { table: 'pci_names', list: CARDS, renew: 'video_id = ?', count: 'f.video_id = p.id' },
  controller: { table: 'pci_storage', list: DISKS, renew: 'instr(words, ?) > 0', count: 'f.storage_id = p.id' },
};

/* The name in the list of the PCI ID Project, or null */
export function listed(id, kind = 'card') {
  const [vendor, device] = id.split(':'), all = KINDS[kind].list, v = Object.hasOwn(all, vendor) ? all[vendor] : null, name = v && Object.hasOwn(v[1], device) ? v[1][device] : null;
  return name && (name.toLowerCase().startsWith(v[0].toLowerCase()) ? name : `${v[0]} ${name}`);
}

/* The name for a number, or null. New numbers get a line in the table, also without a name.
 * What was typed on the admin page stays; the rest follows the list */
async function nameOf(env, kind, id) {
  const { table } = KINDS[kind], old = await env.DB.prepare(`SELECT name, source FROM ${table} WHERE id = ?`).bind(id).first();
  if (old && old.source === 'admin') return old.name;
  const name = listed(id, kind);
  if (!old || old.name !== name) await env.DB.prepare(`INSERT INTO ${table} (id, name, source, created) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, source = excluded.source`).bind(id, name, name && 'list', Date.now()).run();
  return name;
}
/* The names for what is in a result, before it is saved */
export async function addNames(env, r) {
  const id = cardId(r);
  r.card = id ? await nameOf(env, 'card', id) : null;
  r.names = {};
  for (const x of controllerIds(r)) { const name = await nameOf(env, 'controller', x); if (name) r.names[x] = name; }
}
/* The names of a saved result's controllers by number; only reads */
export async function controllerNames(env, r) {
  const ids = controllerIds(r), names = {};
  if (!ids.length) return names;
  const { results } = await env.DB.prepare(`SELECT id, name FROM pci_storage WHERE id IN (${ids.map(() => '?').join(', ')})`).bind(...ids).all();
  for (const id of ids) { const line = results.find(x => x.id === id), name = line ? line.name : listed(id, 'controller'); if (name) names[id] = name; }
  return names;
}

/* From the admin page; without a name the one of the list is back. The results with this card or controller are read again */
export async function setName(env, kind, id, text) {
  const { table, renew } = KINDS[kind], typed = text.replace(/\s+/g, ' ').trim().slice(0, 100), name = typed || listed(id, kind);
  const old = await env.DB.prepare(`UPDATE ${table} SET name = ?, source = ? WHERE id = ? RETURNING id`).bind(name, typed ? 'admin' : name && 'list', id).first();
  if (old) await env.DB.prepare(`UPDATE facts SET version = 0 WHERE ${renew}`).bind(id).run();
}
/* All numbers, first those without a name */
export const allNames = async (env, kind) => (await env.DB.prepare(`SELECT p.id, p.name, p.source, (SELECT COUNT(*) FROM facts f WHERE ${KINDS[kind].count}) AS n FROM ${KINDS[kind].table} p ORDER BY p.name IS NOT NULL, p.created DESC LIMIT 200`).all()).results;
