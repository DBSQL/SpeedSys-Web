/* The links to The Retro Web in the database; the rules are in ../public/links.js */
import { PARTS, nameOf, pathOf } from '../public/links.js';
import { Refused } from './common.js';
import { factsOf } from './search.js';

/* These say nothing about which one it is */
const ANY = /^(LEGACY IDE|VLB IDE|UNKNOWN|)$/;

/* The parts of a result with a link; for its owner all of them, also with a link that others gave the same part */
export async function partsOf(env, id, r, mine) {
  const { results } = await env.DB.prepare('SELECT part, path FROM links WHERE id = ?').bind(id).all();
  const has = new Map(results.map(x => [x.part, x.path])), f = factsOf(r), all = [];
  for (const part of Object.keys(PARTS)) {
    const path = has.get(part) || null, text = f[part] || '';
    if (!path && !mine) continue;
    const p = { part, text, path };
    if (mine && !path) {
      p.find = text || (part === 'board' ? [f.chipset, (r.bios || '').split(/[ ,]/)[0]].filter(Boolean).join(' ') : '');
      /* No means no, for this result */
      const other = has.has(part) || ANY.test(text) ? null : await env.DB.prepare(`SELECT l.path FROM links l JOIN facts f ON f.id = l.id JOIN results r ON r.id = l.id
        WHERE l.part = ? AND l.path <> '' AND f.${part} = ? AND r.hidden = 0 GROUP BY l.path ORDER BY COUNT(*) DESC, MAX(l.created) DESC LIMIT 1`).bind(part, text).first();
      p.suggest = other ? other.path : null;
    }
    all.push(p);
  }
  return all;
}

/* f: part, and link with an address, or do with remove or no (it is not the suggested one) */
export async function setLink(env, id, f) {
  const part = f.get('part') || '', what = f.get('do');
  if (!Object.hasOwn(PARTS, part)) throw new Refused(400, 'There is no such part.');
  if (what === 'remove') return env.DB.prepare('DELETE FROM links WHERE id = ? AND part = ?').bind(id, part).run();
  let path = '';
  if (what !== 'no') try { path = pathOf(f.get('link') || '', part); } catch (e) { throw new Refused(400, e.message); }
  await env.DB.prepare('INSERT OR REPLACE INTO links (id, part, path, name, created) VALUES (?, ?, ?, ?, ?)').bind(id, part, path, nameOf(path), Date.now()).run();
}
