/* A line graph like SPEEDSYS's, scale on the right, with a readout and a table of its numbers.
 *   lineChart({ x: ['4 KB', ...], ticks: [[position in x, text], ...], unit, max, series: [{ name, key: a colour in style.css, points }] })
 * Every text is set as text. */
import { fmt } from './view.js';
import { NARROW, WIDE, labels, place } from './marks.js';

export function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props) if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]);
  e.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
export function svg(tag, attrs, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
}

function niceStep(max) {
  const raw = max / 4 || 1, p = 10 ** Math.floor(Math.log10(raw));
  return p * [1, 2, 2.5, 5, 10].find(m => m * p >= raw * .999);
}

/* table: false if the numbers are on the page anyway.
 * places: where each x is, from 0 to 1, if they are not evenly spaced */
export function lineChart({ x, places, ticks, unit, max, label, series, table = true }) {
  const digits = max < 100 ? 1 : 0, step = niceStep(max), top = Math.ceil(max / step - 1e-9) * step;
  const H = 230, T = 10, B = 24, n = x.length;
  const key = s => el('span', { className: `key ${s.key}` });
  const box = el('div', { className: 'chart' }), tip = el('div', { className: 'tip', hidden: true });
  let W = 0, L = 6, R = 0, plot = null, cross = null, at = -1;
  const px = i => L + (W - L - R) * (places ? places[i] : n > 1 ? i / (n - 1) : .5), py = v => T + (H - T - B) * (1 - v / top);

  /* The point nearest to the pointer */
  function near(e, s) {
    const to = (e.clientX - s.getBoundingClientRect().left - L) / (W - L - R);
    return places ? places.reduce((best, p, i) => Math.abs(p - to) < Math.abs(places[best] - to) ? i : best, 0) : Math.round(to * (n - 1));
  }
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
    s.addEventListener('pointermove', e => show(near(e, s)));
    s.addEventListener('pointerdown', e => show(near(e, s)));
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
    table && el('details', {}, el('summary', {}, 'Show the numbers'), el('div', { className: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, ''), series.map(s => el('th', {}, `${s.name}, ${unit}`)))),
      el('tbody', {}, x.map((t, i) => el('tr', {}, el('td', {}, t), series.map(s => el('td', {}, fmt(s.points[i], digits + 1))))))))));
}

/* A bar with its graduations: a line from each label to its place. A label is over its place, or right of it. */
function drawBar(name, v, scale, size) {
  const { columns, lanes } = size, pos = x => `${(x / columns * 100).toFixed(2)}%`, em = y => `${y.toFixed(2)}em`;
  const ROW = 1.25, GAP = .3, BAR = 1.7, top = lanes * ROW + GAP, bottom = top + BAR;
  const put = (tag, style, ...kids) => { const e = el(tag, {}, ...kids); Object.assign(e.style, style); return e; };
  const fill = put('i', { width: `${(Math.min(v / scale.end, 1) * 100).toFixed(2)}%` });
  const marks = labels(scale, size).flatMap(m => {
    const up = m.row < lanes, y = up ? m.row * ROW : bottom + GAP + (m.row - lanes) * ROW, beside = m.x > m.at;
    const from = up ? y + (beside ? ROW / 2 : ROW - .1) : bottom, to = up ? top : y + (beside ? ROW / 2 : .15);
    const line = put('u', { left: pos(m.at), top: em(from), height: em(to - from), width: beside ? pos(m.x - m.at - .2) : '0' });
    line.className = `${up ? 'up' : 'down'}${beside ? ' beside' : ''}`;
    const text = put('span', { left: pos(m.x), top: em(y) }, m.name);
    text.title = `${m.name}: ${m.value}`;
    return [line, text];
  });
  const bar = put('div', { left: pos(place(0, 1, columns)), right: pos(columns - place(1, 1, columns)), top: em(top), height: em(BAR) }, fill, el('b', {}, fmt(v, 2)), el('span', {}, name));
  bar.className = 'bar';
  const whole = put('div', { height: em(bottom + GAP + lanes * ROW) }, marks, bar);
  whole.className = lanes === 2 ? 'wide' : 'narrow';
  return whole;
}
export function bar(name, v, scale) {
  const box = el('div', { className: 'marks' }, [WIDE, NARROW].map(size => drawBar(name, v, scale, size)));
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', `${name} ${fmt(v, 2)}. For comparison: ${labels(scale, WIDE).map(m => `${m.name} ${m.value}`).join(', ')}.`);
  return box;
}
