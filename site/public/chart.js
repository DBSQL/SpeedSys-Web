/* A line graph like SPEEDSYS's, scale on the right, with a readout and a table of its numbers.
 *   lineChart({ x: ['4 KB', ...], ticks: [[position in x, text], ...], unit, max, series: [{ name, key: a colour in style.css, points }] })
 * Every text is set as text. */
import { fmt } from './view.js';

export function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props) if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]);
  e.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
function svg(tag, attrs, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
}

function niceStep(max) {
  const raw = max / 4 || 1, p = 10 ** Math.floor(Math.log10(raw));
  return p * [1, 2, 2.5, 5, 10].find(m => m * p >= raw * .999);
}

export function lineChart({ x, ticks, unit, max, label, series }) {
  const digits = max < 100 ? 1 : 0, step = niceStep(max), top = Math.ceil(max / step - 1e-9) * step;
  const H = 230, T = 10, B = 24, n = x.length;
  const key = s => el('span', { className: `key ${s.key}` });
  const box = el('div', { className: 'chart' }), tip = el('div', { className: 'tip', hidden: true });
  let W = 0, L = 6, R = 0, plot = null, cross = null, at = -1;
  const px = i => L + (W - L - R) * (n > 1 ? i / (n - 1) : .5), py = v => T + (H - T - B) * (1 - v / top);

  function draw() {
    const w = Math.round(box.clientWidth);
    if (!w || w === W) return;
    W = w; R = 10 + 7.3 * fmt(top, 2).length;
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, height: H, tabindex: 0, role: 'img', 'aria-label': `${label}. The numbers are in the table below.` });
    for (let v = 0; v <= top + step / 2; v += step)
      s.append(svg('line', { class: v ? 'g' : 'edge', x1: L, x2: W - R, y1: py(v), y2: py(v) }), svg('text', { x: W, y: py(v) + 4, 'text-anchor': 'end' }, fmt(v, 2)));
    let free = -99;
    for (const [i, text] of ticks) {
      const half = text.length * 3.7, c = Math.min(Math.max(px(i), half), W - half);
      s.append(svg('line', { class: 'g', x1: px(i), x2: px(i), y1: T, y2: H - B }));
      if (c - half < free) continue;
      free = c + half + 10;
      s.append(svg('text', { x: c, y: H - 6, 'text-anchor': 'middle' }, text));
    }
    for (const r of series) s.append(svg('path', { class: r.key, d: r.points.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join('') }));
    cross = svg('g', {}); s.append(cross);
    s.addEventListener('pointermove', e => show(Math.round((e.clientX - s.getBoundingClientRect().left - L) / (W - L - R) * (n - 1))));
    s.addEventListener('pointerdown', e => show(Math.round((e.clientX - s.getBoundingClientRect().left - L) / (W - L - R) * (n - 1))));
    s.addEventListener('pointerleave', hide); s.addEventListener('blur', hide);
    s.addEventListener('keydown', e => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) { show(at < 0 ? 0 : at + d); e.preventDefault(); } else if (e.key === 'Escape') hide();
    });
    if (plot) plot.replaceWith(s); else box.prepend(s);
    plot = s; hide();
  }
  function show(i) {
    at = i = Math.min(n - 1, Math.max(0, i));
    cross.replaceChildren(svg('line', { class: 'cross', x1: px(i), x2: px(i), y1: T, y2: H - B }),
      ...series.map(r => svg('circle', { class: r.key, cx: px(i), cy: py(r.points[i]), r: 5 })));
    tip.replaceChildren(el('div', { className: 'soft' }, x[i]),
      ...series.map(r => el('div', {}, key(r), el('b', {}, `${fmt(r.points[i], digits)} ${unit}`), ' ', el('span', { className: 'soft' }, r.name))));
    tip.hidden = false;
    const t = tip.offsetWidth, p = px(i);
    tip.style.left = `${p + 14 + t < W ? p + 14 : Math.max(0, p - 14 - t)}px`;
  }
  function hide() { at = -1; tip.hidden = true; if (cross) cross.replaceChildren(); }

  box.append(tip);
  new ResizeObserver(draw).observe(box);
  return el('div', {},
    el('div', { className: 'legend' }, series.map(s => el('span', {}, key(s), s.name)), el('span', {}, `in ${unit}`)),
    box,
    el('details', {}, el('summary', {}, 'Show the numbers'), el('div', { className: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, ''), series.map(s => el('th', {}, `${s.name}, ${unit}`)))),
      el('tbody', {}, x.map((t, i) => el('tr', {}, el('td', {}, t), series.map(s => el('td', {}, fmt(s.points[i], digits + 1))))))))));
}
