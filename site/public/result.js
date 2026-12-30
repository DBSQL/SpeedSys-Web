/* Shows one result: from the part after # (a QR code; nothing is sent) or after ?,
 * from a text report or a picture of the screen (read here, so only their values are sent),
 * or a saved one at /r/ID, or the list of a name at /u/NAME. It replaces the simple
 * page the server sent, which stays in browsers too old for modules. The texts in a
 * result come from outside, so they only ever go through el(), which sets them as text. */
import './speedsys-code.js';
import { bar, el, lineChart } from './chart.js';
import { compare } from './compare.js';
import { ASK_EMULATED, judged } from './emulator.js';
import { fromColors, fromPicture, isPcx, unpack } from './pcx.js';
import { screen } from './screen.js';
import { report } from './text.js';
import { clean, codeIn, isReport, parse, textOf, trouble } from './report.js';
import { ASK_NAME, ASK_OLD, ASK_PRIVATE, NOTICE, OWNED, UNCHECKED, WAITING, boardCode, fmt, savedOn, views } from './view.js';

const SpeedsysCode = self.SpeedsysCode;
const main = document.getElementById('main');
const card = (title, order, ...kids) => el('section', { className: `card o${order}` }, el('h2', {}, title), kids);
const view = views({
  el, card, lineChart,
  list: rows => el('dl', {}, rows.map(([k, ...v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
  bar,
});
const key = t => el('span', { className: 't-green' }, t);
function show(code, r, ...before) {
  const v = view.result(r);
  document.title = `${v.name} - SPEEDSYS results`;
  document.getElementById('version').textContent = `Ver ${r.version}`;
  main.replaceChildren(...[...before, el('h1', {}, v.name), el('p', { className: 'sub' }, v.line),
    v.warning && el('div', { className: 'note' }, el('p', {}, v.warning)),
    displays(code, r, v)].filter(Boolean));
}

/* The two displays: SPEEDSYS's graphics screen, and its report as DOS shows it. On a small
 * screen their letters would be tiny, so there is a third one, and it comes first there. */
function displays(code, r, v) {
  const make = {
    Screen: () => el('div', { className: 'scroll' }, screen(r)),
    Report: () => el('div', { className: 'scroll' }, el('pre', { className: 'dos' }, report(r))),
    Compare: () => compare(code),
    Phone: () => el('div', { className: 'screen' }, el('div', {}, v.left), el('div', {}, v.right)),
  };
  const box = el('div', {}), small = matchMedia('(max-width: 759px)');
  let chosen = null;
  try { chosen = localStorage.getItem('display'); } catch { /* not allowed here */ }
  const open = name => {
    for (const b of tabs.children) b.setAttribute('aria-pressed', b.textContent === name);
    box.replaceChildren(make[name]());
  };
  const tabs = el('div', { className: 'tabs', role: 'group', ariaLabel: 'Display' }, Object.keys(make).map(name => el('button', { type: 'button', className: name === 'Phone' ? 'small' : '', onclick() {
    chosen = name; open(name);
    try { localStorage.setItem('display', name); } catch { /* not allowed here */ }
  } }, name)));
  const start = () => open(small.matches ? make[chosen] ? chosen : 'Phone' : chosen && chosen !== 'Phone' && make[chosen] ? chosen : 'Screen');
  small.onchange = start;
  start();
  return el('div', {}, tabs, box);
}

function message(title, text) {
  document.getElementById('version').textContent = '';
  document.title = 'SPEEDSYS results';
  main.replaceChildren(el('div', { className: 'card o1' }, el('h1', {}, title), el('p', {}, text), el('p', {}, el('a', { href: '/' }, 'Start page'))));
}

function link(id) {
  const address = `${location.origin}/r/${id}`, copy = el('button', { type: 'button' }, 'Copy Link');
  copy.onclick = async () => { try { await navigator.clipboard.writeText(address); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy it from the address bar'; } };
  return copy;
}

/* Pictures of a result with the codes to post them */
function pictures(id) {
  const address = `${isSecureContext ? location.origin : `https://${location.host}`}/r/${id}`, area = el('div', {});
  const row = (name, value) => {
    const box = el('input', { readOnly: true, value, ariaLabel: name, spellcheck: false, onfocus() { box.select(); } }), copy = el('button', { type: 'button' }, 'Copy');
    copy.onclick = async () => { try { await navigator.clipboard.writeText(value); copy.textContent = 'Copied'; } catch { box.focus(); copy.textContent = 'Press Ctrl+C'; } };
    return el('div', {}, el('p', { className: 'soft' }, name), el('div', { className: 'ask' }, box, copy));
  };
  const one = (title, kind, width, height) => el('section', {}, el('h3', {}, title), el('img', { src: `/r/${id}${kind}`, width, height, alt: 'The picture' }),
    row('Message board (BBCode)', boardCode(address, kind)), row('Web page (HTML)', `<a href="${address}"><img src="${address}${kind}" width="${width}" height="${height}" alt="SPEEDSYS results"></a>`), row('Only the picture', address + kind));
  const all = el('details', { className: 'pictures' }, el('summary', {}, 'Post it on a message board'), area);
  all.ontoggle = () => { if (all.open && !area.firstChild) area.append(one('The whole screen', '.png', 640, 480), one('A banner, for example for a signature', '-small.png', 468, 60)); };
  return all;
}

/* Asks who sent a result, or shows it. The first name given to a result stays. */
async function whoAmI() {
  try { const res = await fetch('/api/me'); if (res.ok) return await res.json(); } catch { /* as if there were no logins */ }
  return { in: false, name: null, logins: 0 };
}

function sender(id, { name, waiting, owned, mine, said }, me) {
  /* A login works only over HTTPS */
  const to = (path, text) => el('a', { href: (isSecureContext ? '' : `https://${location.host}`) + path }, text);
  const login = !me.logins || me.name ? null : me.in ? el('p', { className: 'soft' }, to(`/me?to=/r/${id}`, 'Choose your name'), ' to claim it.')
    : el('p', { className: 'soft' }, to(`/login?to=/r/${id}`, 'Log in'), ' to claim it and to keep your name for you alone.');
  if (name) {
    const maybe = !owned && me.name && me.name.toLowerCase() === name.toLowerCase();
    return el('div', { className: 'by' }, el('p', {}, 'Sent by ', el('a', { href: `/u/${encodeURIComponent(name)}` }, name), !owned && ' (not confirmed)'), maybe && claim(id, me, '', false, 'This is mine', said), mine && ownWord(id, said));
  }
  if (waiting) return el('div', { className: 'by' }, el('p', {}, WAITING), me.name ? claim(id, me, ASK_OLD, true, 'Claim it', said) : login);
  if (me.name) return el('div', { className: 'by' }, claim(id, me, 'Is it yours?', false, `Put it under ${me.name}`, said));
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
function claim(id, me, ask, typed, label, isSaid = false) {
  const box = typed && el('input', { id: 'name', maxLength: 30, spellcheck: false }), bad = el('p', { role: 'alert', className: 't-yellow' }), button = el('button', { type: 'submit' }, label);
  const form = el('form', {}, ask && el(typed ? 'label' : 'p', typed ? { htmlFor: 'name' } : {}, ask), el('div', { className: 'ask' }, box, button), bad);
  form.onsubmit = async e => {
    e.preventDefault(); button.disabled = true; bad.textContent = '';
    try {
      const res = await fetch(`/api/results/${id}/claim`, { method: 'POST', body: typed ? box.value : '' }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      form.closest('.by').replaceWith(sender(id, { ...a, said: isSaid }, me));
    } catch (x) { bad.textContent = x instanceof TypeError ? 'The server can not be reached.' : x.message; button.disabled = false; }
  };
  return form;
}

/* The box to say that it was an emulator: before submitting, and later for the owner */
const emulated = (on, change) => { const box = el('input', { type: 'checkbox', checked: on, onchange: change }); return { box, all: el('p', {}, el('label', {}, box, ` ${ASK_EMULATED}`)) }; };
function ownWord(id, said) {
  const bad = el('p', { role: 'alert', className: 't-yellow' }), { box, all } = emulated(said, async () => {
    box.disabled = true; bad.textContent = '';
    try {
      const res = await fetch(`/api/results/${id}/emulated`, { method: 'POST', body: box.checked ? '1' : '0' }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      location.reload();   /* the tag is on every display */
    } catch (x) { bad.textContent = x instanceof TypeError ? 'The server can not be reached.' : x.message; box.checked = !box.checked; box.disabled = false; }
  });
  return el('div', {}, all, bad);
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
  try { r = SpeedsysCode.decode(code); } catch (e) { message('This code can not be read', `${trouble(e)}.`); return; }
  unsaved(code, r);
}
/* The same for a text report, but it throws if that can not be read */
function fromReport(text) {
  const inside = codeIn(text);
  if (inside !== null) {
    try { SpeedsysCode.decode(inside); } catch (e) { throw new Error(trouble(e)); }
    location.hash = bare(inside);
    return;
  }
  const kept = clean(text);
  history.pushState(null, '', '/#');
  unsaved(kept, parse(kept, SpeedsysCode.emulator));
  scrollTo(0, 0);
}
/* The dots of a picture that the browser can open itself */
async function dots(file) {
  let map;
  try { map = await createImageBitmap(file); } catch { throw new Error('This picture can not be opened'); }
  const { width, height } = map, canvas = el('canvas', { width: Math.min(width, 640), height: Math.min(height, 480) }), pen = canvas.getContext('2d');
  pen.drawImage(map, 0, 0);
  return fromColors(pen.getImageData(0, 0, canvas.width, canvas.height).data, width, height);
}
function unsaved(code, r) {
  const button = el('button', { type: 'button', className: 'main' }, 'Submit'), text = el('p', { role: 'status' }, NOTICE), said = emulated(false);
  const bar = el('div', { className: 'card save' }, text, said.all, button);
  button.onclick = async () => {
    button.disabled = true; text.textContent = 'Sending...';
    try {
      const me = await whoAmI(), res = await fetch(`/api/results${said.box.checked ? '?emulated=1' : ''}`, { method: 'POST', body: code }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      history.replaceState(null, '', `/r/${a.id}`);
      text.textContent = a.isNew ? 'Saved. This page is now public.' : 'These results were already saved.';
      show(code, judged(r, a), bar);   /* with what the sender said */
      said.all.remove(); button.replaceWith(link(a.id)); bar.append(sender(a.id, a, me), pictures(a.id));
    } catch (e) {
      text.textContent = `Not saved: ${e instanceof TypeError ? 'the server can not be reached.' : e.message}`;
      button.disabled = false; button.textContent = 'Try again';
    }
  };
  show(code, r, bar);
}

async function saved(id) {
  try {
    const res = await fetch(`/api/results/${encodeURIComponent(id)}`), a = await res.json();
    if (!res.ok) return message('Not found', a.error);
    const me = await whoAmI();
    show(a.code, judged(isReport(a.code) ? parse(a.code, SpeedsysCode.emulator) : SpeedsysCode.decode(a.code), a), el('div', { className: 'card save' },
      el('p', {}, savedOn(a)), link(a.id), sender(a.id, a, me), pictures(a.id)));
  } catch { message('This does not work right now', 'The result could not be loaded. Try again later.'); }
}

function home() {
  document.getElementById('version').textContent = '';
  document.title = 'SPEEDSYS results';
  const file = el('input', { type: 'file', id: 'file', accept: '.txt,.pcx,.png,text/plain' }), wrong = el('p', { role: 'alert' });
  file.onchange = async () => {
    const f = file.files[0];
    wrong.textContent = '';
    if (f) try {
      if (f.size > 4e6) throw new Error('This file is too long for a text report or a picture of SPEEDSYS');
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (isPcx(bytes)) { fromReport(fromPicture(unpack(bytes))); return; }
      if (/^image\//.test(f.type)) { fromReport(fromPicture(await dots(f))); return; }
      const text = textOf(bytes);
      if (!isReport(text)) throw new Error('This is not a text report or a picture from SPEEDSYS. Their names end in .TXT and .PCX');
      fromReport(text);
    } catch (e) { wrong.textContent = `${e.message}.`; }
    finally { file.value = ''; }
  };
  const who = el('input', { id: 'who', maxLength: 30, spellcheck: false });
  const find = el('form', {}, el('p', {}, el('label', { htmlFor: 'who' }, 'All results sent under a name:')), el('div', { className: 'ask' }, who, el('button', { type: 'submit' }, 'Find')));
  find.onsubmit = e => { e.preventDefault(); if (who.value.trim()) location.href = `/u/${encodeURIComponent(who.value.trim())}`; };
  main.replaceChildren(el('h1', {}, 'Results from SPEEDSYS'),
    el('p', {}, 'SPEEDSYS is a benchmark for old PCs. It tests the processor, memory, cache and drives under DOS.'),
    el('div', { className: 'two home' },
      card('With a phone', 1, el('p', {}, 'Press ', key('Q'), ' in SPEEDSYS and scan the QR code. Your phone shows the results. They are only saved if you press Submit.')),
      card('With a file', 3, el('p', {}, el('label', { htmlFor: 'file' }, 'Choose a file that SPEEDSYS 4.78 or newer wrote: the text report (.TXT) or the picture of the screen (.PCX). The report has more values. You see it here first. Serial numbers, names and comments are not sent.')), file, wrong),
      card('Search', 4, el('form', { action: '/search' }, el('p', {}, el('label', { htmlFor: 'q' }, 'By processor, chipset, drive or controller:')), el('div', { className: 'ask' }, el('input', { id: 'q', name: 'q', maxLength: 100, spellcheck: false }), el('button', { type: 'submit' }, 'Search'))),
        el('p', {}, el('a', { href: '/search' }, 'View all results'))),
      card('By name', 4, find)));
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
