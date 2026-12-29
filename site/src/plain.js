/* The simple pages, for browsers from about 1995 on: tables, forms and colours as
 * HTML 3.2 has them, no script, no style sheet needed, nothing beyond ASCII. They
 * work over plain HTTP. Newer browsers run result.js, which replaces <main>. */
import { ASK_NAME, ASK_OLD, ASK_PRIVATE, NOTICE, OWNED, UNCHECKED, WAITING, day, fmt, savedOn, sentWith, views } from '../public/view.js';

/* Finished HTML; everything else is text and gets escaped */
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = s => String(s).replace(/[&<>"']|[^\x20-\x7e]/gu, c => `&#${c.codePointAt(0)};`);
const put = kids => kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false).map(k => k instanceof Html ? k.s : esc(k)).join('');
const COLOR = { 't-red': '#ff6060', 't-magenta': '#ff55ff', 't-dgreen': '#00b400', 't-green': '#55ff55', 't-blue': '#7c7cff', 't-brown': '#cc7a1e', 't-yellow': '#ffff55', 't-gray': '#aaaaaa', flag: '#ffff55' };

/* Only the tags old browsers know; of the properties only href and colours matter */
function el(tag, props, ...kids) {
  const s = put(kids), color = COLOR[props.className];
  if (color) return new Html(`<font color="${color}">${props.className === 'flag' ? ` (${s})` : s}</font>`);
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
function lineChart({ x, unit, max, series }) {
  const n = Math.min(x.length, 11), at = Array.from({ length: n }, (_, i) => Math.round(i * (x.length - 1) / (n - 1 || 1)));
  return new Html(`<br>${el('table', {}, el('tr', {}, el('th', {}, unit), series.map(s => el('th', {}, s.name))),
    at.map(i => el('tr', {}, el('td', {}, x[i]), series.map(s => el('td', {}, fmt(s.points[i], max < 100 ? 2 : 0))))))}<br>\n`);
}
const bar = (name, v, end) => {
  const w = Math.max(1, Math.round(v / end * 300));
  return new Html(`${esc(name)}: ${fmt(v, 2)}<br>\n<table border="1" cellpadding="0" cellspacing="0"><tr><td width="${w}" bgcolor="#5555ff">&nbsp;</td><td width="${Math.max(1, 300 - w)}">&nbsp;</td></tr></table>\n0 to ${fmt(end)}<br>\n`);
};
const view = views({ el, card, list, lineChart, bar });

/* script: false for pages that are the same in every browser, or the name of theirs */
function page(title, body, status = 200, script = true) {
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Type" content="text/html; charset=utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#000000">
<title>${esc(title)}</title><link rel="icon" href="data:,">
<link rel="stylesheet" href="/style.css" media="only screen and (min-width: 1px)">
${script ? `<script type="module" src="/${script === true ? 'result' : script}.js"></script>` : ''}</head>
<body bgcolor="#000000" text="#ffffff" link="#55ffff" vlink="#55ffff" alink="#ffff55">
<header class="top"><a href="/">SPEEDSYS results</a> <a href="/me">My results</a> <span id="version"></span></header>
<main id="main"${script === true ? ' class="plain"' : ''}>
${body}
</main></body></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
const TITLE = 'SPEEDSYS results';

export const message = (title, text, status) => page(TITLE, `<h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Start page</a></p>`, status);

function result(r, before) {
  const v = view.result(r);
  return page(`${v.name} - ${TITLE}`, `${before}<h1>${esc(v.name)}</h1>\n<p>${esc(v.line)}</p>\n${v.warning ? `<p><font color="#ffff55">${esc(v.warning)}</font></p>\n` : ''}${put([v.left[0], v.left[1], v.right, v.left.slice(2)])}`);
}
export const unsaved = (code, r) => result(r, `<form method="post" action="/save"><p>${esc(NOTICE)}</p>
<input type="hidden" name="code" value="${esc(code)}"><input type="submit" value="Submit"></form>\n`);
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
export const saved = (a, r, isSecure, me) => result(r, `<p>${esc(savedOn(a))}</p>\n${sender(a, isSecure, me)}`);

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
  const rows = (r, first) => `<div class="scroll left"><table><thead><tr>${first ? '<th></th>' : ''}<th>Processor</th><th>Drive</th><th>Saved</th><th>Sent with</th></tr></thead><tbody>${r.map(x =>
    `<tr>${first ? `<td>${first(x)}</td>` : ''}<td><a href="/r/${x.id}">${esc(x.cpu || 'Unknown processor')}</a></td><td>${esc(x.drive || '-')}</td><td>${esc(day(x.created))}</td><td>${esc(sentWith(x))}</td></tr>`).join('\n')}</tbody></table></div>`;
  return page(`My results - ${TITLE}`, `<div class="stack"><div><h1>Results of ${esc(a.name)}</h1>
<p>Everybody can see them at <a href="/u/${encodeURIComponent(a.name)}">/u/${esc(a.name)}</a>.</p></div>
${list.open.length ? box('Are these yours?', `<p>They were sent under your name without a login.</p>${rows(list.open, x => `<form method="post" action="/claim">${field('id', x.id)}${field('to', '/me')}<button>This is mine</button></form>`)}`) : ''}
${box('Your results', list.results.length ? rows(list.results) + `<p>${n ? `<a href="/me?page=${n - 1}">Newer</a> ` : ''}${list.more ? `<a href="/me?page=${n + 1}">Older</a>` : ''}</p>`
    : '<p>None yet. Results you submit now get your name at once. To claim one that is saved already, open its page.</p>')}
${out}${a.own ? `<details><summary>Change my password</summary>${passwords('/me', a.name)}</details>` : ''}<details><summary>Delete my login</summary><p>Your name disappears from your results, and others can use it. The results stay public. This can not be undone.</p>
<form method="post" action="/forget"><button>Delete it for good</button></form></details></div>`, 200, a.own ? 'password' : false);
}

export function person(a, n) {
  const to = p => `/u/${encodeURIComponent(a.name)}?page=${p}`;
  return page(`${a.name} - ${TITLE}`, `<h1>Results of ${esc(a.name)}</h1>\n<p>${esc(a.owned ? OWNED : UNCHECKED)}</p>\n${view.results(view.rows(a.results))}
<p>${n ? `<a href="${to(n - 1)}">Newer</a> ` : ''}${a.more ? `<a href="${to(n + 1)}">Older</a>` : ''}</p>`);
}

export const home = () => page(TITLE, `<h1>Results from SPEEDSYS</h1>
<p>SPEEDSYS is a benchmark for old PCs. It tests the processor, memory, cache and drives under DOS.</p>
<ul><li>With a phone: press Q in SPEEDSYS and scan the QR code. The phone needs JavaScript.
<li>With a network card: load the packet driver and press W in SPEEDSYS. The results are public. The IP address is saved too, but not shown to others.</ul>
<form method="post" action="/show"><p>With the code, or the whole address:<br>
<textarea name="code" rows="6" cols="50"></textarea><br><input type="submit" value="Show the results"></p></form>
<form method="post" action="/show" enctype="multipart/form-data"><p>With a text report of SPEEDSYS 4.78 or newer, for example SSTREP00.TXT:<br>
<input type="file" name="report"> <input type="submit" value="Show the report"><br>
Serial numbers, names and comments in it are not saved.</p></form>
<form method="get" action="/find"><p>All results sent under a name:<br>
<input type="text" name="name" size="30" maxlength="30"> <input type="submit" value="Find"></p></form>`);
