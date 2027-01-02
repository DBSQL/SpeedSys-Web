/* The links to The Retro Web in the database; the rules are in ../public/links.js */
import { INTEGRATED, PARTS, alike, nameOf, pathOf } from '../public/links.js';
import { Refused } from './common.js';
import { factsOf } from './search.js';

/* These say nothing about which one it is */
const ANY = /^(LEGACY IDE|VLB IDE|UNKNOWN|)$/;
const MOST = 3;   /* links to offer for a part */

/* Links that other results have for a part: [{path, why}], why is '' for a part of the same name */
async function offers(env, id, r, part, text, chipset, decode) {
  const all = [], add = (path, why, points) => { const old = all.find(x => x.path === path); if (!old) all.push({ path, why, points }); else if (points > old.points) Object.assign(old, { why, points }); };
  const from = "FROM links l JOIN facts f ON f.id = l.id JOIN results r ON r.id = l.id WHERE l.path <> '' AND r.hidden = 0 AND l.id <> ? AND l.part = ?";
  if (!ANY.test(text)) {
    const { results } = await env.DB.prepare(`SELECT l.path, l.name, f.${part} AS text, COUNT(*) AS n ${from} GROUP BY l.path, f.${part} ORDER BY n DESC, MAX(l.created) DESC LIMIT 1000`).bind(id, part).all();
    for (const x of results) {
      if (x.text === text) { add(x.path, '', 10 + x.n); continue; }
      const byText = alike(text, x.text), points = x.path === INTEGRATED ? 0 : Math.max(byText, alike(text, x.name));   /* a similar one can be on a card */
      if (points) add(x.path, byText ? `linked for ${x.text}` : 'similar name', points);
    }
  } else if (part === 'board' && r.biosDate) {
    /* No name to compare, but the same board mostly has the same BIOS */
    const { results } = await env.DB.prepare(`SELECT l.path, r.code ${from} AND f.board = '' AND f.chipset = ? ORDER BY l.created DESC LIMIT 40`).bind(id, part, chipset).all();
    for (const x of results) {
      let other; try { other = decode(x.code); } catch { continue; }
      if (other.biosDate === r.biosDate) add(x.path, chipset ? 'same chipset and BIOS date' : 'same BIOS date', (all.find(y => y.path === x.path)?.points || 0) + 1);
    }
  }
  return all.sort((a, b) => b.points - a.points).slice(0, MOST).map(({ path, why }) => ({ path, why }));
}

/* The parts of a result with a link; for its owner all of them, also with the links that others gave the same or a similar part */
export async function partsOf(env, id, r, mine, decode) {
  const { results } = await env.DB.prepare('SELECT part, path FROM links WHERE id = ?').bind(id).all();
  const has = new Map(results.map(x => [x.part, x.path])), f = factsOf(r), all = [];
  for (const part of Object.keys(PARTS)) {
    const path = has.get(part) || null, text = f[part] || '';
    if (!path && !mine) continue;
    const p = { part, text, path };
    if (mine && !path) {
      p.find = text || (part === 'board' ? [f.chipset, (r.bios || '').split(/[ ,]/)[0]].filter(Boolean).join(' ') : '');
      /* No means no, for this result */
      p.offers = has.has(part) ? [] : await offers(env, id, r, part, text, f.chipset, decode);
    }
    all.push(p);
  }
  return all;
}

/* f: part, and link with an address, or do with integrated, remove or no (it is none of those offered) */
export async function setLink(env, id, f) {
  const part = f.get('part') || '', what = f.get('do');
  if (!Object.hasOwn(PARTS, part)) throw new Refused(400, 'There is no such part.');
  if (what === 'remove') return env.DB.prepare('DELETE FROM links WHERE id = ? AND part = ?').bind(id, part).run();
  let path = '';
  if (what === 'integrated') {
    if (!PARTS[part].onBoard) throw new Refused(400, 'This part can not be integrated.');
    path = INTEGRATED;
  } else if (what !== 'no') try { path = pathOf(f.get('link') || '', part); } catch (e) { throw new Refused(400, e.message); }
  await env.DB.prepare('INSERT OR REPLACE INTO links (id, part, path, name, created) VALUES (?, ?, ?, ?, ?)').bind(id, part, path, nameOf(path), Date.now()).run();
}
