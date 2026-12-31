/* A result among those with a similar processor or drive: where each of its numbers is, and the averages of
 * the same processor, drive and so on. The scales are logarithmic, as an SSD can be
 * thousands of times faster than a drive from 1990. */
import { el, svg } from './chart.js';
import { fmt } from './view.js';

const BINS = 32, W = 520, H = 96, FLOOR = 74;
function histogram(m) {
  const all = [...m.values, m.own], lo = Math.log2(Math.min(...all)) - .25, hi = Math.log2(Math.max(...all)) + .25;
  const at = v => (Math.log2(v) - lo) / (hi - lo), x = v => (m.lower ? 1 - at(v) : at(v)) * W;   /* better is always on the right */
  const bins = Array(BINS).fill(0);
  for (const v of m.values) bins[Math.min(BINS - 1, Math.floor(x(v) / W * BINS))]++;
  const top = Math.max(1, ...bins), g = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${m.name}: ${value(m, m.own)}. ${verdict(m)}` }), add = (tag, a, ...kids) => g.append(svg(tag, a, ...kids));
  bins.forEach((n, i) => { if (n) add('rect', { x: i * W / BINS + 1, y: FLOOR - n / top * 50, width: W / BINS - 2, height: n / top * 50, class: 'others' }, svg('title', {}, `${n} ${n === 1 ? 'result' : 'results'}`)); });
  add('path', { d: `M0 ${FLOOR + .5}H${W}`, class: 'edge' });
  const me = x(m.own), side = me < 60 ? 'start' : me > W - 60 ? 'end' : 'middle';
  add('path', { d: `M${me.toFixed(1)} 16V${FLOOR}`, class: 'me' });
  add('text', { x: side === 'start' ? 0 : side === 'end' ? W : me, y: 12, 'text-anchor': side, class: 'mine' }, 'This result');
  const ends = [2 ** lo, 2 ** hi].map(v => value(m, v)); if (m.lower) ends.reverse();
  add('text', { x: 0, y: H - 6 }, ends[0]); add('text', { x: W, y: H - 6, 'text-anchor': 'end' }, ends[1]);
  return g;
}
const value = (m, v) => `${fmt(v, v >= 100 ? 0 : m.digits)}${m.unit ? ` ${m.unit}` : ''}`;
const what = m => m.like ? ` with a similar ${m.similar === 'cpu' ? 'processor' : 'drive'}` : '';
const verdict = m => !m.n ? `No other result${what(m)} yet.` : m.n < 5 ? `Only ${m.n} other ${m.n === 1 ? 'result' : 'results'}${what(m)}, too few to say much.` : `Better than ${Math.round(m.better * 100)} % of ${fmt(m.n)} results${what(m)}.`;

function averages(m) {
  const rows = [{ what: 'This result', mean: m.own, me: true }, ...m.same.filter(s => s.n)], max = Math.max(...rows.map(s => s.mean));
  if (rows.length < 2) return null;
  return el('div', { className: 'means' }, rows.map(s => {
    const fill = el('i', { className: s.me ? 'me' : '' }); fill.style.width = `${(s.mean / max * 100).toFixed(1)}%`;
    return el('div', {}, el('span', {}, s.me ? s.what : [`Same ${s.what.toLowerCase()}: `, el('a', { href: `/search?${s.key}=${encodeURIComponent(s.name)}` }, s.name), ` (${s.n})`]), el('div', {}, fill, el('b', {}, value(m, s.mean))));
  }));
}

export function compare(code) {
  const box = el('div', { className: 'two' }, el('p', { role: 'status' }, 'Loading...'));
  const choice = el('input', { type: 'checkbox', onchange: () => load() });
  const load = async () => {
    try {
      const res = await fetch(`/api/compare${choice.checked ? '?emulated=1' : ''}`, { method: 'POST', body: code }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      box.replaceChildren(...a.all.map(m => el('section', { className: 'card' }, el('h2', {}, m.name), el('p', {}, el('b', { className: 't-yellow' }, value(m, m.own)), ` ${verdict(m)}`, m.n > 0 && m.lower && ' Less is better, so the fast ones are on the right.'), el('p', { className: 'soft' }, m.like ? `Similar here: ${m.like}` : 'Compared with all, because it is not known what is similar.'), m.n > 0 && histogram(m), averages(m))));
      if (!box.children.length) box.append(el('p', {}, 'There is nothing here that can be compared.'));
      if (a.odd) box.prepend(el('p', { className: 't-yellow across' }, 'This was tested under Windows or in V86 mode, so it can look slower than it is.'));
    } catch (e) { box.replaceChildren(el('p', {}, e instanceof TypeError ? 'The server can not be reached.' : e.message)); }
  };
  load();
  return el('div', {}, el('p', {}, el('label', {}, choice, ' Compare with emulated and possibly emulated ones too')), box);
}
