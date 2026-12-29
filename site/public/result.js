/* Shows one result: from the part after # (a QR code; nothing is sent) or after ?,
 * from a text report (read here, so its private lines are never sent),
 * or a saved one at /r/ID, or the list of a name at /u/NAME. It replaces the simple
 * page the server sent, which stays in browsers too old for modules. The texts in a
 * result come from outside, so they only ever go through el(), which sets them as text. */
import './speedsys-code.js';
import { el, lineChart } from './chart.js';
import { clean, codeIn, isReport, parse, textOf } from './report.js';
import { ASK_NAME, ASK_OLD, ASK_PRIVATE, NOTICE, OWNED, UNCHECKED, WAITING, fmt, savedOn, views } from './view.js';

const SpeedsysCode = self.SpeedsysCode;
const main = document.getElementById('main');
const card = (title, order, ...kids) => el('section', { className: `card o${order}` }, el('h2', {}, title), kids);
const view = views({
  el, card, lineChart,
  list: rows => el('dl', {}, rows.map(([k, ...v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
  bar(name, v, end) {
    const fill = el('i', {}); fill.style.width = `calc(${(v / end * 100).toFixed(2)}% - 4px)`;
    return el('div', {}, el('div', { className: 'bar' }, fill, el('b', {}, fmt(v, 2)), el('span', {}, name)), el('div', { className: 'ends' }, el('span', {}, '0'), el('span', {}, fmt(end))));
  },
});
const key = t => el('span', { className: 't-green' }, t);
function show(r, ...before) {
  const v = view.result(r);
  document.title = `${v.name} - SPEEDSYS results`;
  document.getElementById('version').textContent = `Ver ${r.version}`;
  main.replaceChildren(...[...before, el('h1', {}, v.name), el('p', { className: 'sub' }, v.line),
    v.warning && el('div', { className: 'note' }, el('p', {}, v.warning)),
    el('div', { className: 'screen' }, el('div', {}, v.left), el('div', {}, v.right))].filter(Boolean));
}

function message(title, text) {
  document.getElementById('version').textContent = '';
  document.title = 'SPEEDSYS results';
  main.replaceChildren(el('div', { className: 'card o1' }, el('h1', {}, title), el('p', {}, text), el('p', {}, el('a', { href: '/' }, 'Start page'))));
}

function link(id) {
  const address = `${location.origin}/r/${id}`, copy = el('button', { type: 'button' }, 'Copy the link');
  copy.onclick = async () => { try { await navigator.clipboard.writeText(address); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy it from the address bar'; } };
  return copy;
}

/* Asks who sent a result, or shows it. The first name given to a result stays. */
async function whoAmI() {
  try { const res = await fetch('/api/me'); if (res.ok) return await res.json(); } catch { /* as if there were no logins */ }
  return { in: false, name: null, logins: 0 };
}

function sender(id, { name, waiting, owned }, me) {
  /* A login works only over HTTPS */
  const to = (path, text) => el('a', { href: (isSecureContext ? '' : `https://${location.host}`) + path }, text);
  const login = !me.logins || me.name ? null : me.in ? el('p', { className: 'soft' }, to(`/me?to=/r/${id}`, 'Choose your name'), ' to claim it.')
    : el('p', { className: 'soft' }, to(`/login?to=/r/${id}`, 'Log in'), ' to claim it and to keep your name for you alone.');
  if (name) {
    const mine = !owned && me.name && me.name.toLowerCase() === name.toLowerCase();
    return el('div', { className: 'by' }, el('p', {}, 'Sent by ', el('a', { href: `/u/${encodeURIComponent(name)}` }, name), !owned && ' (not confirmed)'), mine && claim(id, me, '', false, 'This is mine'));
  }
  if (waiting) return el('div', { className: 'by' }, el('p', {}, WAITING), me.name ? claim(id, me, ASK_OLD, true, 'Claim it') : login);
  if (me.name) return el('div', { className: 'by' }, claim(id, me, 'Is it yours?', false, `Put it under ${me.name}`));
  const box = el('input', { id: 'name', maxLength: 30, autocomplete: 'nickname', spellcheck: false }), bad = el('p', { role: 'alert', className: 't-yellow' });
  try { box.value = localStorage.getItem('name') || ''; } catch { /* not allowed here */ }
  const button = el('button', { type: 'submit' }, 'Save the name');
  const form = el('form', {}, el('label', { htmlFor: 'name' }, isSecureContext ? ASK_NAME : ASK_PRIVATE),
    el('div', { className: 'ask' }, box, button), bad);
  form.onsubmit = async e => {
    e.preventDefault(); button.disabled = true; bad.textContent = '';
    try {
      const res = await fetch(`/api/results/${id}/name`, { method: 'POST', body: box.value }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      try { localStorage.setItem('name', box.value.trim()); } catch { /* not allowed here */ }
      all.replaceWith(sender(id, a, me));
    } catch (x) { bad.textContent = x instanceof TypeError ? 'The server can not be reached.' : x.message; button.disabled = false; }
  };
  const all = el('div', { className: 'by' }, form, login);
  return all;
}

/* Puts a result under the name of who is logged in; typed: also ask for the name given then */
function claim(id, me, ask, typed, label) {
  const box = typed && el('input', { id: 'name', maxLength: 30, spellcheck: false }), bad = el('p', { role: 'alert', className: 't-yellow' }), button = el('button', { type: 'submit' }, label);
  const form = el('form', {}, ask && el(typed ? 'label' : 'p', typed ? { htmlFor: 'name' } : {}, ask), el('div', { className: 'ask' }, box, button), bad);
  form.onsubmit = async e => {
    e.preventDefault(); button.disabled = true; bad.textContent = '';
    try {
      const res = await fetch(`/api/results/${id}/claim`, { method: 'POST', body: typed ? box.value : '' }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      form.closest('.by').replaceWith(sender(id, a, me));
    } catch (x) { bad.textContent = x instanceof TypeError ? 'The server can not be reached.' : x.message; button.disabled = false; }
  };
  return form;
}

async function person(text) {
  let page = 0, body;
  const more = el('button', { type: 'button' }, 'Show older ones');
  const load = async () => {
    more.disabled = true;
    const res = await fetch(`/api/names/${text}?page=${page}`), a = await res.json();
    if (!res.ok) { if (!page) message('Nothing found', a.error); return; }
    if (!page) {
      document.title = `${a.name} - SPEEDSYS results`;
      main.replaceChildren(el('h1', {}, `Results of ${a.name}`), el('p', { className: 'sub' }, a.owned ? OWNED : UNCHECKED),
        card('Results', 1, el('div', { className: 'scroll left' }, view.results([])), more));
      body = main.querySelector('tbody');
    }
    body.append(...view.rows(a.results));
    page++; more.hidden = !a.more; more.disabled = false;
  };
  const go = () => load().catch(() => page ? (more.disabled = false) : message('This does not work right now', 'The list could not be loaded. Try again later.'));
  more.onclick = go;
  go();
}

/* The code without the address in front and what an app may have added behind */
function bare(t) {
  t = t.replace(/\s+/g, '');
  return t.slice(Math.max(t.lastIndexOf('#'), t.indexOf('?')) + 1).split('&')[0];
}

function fromAddress(code) {
  let r;
  try { r = SpeedsysCode.decode(code); } catch (e) { message('This code can not be read', `${e.message}. Scan it again, or send the results again.`); return; }
  unsaved(code, r);
}
/* The same for a pasted code or report, but it throws if that can not be read */
function fromText(text) {
  const inside = isReport(text) ? codeIn(text) : bare(text);
  if (inside !== null) { SpeedsysCode.decode(inside); location.hash = bare(inside); return; }
  const kept = clean(text);
  history.pushState(null, '', '/#');
  unsaved(kept, parse(kept));
  scrollTo(0, 0);
}
function unsaved(code, r) {
  const button = el('button', { type: 'button', className: 'main' }, 'Submit'), text = el('p', { role: 'status' }, NOTICE);
  const bar = el('div', { className: 'card save' }, text, button);
  button.onclick = async () => {
    button.disabled = true; text.textContent = 'Sending...';
    try {
      const me = await whoAmI(), res = await fetch('/api/results', { method: 'POST', body: code }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      history.replaceState(null, '', `/r/${a.id}`);
      text.textContent = a.isNew ? 'Saved. This page is now public.' : 'These results were already saved.';
      button.replaceWith(link(a.id)); bar.append(sender(a.id, a, me));
    } catch (e) {
      text.textContent = `Not saved: ${e instanceof TypeError ? 'the server can not be reached.' : e.message}`;
      button.disabled = false; button.textContent = 'Try again';
    }
  };
  show(r, bar);
}

async function saved(id) {
  try {
    const res = await fetch(`/api/results/${encodeURIComponent(id)}`), a = await res.json();
    if (!res.ok) return message('Not found', a.error);
    const me = await whoAmI();
    show(isReport(a.code) ? parse(a.code) : SpeedsysCode.decode(a.code), el('div', { className: 'card save' },
      el('p', {}, savedOn(a)), link(a.id), sender(a.id, a, me)));
  } catch { message('This does not work right now', 'The result could not be loaded. Try again later.'); }
}

function home() {
  document.getElementById('version').textContent = '';
  document.title = 'SPEEDSYS results';
  const box = el('textarea', { rows: 5, id: 'code', spellcheck: false, autocomplete: 'off' }), bad = el('p', { role: 'alert' });
  const go = el('button', { type: 'button', className: 'main' }, 'Show the results');
  go.onclick = () => {
    try { fromText(box.value); } catch (e) { bad.textContent = `${e.message}.`; }
  };
  const file = el('input', { type: 'file', id: 'file', accept: '.txt,text/plain' }), wrong = el('p', { role: 'alert' });
  file.onchange = async () => {
    const f = file.files[0];
    wrong.textContent = '';
    if (f) try {
      if (f.size > 65536) throw new Error('This file is too long for a text report');
      const text = textOf(new Uint8Array(await f.arrayBuffer()));
      if (!isReport(text)) throw new Error('This is not a text report from SPEEDSYS. Its name ends in .TXT');
      fromText(text);
    } catch (e) { wrong.textContent = `${e.message}.`; }
    file.value = '';
  };
  const who = el('input', { id: 'who', maxLength: 30, spellcheck: false });
  const find = el('form', {}, el('p', {}, el('label', { htmlFor: 'who' }, 'All results sent under a name:')), el('div', { className: 'ask' }, who, el('button', { type: 'submit' }, 'Find')));
  find.onsubmit = e => { e.preventDefault(); if (who.value.trim()) location.href = `/u/${encodeURIComponent(who.value.trim())}`; };
  main.replaceChildren(el('h1', {}, 'Results from SPEEDSYS'),
    el('p', {}, 'SPEEDSYS is a benchmark for old PCs. It tests the processor, memory, cache and drives under DOS.'),
    el('div', { className: 'two home' },
      card('With a phone', 1, el('p', {}, 'Press ', key('Q'), ' in SPEEDSYS and scan the QR code. Your phone shows the results. They are only saved if you press Submit.')),
      card('With a network card', 2, el('p', {}, 'Load the packet driver and press ', key('W'), ' in SPEEDSYS. It sends the results here, where they are public. The IP address is saved too, but not shown to others.')),
      card('With a text report', 3, el('p', {}, el('label', { htmlFor: 'file' }, 'Choose the .TXT file that ', key('R'), ' in SPEEDSYS wrote, from 4.78 or newer. You see it here first. Serial numbers, names and comments in it are not sent.')), file, wrong),
      card('By name', 4, find),
      card('With the code', 3, el('p', {}, el('label', { htmlFor: 'code' }, 'Paste the code or the whole address:')), box, bad, go)));
}

function start() {
  const at = /^\/([ru])\/([^/]+)$/.exec(location.pathname);
  if (at) (at[1] === 'r' ? saved : person)(at[2]); else if (location.hash.length > 1) fromAddress(bare(location.hash));
  else if (location.search.length > 100) fromAddress(bare(location.search)); else home();
}
addEventListener('hashchange', start);
main.replaceChildren();
main.className = '';   /* no longer the simple page, which style.css hides at first */
start();
