/* Names for video cards that SPEEDSYS only knows by their PCI numbers, such as NVIDIA 10DE:00FE. The table pci_names
 * has those that were in a result. */
import { cardId } from '../public/text.js';
import { NAMES } from './pci-names.js';

/* The name in the list of the PCI ID Project, or null */
export function listed(id) {
  const [vendor, device] = id.split(':'), v = Object.hasOwn(NAMES, vendor) ? NAMES[vendor] : null, name = v && Object.hasOwn(v[1], device) ? v[1][device] : null;
  return name && (name.toLowerCase().startsWith(v[0].toLowerCase()) ? name : `${v[0]} ${name}`);
}

/* The name for the video card of a result, or null. New numbers get a line in the table, also without a name.
 * What was typed on the admin page stays; the rest follows the list */
export async function cardName(env, r) {
  const id = cardId(r);
  if (!id) return null;
  const old = await env.DB.prepare('SELECT name, source FROM pci_names WHERE id = ?').bind(id).first();
  if (old && old.source === 'admin') return old.name;
  const name = listed(id);
  if (!old || old.name !== name) await env.DB.prepare('INSERT INTO pci_names (id, name, source, created) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, source = excluded.source').bind(id, name, name && 'list', Date.now()).run();
  return name;
}

/* From the admin page; without a name the one of the list is back. The results with this card are read again */
export async function nameCard(env, id, text) {
  const typed = text.replace(/\s+/g, ' ').trim().slice(0, 100), name = typed || listed(id);
  await env.DB.prepare('UPDATE pci_names SET name = ?, source = ? WHERE id = ?').bind(name, typed ? 'admin' : name && 'list', id).run();
  await env.DB.prepare('UPDATE facts SET version = 0 WHERE video_id = ?').bind(id).run();
}
/* All numbers, first those without a name */
export const cardNames = async env => (await env.DB.prepare('SELECT p.id, p.name, p.source, (SELECT COUNT(*) FROM facts f WHERE f.video_id = p.id) AS n FROM pci_names p ORDER BY p.name IS NOT NULL, p.created DESC LIMIT 200').all()).results;
