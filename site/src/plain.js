/* The simple pages, for browsers from about 1995 on: tables, forms and colours as
 * HTML 3.2 has them, no script, no style sheet needed, nothing beyond ASCII. They
 * work over plain HTTP. Newer browsers run result.js, which replaces <main>. */
import { FOUND, NUMBERS, ORDERS, TEXTS, VGA, fieldsOf } from './search.js';
import { WIDE, labels } from '../public/marks.js';
import { ASK_EMULATED, suspected } from '../public/emulator.js';
import { ABOUT, CHANGES, PROGRAM, RELEASES } from '../public/download.js';
import { HOW, INTEGRATED, PARTS, WITH, withIt, address as onWeb, search as findOn, textFor } from '../public/links.js';
import { ASK_NAME, ASK_OLD, ASK_PRIVATE, DELETE, NOTICE, OWNED, UNCHECKED, WAITING, boardCode, day, fmt, savedOn, sentWith, views } from '../public/view.js';

/* Finished HTML; everything else is text and gets escaped */
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = s => String(s).replace(/[&<>"']|[^\x20-\x7e]/gu, c => `&#${c.codePointAt(0)};`);
const put = kids => kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false).map(k => k instanceof Html ? k.s : esc(k)).join('');
const COLOR = { 't-red': '#ff6060', 't-magenta': '#ff55ff', 't-dgreen': '#00b400', 't-green': '#55ff55', 't-blue': '#7c7cff', 't-brown': '#cc7a1e', 't-yellow': '#ffff55', 't-gray': '#aaaaaa', flag: '#ffff55' };

/* Only the tags old browsers know; of the properties only href and colours matter */
function el(tag, props, ...kids) {
  const s = put(kids), color = COLOR[props.className];
  if (color) return new Html(`<font color="${color}">${props.className === 'flag' ? s.endsWith(')') ? ` ${s}` : ` (${s})` : s}</font>`);
  if (tag === 'table') return new Html(`<table border="0" cellpadding="2" cellspacing="0">${s}</table>\n`);
  if (tag === 'tr') return new Html(`<tr>${s}</tr>\n`);
  if (tag === 'th' || tag === 'td') return new Html(`<${tag} align="left">${s}&nbsp;&nbsp;</${tag}>`);
  if (tag === 'a') return new Html(`<a href="${esc(props.href)}">${s}</a>`);
  if (['h1', 'h2', 'h3', 'p', 'b'].includes(tag)) return new Html(`<${tag}>${s}</${tag}>\n`);
  return new Html(s);
}
const card = (title, order, ...kids) => new Html(`<hr>\n<h2><font color="#55ffff">${esc(title)}</font></h2>\n${put(kids)}\n`);
const list = rows => el('table', {}, rows.map(([k, ...v]) => el('tr', {}, el('td', {}, k), el('td', {}, ': ', v))));
/* The numbers of a graph, at most 11 lines of them */
function lineChart({ x, unit, max, series, table = true }) {
  if (!table) return '';   /* they are on the page anyway */
  const n = Math.min(x.length, 11), at = Array.from({ length: n }, (_, i) => Math.round(i * (x.length - 1) / (n - 1 || 1)));
  return new Html(`<br>${el('table', {}, el('tr', {}, el('th', {}, unit), series.map(s => el('th', {}, s.name))),
    at.map(i => el('tr', {}, el('td', {}, x[i]), series.map(s => el('td', {}, fmt(s.points[i], max < 100 ? 2 : 0))))))}<br>\n`);
}
/* A bar with its graduations, drawn with letters */
function bar(name, v, scale) {
  const n = WIDE.columns, all = labels(scale, WIDE).map(m => ({ ...m, at: Math.min(Math.floor(m.at), n - 1), x: Math.floor(m.x) }));
  const rows = [0, 1, 2, 3].map(r => {
    const line = Array(n + 2).fill(' ');
    for (const m of all) if (r < 2 ? m.row < r : m.row > r && m.row > 1) line[m.at] = '|';
    for (const m of all) if (m.row === r) { if (m.x > m.at) line[m.at] = '+'; [...m.name].forEach((c, i) => { line[m.x + i] = c; }); }
    return line.join('').trimEnd();
  });
  const lines = up => { const line = Array(n).fill(' '); for (const m of all) if (m.row < 2 === up) line[m.at] = '|'; return line.join('').trimEnd(); };
  const fill = Math.max(1, Math.min(n - 2, Math.round(v / scale.end * (n - 2))));
  return new Html(`${esc(name)}: ${fmt(v, 2)}\n<pre>${[rows[0], rows[1], lines(true), `[${'#'.repeat(fill)}${'.'.repeat(n - 2 - fill)}]`, lines(false), rows[2], rows[3]].map(esc).join('\n')}</pre>\n`);
}
const view = views({ el, card, list, lineChart, bar });

/* script: false for pages that are the same in every browser, or the name of theirs */
function page(title, body, status = 200, script = true, head = '') {
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Type" content="text/html; charset=utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#000000">
<title>${esc(title)}</title>${head}<link rel="icon" href="data:,">
<link rel="stylesheet" href="/style.css" media="only screen and (min-width: 1px)">
${script ? `<script type="module" src="/${script === true ? 'result' : script}.js"></script>` : ''}</head>
<body bgcolor="#000000" text="#ffffff" link="#55ffff" vlink="#55ffff" alink="#ffff55">
<header class="top"><a href="/">SPEEDSYS results</a> <a href="/search">Search</a> <a href="/charts">Charts</a> <a href="/me">My results</a> <span id="version"></span></header>
<main id="main"${script === true ? ' class="plain"' : ''}>
${body}
</main></body></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
const TITLE = 'SPEEDSYS results';

export const message = (title, text, status) => page(TITLE, `<h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Start page</a></p>`, status);

function result(r, before, head = '', after = '') {
  const v = view.result(r);
  return page(`${v.name} - ${TITLE}`, `${before}<h1>${esc(v.name)}</h1>\n<p>${esc(v.line)}</p>\n${v.warning ? `<p><font color="#ffff55">${esc(v.warning)}</font></p>\n` : ''}${put([v.left[0], v.left[1], v.right, v.left.slice(2)])}${after}`, 200, true, head);
}
export const unsaved = (code, r) => result(r, `<form method="post" action="/save"><p>${esc(NOTICE)}</p>
<input type="hidden" name="code" value="${esc(code)}">${suspected(r) ? `<p>${check(false)}</p>` : ''}<input type="submit" value="Submit"></form>\n`);
const check = on => `<input type="checkbox" name="emulated" value="1"${on ? ' checked' : ''}> ${esc(ASK_EMULATED)}`;
const field = (n, value) => `<input type="hidden" name="${n}" value="${esc(value)}">`;
const input = '<input type="text" name="name" size="30" maxlength="30">';
const button = label => `<input type="submit" value="${esc(label)}">`;

/* Who sent a result, or how to say so */
function sender(a, isSecure, me) {
  const claim = (ask, kid, label) => `<form method="post" action="/claim">${ask ? `<p>${esc(ask)}</p>` : ''}${field('id', a.id)}${kid} ${button(label)}</form>\n`;
  const login = isSecure && !me ? `<p><a href="/login?to=/r/${esc(a.id)}">Log in</a> to claim it.</p>\n` : isSecure && !me.name ? '<p><a href="/me">Choose your name</a> to claim it.</p>\n' : '';
  if (a.name) return `<p>Sent by <a href="/u/${encodeURIComponent(a.name)}">${esc(a.name)}</a>${a.owned ? '' : ' (not confirmed)'}</p>\n` +
    (!a.owned && me && me.name && me.name_key === a.name.toLowerCase() ? claim('', '', 'This is mine') : '');
  if (a.waiting) return `<p>${esc(WAITING)}</p>\n` + (me && me.name ? claim(ASK_OLD, input, 'Claim it') : login);
  if (me && me.name) return claim('Is it yours?', '', `Put it under ${me.name}`);
  return `<form method="post" action="/name"><p>${esc(isSecure ? ASK_NAME : ASK_PRIVATE)}</p>${field('id', a.id)}\n${input} ${button('Save the name')}</form>\n${login}`;
}
/* The links to The Retro Web; for the owner also the forms to set them */
function parts(a) {
  if (!a.parts.length) return '';
  const form = (p, more) => `<form method="post" action="/link">${field('id', a.id)}${field('part', p.part)}${more}</form>`, to = path => path === INTEGRATED ? esc(textFor(path)) : `<a href="${esc(onWeb(path))}">${esc(textFor(path))}</a>`;
  return `<h2>Parts on The Retro Web</h2>\n${a.mine ? `<p>${esc(HOW)}</p>\n` : ''}<table border="0" cellpadding="2" cellspacing="0">${a.parts.map(p => `<tr><td align="left" valign="top">${esc(PARTS[p.part].name)}&nbsp;&nbsp;</td><td align="left">${p.path ? `${to(p.path)}${p.path === INTEGRATED ? '' : ` - <a href="${esc(withIt(p.path))}">${WITH}</a>`}` + (a.mine ? form(p, field('do', 'remove') + button('Remove')) : '')
    : `${esc(p.text || 'Unknown')}${p.offers.length ? `<br>Is it one of these?${p.offers.map(x => form(p, `${to(x.path)}${x.why ? ` (${esc(x.why)})` : ''} ${x.path === INTEGRATED ? field('do', 'integrated') : field('link', onWeb(x.path))}${button('Yes')}`)).join('')}${form(p, field('do', 'no') + button('None of these'))}` : ''}${form(p, `${p.find ? `<a href="${esc(findOn(p))}">Find it</a> ` : ''}<input type="text" name="link" size="40" maxlength="300"> ${button('Add link')}`)}${PARTS[p.part].onBoard ? form(p, field('do', 'integrated') + button('Integrated')) : ''}`}</td></tr>`).join('\n')}</table>\n`;
}
/* For the owner. Browsers without <details> show all of it at once */
const discard = (id, title) => `<details class="discard"><summary>${title}</summary><p>${esc(DELETE)}</p><form method="post" action="/delete">${field('id', id)}${field('sure', '1')}${button('Delete')}</form></details>\n`;
/* With the picture that chats and message boards show for a link */
export function saved(a, r, isSecure, me, host) {
  const address = `https://${host}/r/${a.id}`, meta = (k, v) => `<meta property="og:${k}" content="${esc(v)}">`, v = view.result(Object.assign(r, { parts: a.parts }));
  return result(r, '', [meta('title', `${v.name} - ${TITLE}`), meta('description', v.line), meta('url', address), meta('image', `${address}.png`), meta('image:width', 640), meta('image:height', 480), '<meta name="twitter:card" content="summary_large_image">'].join(''),
    `<hr><p>${esc(savedOn(a))}</p>\n${sender(a, isSecure, me)}\n${parts(a)}<p>To post it on a message board, copy one of these. The first shows <a href="/r/${a.id}.png">the whole screen</a>, the second <a href="/r/${a.id}-small.png">a banner</a>.</p>\n<pre>${esc(boardCode(address, '.png'))}\n${esc(boardCode(address, '-small.png'))}</pre>\n${a.mine ? discard(a.id, 'Delete this result') : ''}`);
}

/* The pages about a login, the same in every browser. They only exist over HTTPS. */
const passwords = (to, name = '') => `<div id="password" data-to="${esc(to)}" data-name="${esc(name)}"><p>This needs JavaScript and a newer browser.</p></div>`;
const box = (title, body) => `<section class="card"><h2>${esc(title)}</h2>\n${body}</section>\n`;
export function login(all, to) {
  return page(`Log in - ${TITLE}`, `<div class="stack"><div><h1>Log in</h1>
<p>A login keeps your name for you alone, and you can claim results you sent before.</p></div>
${box('With a name and a password', passwords(to))}
${all.length ? box('With an account you have', all.map(p => `<p><a class="button" href="/login/${p.id}?to=${esc(encodeURIComponent(to))}">${esc(p.label)}</a></p>`).join('\n') +
    '<p class="soft">This site keeps only the number they have for your account: no e-mail address, no real name, no password.</p>') : ''}
<p class="soft">A cookie keeps you logged in for 90 days.</p></div>`, 200, 'password');
}
export function me(a, to, list, n) {
  const out = '<form method="post" action="/logout"><button>Log out</button></form>';
  if (!a.name) return page(`Your name - ${TITLE}`, `<div class="stack"><h1>You are logged in</h1>
${box('Your name', `<form method="post" action="/me"><p><label for="name">Choose the name for your results. It is public, only you can use it, and it can not be changed.</label></p>
${field('to', to)}<div class="ask"><input type="text" id="name" name="name" maxlength="30" required autocomplete="nickname"><button>Save the name</button></div></form>`)}${out}</div>`, 200, false);
  const rows = (r, first, last) => `<div class="scroll left"><table><thead><tr>${first ? '<th></th>' : ''}<th>Processor</th><th>Drive</th><th>Saved</th><th>Sent with</th>${last ? '<th></th>' : ''}</tr></thead><tbody>${r.map(x =>
    `<tr>${first ? `<td>${first(x)}</td>` : ''}<td><a href="/r/${x.id}">${esc(x.cpu || 'Unknown processor')}</a>${marked(x)}</td><td>${esc(x.drive || '-')}</td><td>${esc(day(x.created))}</td><td>${esc(sentWith(x))}</td>${last ? `<td>${last(x)}</td>` : ''}</tr>`).join('\n')}</tbody></table></div>`;
  return page(`My results - ${TITLE}`, `<div class="stack"><div><h1>Results of ${esc(a.name)}</h1>
<p>Everybody can see them at <a href="/u/${encodeURIComponent(a.name)}">/u/${esc(a.name)}</a>.</p></div>
${list.open.length ? box('Are these yours?', `<p>They were sent under your name without a login.</p>${rows(list.open, x => `<form method="post" action="/claim">${field('id', x.id)}${field('to', '/me')}<button>This is mine</button></form>`)}`) : ''}
${box('Your results', list.results.length ? rows(list.results, null, x => discard(x.id, 'Delete')) + `<p>${n ? `<a href="/me?page=${n - 1}">Newer</a> ` : ''}${list.more ? `<a href="/me?page=${n + 1}">Older</a>` : ''}</p>`
    : '<p>None yet. Results you submit now get your name at once. To claim one that is saved already, open its page.</p>')}
${out}${a.own ? `<details><summary>Change my password</summary>${passwords('/me', a.name)}</details>` : ''}<details><summary>Delete my login</summary><p>Your name disappears from your results, and others can use it. The results stay public. This can not be undone.</p>
<form method="post" action="/forget"><button>Delete it for good</button></form></details></div>`, 200, a.own ? 'password' : false);
}

export function person(a, n) {
  const to = p => `/u/${encodeURIComponent(a.name)}?page=${p}`;
  return page(`${a.name} - ${TITLE}`, `<h1>Results of ${esc(a.name)}</h1>\n<p>${esc(a.owned ? OWNED : UNCHECKED)}</p>\n${view.results(view.rows(a.results))}
<p>${n ? `<a href="${to(n - 1)}">Newer</a> ` : ''}${a.more ? `<a href="${to(n + 1)}">Older</a>` : ''}</p>`);
}

const marked = r => r.tag ? `<br><font class="t-yellow" color="#ffff55">${esc(r.tag)}</font>` : '';

/* The same in every browser, like the pages about a login */
const query = o => esc(new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString());
const number = (k, v) => v === null ? '-' : esc(fmt(v, NUMBERS[k].digits));
const option = (value, name, now) => `<option value="${esc(value)}"${value === now ? ' selected' : ''}>${esc(name)}</option>`;
/* Other names for the search page; the other pages have those of SPEEDSYS */
const NAMED = { cpu_index: 'Processor Benchmark', memory: 'Memory', disk_index: 'Storage Benchmark', disk_read: 'Linear Read', disk_buffer: 'Buffered Read', disk_access: 'Random Access', storage: 'Storage Controller', drive: 'Storage', video: 'Video Card' };
/* Numbers in the style of the first language that the browser asks for, always with the digits 0 to 9 */
function style(languages) {
  const first = (languages || '').split(',')[0].split(';')[0].trim(); let region = 'en-US';
  try { if (Intl.NumberFormat.supportedLocalesOf(first).length) region = first; } catch { /* not a language */ }
  /* Old fonts don't have the narrow space */
  return (v, n = 0) => v.toLocaleString(region, { minimumFractionDigits: n, maximumFractionDigits: n, numberingSystem: 'latn' }).replace(/\u202f/g, '\u00a0');
}
const VIEWS = { storage: 'Search with Storage', vga: 'Search with VGA' };
export function search(a) {
  const written = style(a.language), view = a.view || 'storage', orders = ORDERS[view], vga = view === 'vga', name = k => NAMED[k] || orders[k].name;
  const words = (k, label) => `<p class="field"><label for="${k}">${esc(label)}</label> <input type="text" id="${k}" name="${k}" value="${esc(a.asked[k])}" size="30" maxlength="200"${a.known[k] ? ` list="${k}s"` : ''}></p>` +
    (a.known[k] ? `<datalist id="${k}s">${a.known[k].map(v => `<option value="${esc(v)}">`).join('')}</datalist>` : '');
  const first = ['cpu_index', 'memory'], shown = vga ? Object.keys(VGA) : ['disk_index'];
  /* Linear read has no column, and is only offered as the order when a link from the charts asked for it */
  if (a.by && a.by !== 'disk_read' && ![...first, ...shown].includes(a.by)) shown.push(a.by);
  /* The clock at the end of a processor's name has its own column; the number of cores is left out */
  const split = name => { const s = (name || '').replace(/\b(?:DUAL|QUAD) CORE /i, ''), m = /^(.*\S) +(\d+) ?MHz$/i.exec(s); return m ? [m[1], m[2]] : [s, '']; };
  /* Decimals only where a number has less than three digits without them */
  const decimals = v => v > 0 ? Math.max(0, 2 - Math.floor(Math.log10(+v.toPrecision(3)))) : 0;
  const exact = v => { const n = decimals(v); return v === null || v === undefined ? '-' : esc(written(v, n)); };
  /* A bus clock, such as PCI ~33.4; the unit is in the heading */
  const clock = s => (s || '').replace(/ MHz$/, '').replace(/\d+(?:\.(\d+))?/, (v, part) => written(+v, part ? part.length : 0));
  /* Long names are cut; the whole one shows up under the mouse */
  const cut = (s, most, at) => s && s.length > most ? `<td title="${esc(s)}">${esc(s.slice(0, at).trim())}</td>` : `<td>${esc(s || '-')}</td>`;
  /* A video card's at the last space in columns 40 to 50 */
  const card = s => { const at = (s || '').lastIndexOf(' ', 49); return cut(s, 50, at >= 39 ? at : 50); };
  /* A drive's or controller's with more than 32 characters at the first space after 24, or at 32 */
  const short = s => { const at = (s || '').indexOf(' ', 24); return cut(s, 32, at >= 0 && at < 32 ? at : 32); };
  const size = kb => { const mb = kb / 1024; return kb === null || kb === undefined ? '-' : esc(written(mb, mb % 1 ? mb * 2 % 1 ? 2 : 1 : 0)); };
  const own = r => vga ? `${card(r.video)}<td align="right">${size(r.vga_kb)}</td>` : `${short(r.storage)}${short(r.disk)}<td>${esc(r.transfer || '')}</td>`;
  const value = (r, k) => exact(VGA[k] && r[k] ? r[k] / 1024 : r[k]);
  /* In two lines, so that the heading doesn't make a column wider than its numbers */
  const head = k => VGA[k] ? `${VGA[k].name.replace(/ ?Mode ?/, '')}<br>${VGA[k].unit}` : esc(name(k) + (orders[k].unit ? `${NAMED[k] ? '' : ','} ${orders[k].unit}` : '')).replace(' ', '<br>');
  const heads = all => all.map(k => `<th align="right">${head(k)}</th>`).join(''), values = (r, all) => all.map(k => `<td align="right">${value(r, k)}</td>`).join('');
  /* The same search on the other screen */
  const other = v => query({ view: v === 'vga' ? v : '', ...Object.fromEntries(['q', ...fieldsOf(v, {})].map(k => [k, a.asked[k]])), sort: a.by && ORDERS[v][a.by] ? a.by : '', checked: a.checked ? '1' : '', emulated: a.emulated });
  const rows = a.results.map(r => [r, ...split(r.title)]).map(([r, title, mhz]) => `<tr><td><a href="/r/${r.id}">${esc(title || 'Unknown processor')}</a>${marked(r)}</td><td align="right">${mhz}</td><td align="right">${esc(clock(r.fsb))}</td>${values(r, first)}<td>${esc(r.chipset || '-').replace(/,(?=\S)/g, ',<wbr>')}</td><td>${esc(clock(r.bus))}</td>${own(r)}${values(r, shown)}<td>${esc(day(r.created))}</td></tr>`).join('\n');
  return page(`Search - ${TITLE}`, `<div class="stack full"><div><h1>Search the results</h1>
<p class="tabs">${Object.entries(VIEWS).map(([v, text]) => v === view ? `<b>${text}</b>` : `<a href="/search${other(v) && `?${other(v)}`}">${text}</a>`).join(' ')}</p></div>
${box('Find', `<form method="get" action="/search" class="finder${vga ? ' vga' : ''}">${vga ? field('view', 'vga') : ''}${fieldsOf(view, a.asked).map(k => words(k, NAMED[k] || TEXTS[k])).join('\n')}
${words('q', 'Any words, or a Retro Web address')}
<p class="field"><label for="sort">Order</label> <select id="sort" name="sort">${option('', 'Newest first', a.by)}${Object.entries(orders).filter(([k]) => k !== 'disk_read' || a.by === k).map(([k, v]) => option(k, `${name(k)}, ${v.lower ? 'shortest' : 'fastest'} first`, a.by)).join('')}</select></p>
<p class="field"><button class="main">Search</button></p></form>`)}
${box(`${a.count > FOUND ? `The ${FOUND} ${a.by ? orders[a.by].lower ? 'shortest' : 'fastest' : 'newest'} of ${written(a.count)} results` : a.count === 1 ? '1 result' : `${written(a.count)} results`}${a.emulated === 'no' ? ', without emulated ones' : ''}`, rows ? `<div class="scroll left found${vga ? ' vga' : ''}"><table><thead><tr><th>Processor</th><th align="right">CPU<br>MHz</th><th align="right">FSB<br>MHz</th>${heads(first)}<th>Chipset</th><th>Bus MHz</th>${vga ? '<th>Video Card</th><th align="right">VGA<br>MB</th>' : `<th>${NAMED.storage.replace(' ', '<br>')}</th><th>${NAMED.drive}</th><th>Estimated<br>Transfer</th>`}${heads(shown)}<th>Reported</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p>Nothing was found. Try fewer or shorter words, for example only 82C495.</p>')}</div>`, 200, false);
}

export function charts(a) {
  const m = NUMBERS[a.by], top = Math.max(1e-9, ...a.rows.map(r => r.high)), part = v => (v / top * 100).toFixed(1);
  const pick = (all, key, now) => Object.entries(all).map(([k, v]) => { const name = v.name || v; return k === now ? `<b class="t-yellow">${esc(name)}</b>` : `<a href="/charts?${query({ what: a.what, by: a.by, emulated: a.emulated ? '1' : '', [key]: k })}">${esc(name)}</a>`; }).join(' | ');
  return page(`Charts - ${TITLE}`, `<div class="stack"><div><h1>${esc(m.name)} by ${esc(TEXTS[a.what].toLowerCase())}</h1>
<p>Compare: ${pick(TEXTS, 'what', a.what)}<br>By: ${pick(NUMBERS, 'by', a.by)}</p>
<p>${a.emulated ? 'Emulated and possibly emulated results are included.' : 'Emulated and possibly emulated results are left out.'} <a href="/charts?${query({ what: a.what, by: a.by, emulated: a.emulated ? '' : '1' })}">${a.emulated ? 'Leave them out' : 'Include them'}</a></p></div>
${box(`Average${m.unit ? ` in ${m.unit}` : ''}${m.lower ? ', less is better' : ''}`, a.rows.length ? `<div class="scroll left"><table class="ranks"><thead><tr><th>${esc(TEXTS[a.what])}</th><th>Average</th><th></th><th>Results</th></tr></thead><tbody>${a.rows.map(r =>
    `<tr><td><a href="/search?${query({ view: a.what === 'video' && ORDERS.vga[a.by] ? 'vga' : '', [a.what]: r.name, sort: a.by, emulated: a.emulated ? '' : 'no' })}">${esc(r.name)}</a></td><td align="right">${number(a.by, r.mean)}</td><td><svg width="100%" height="16"><title>${number(a.by, r.low)} to ${number(a.by, r.high)}</title><rect y="2" height="12" width="${part(r.mean)}%" fill="#5555ff"/>${r.n > 1 ? `<line x1="${part(r.low)}%" x2="${part(r.high)}%" y1="8" y2="8" stroke="#ffffff"/>` : ''}</svg></td><td align="right">${fmt(r.n)}</td></tr>`).join('\n')}</tbody></table></div>
<p class="soft">The white line goes from the slowest to the fastest result. Tests under Windows or in V86 mode are left out.</p>` : '<p>There are no results for this yet.</p>')}</div>`, 200, false);
}

export const home = () => page(TITLE, `<h1>Results from SPEEDSYS</h1>
<p>SPEEDSYS is a benchmark for old PCs. It tests the processor, memory, cache and drives under DOS.</p>
<p><a href="${PROGRAM.file}"><b>Download SPEEDSYS ${PROGRAM.version}</b></a> (SPEEDSYS.EXE, ${PROGRAM.kb} KB)<br>
Last updated ${PROGRAM.date}<br>
${ABOUT.map(([text, href]) => `<a href="${href}">${text}</a>`).join(' | ')}<br>
SPEEDSYS ${PROGRAM.version} is still in beta. <a href="#releases">Release notes</a></p>
<form method="get" action="/search"><p>All results with a processor, chipset, drive or controller:<br>
<input type="text" name="q" size="30" maxlength="200"> <input type="submit" value="Search"></p></form>
<form method="get" action="/find"><p>All results sent under a name:<br>
<input type="text" name="name" size="30" maxlength="30"> <input type="submit" value="Find"></p></form>
<ul><li>With a phone: press Q in SPEEDSYS and scan the QR code. The phone needs JavaScript.
</ul>
<form method="post" action="/show" enctype="multipart/form-data"><p>With a text report of SPEEDSYS 4.78 or newer, for example SSTREP00.TXT:<br>
<input type="file" name="report"> <input type="submit" value="Show the report"><br>
Serial numbers, names and comments in it are not saved.</p></form>
<h2><a name="releases">Release history of SPEEDSYS ${PROGRAM.version}</a></h2>
${RELEASES.map(([date, changes]) => `<h3>${date}</h3>\n<ul>${changes.map(t => `<li>${esc(t)}`).join('\n')}\n</ul>`).join('\n')}
<p><a href="${CHANGES}">All changes since 4.79</a></p>`);
