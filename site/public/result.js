/* Shows one result: from the part after # (a QR code; nothing is sent) or after ?,
 * from a text report or a picture of the screen (read here, so only their values are sent),
 * or a saved one at /r/ID, or the list of a name at /u/NAME. It replaces the simple
 * page the server sent, which stays in browsers too old for modules. The texts in a
 * result come from outside, so they only ever go through el(), which sets them as text. */
import './speedsys-code.js';
import { bar, el, lineChart } from './chart.js';
import { compare } from './compare.js';
import { ABOUT, CHANGES, PROGRAM, RELEASES } from './download.js';
import { ASK_EMULATED, judged, suspected } from './emulator.js';
import { fromColors, fromPicture, isPcx, unpack } from './pcx.js';
import { HOW, INTEGRATED, PARTS, WITH, withIt, address as onWeb, search as findOn, textFor } from './links.js';
import { screen } from './screen.js';
import { report } from './text.js';
import { clean, codeIn, isReport, parse, textOf, trouble } from './report.js';
import { ASK_NAME, ASK_OLD, ASK_PRIVATE, DELETE, NOTICE, OWNED, UNCHECKED, WAITING, boardCode, fmt, savedOn, views } from './view.js';

const SpeedsysCode = self.SpeedsysCode;
const main = document.getElementById('main');
const card = (title, order, ...kids) => el('section', { className: `card o${order}` }, el('h2', {}, title), kids);
const view = views({
  el, card, lineChart,
  list: rows => el('dl', {}, rows.map(([k, ...v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
  bar,
});
const key = t => el('span', { className: 't-green' }, t);
/* What is there to submit comes first, and what belongs to a saved result last */
function show(code, r, before, after) {
  const v = view.result(r);
  document.title = `${v.name} - SPEEDSYS results`;
  document.getElementById('version').textContent = `Ver ${r.version}`;
  main.replaceChildren(...[before, el('h1', {}, v.name), el('p', { className: 'sub' }, v.line),
    v.warning && el('div', { className: 'note' }, el('p', {}, v.warning)),
    displays(code, r, v), after].filter(Boolean));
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

function sender(id, { name, waiting, owned }, me) {
  /* A login works only over HTTPS */
  const to = (path, text) => el('a', { href: (isSecureContext ? '' : `https://${location.host}`) + path }, text);
  const login = !me.logins || me.name ? null : me.in ? el('p', { className: 'soft' }, to(`/me?to=/r/${id}`, 'Choose your name'), ' to claim it.')
    : el('p', { className: 'soft' }, to(`/login?to=/r/${id}`, 'Log in'), ' to claim it and to keep your name for you alone.');
  if (name) {
    const maybe = !owned && me.name && me.name.toLowerCase() === name.toLowerCase();
    return el('div', { className: 'by' }, el('p', {}, 'Sent by ', el('a', { href: `/u/${encodeURIComponent(name)}` }, name), !owned && ' (not confirmed)'), maybe && claim(id, me, '', false, 'This is mine'));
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
      const old = document.querySelector('.parts');
      if (old && a.mine) old.replaceWith(parts(id, { mine: true }));
      const gone = document.querySelector('.discard'); if (gone) gone.hidden = !a.mine;
      form.closest('.by').replaceWith(sender(id, a, me));
    } catch (x) { bad.textContent = x instanceof TypeError ? 'The server can not be reached.' : x.message; button.disabled = false; }
  };
  return form;
}

/* The owner can delete a result: one click opens it, the second deletes */
const discard = (id, mine) => el('details', { className: 'discard', hidden: !mine }, el('summary', {}, 'Delete this result'), el('p', {}, DELETE),
  el('form', { method: 'post', action: '/delete' }, el('input', { type: 'hidden', name: 'id', value: id }), el('input', { type: 'hidden', name: 'sure', value: '1' }), el('button', { type: 'submit' }, 'Delete')));

/* The links to The Retro Web. Its owner sets them here: the page of a part is found with a web search, and
 * the address pasted. What somebody already gave the same part only needs a yes. */
function parts(id, a) {
  const box = el('div', { className: 'parts' });
  const out = (path, text) => path === INTEGRATED ? text : el('a', { href: onWeb(path), target: '_blank', rel: 'noopener' }, text);
  const draw = all => {
    box.hidden = !all.length;
    /* Those without a link are folded up, but stay open while the owner is busy with them */
    const set = all.filter(p => p.path), not = all.filter(p => !p.path), n = not.filter(p => p.offers.length).length, open = !!box.querySelector('details[open]');
    box.replaceChildren(...(set.length ? [el('h3', {}, 'Parts on The Retro Web'), ...set.map(line)] : []),
      ...(not.length ? [el('details', { open }, el('summary', {}, `Add links to The Retro Web${n ? ` (${n} suggested)` : ''}`), el('p', { className: 'soft' }, HOW), not.map(line))] : []));
  };
  const line = p => {
    const bad = el('p', { role: 'alert', className: 't-yellow' }), name = PARTS[p.part].name;
    const send = async (what, button) => {
      bad.textContent = ''; button.disabled = true;
      try {
        const res = await fetch(`/api/results/${id}/link`, { method: 'POST', body: new URLSearchParams({ part: p.part, ...what }) }), x = await res.json();
        if (!res.ok) throw new Error(x.error);
        draw(x.parts);
      } catch (e) { bad.textContent = e instanceof TypeError ? 'The server can not be reached.' : e.message; button.disabled = false; }
    };
    const act = (text, what) => { const b = el('button', { type: 'button', className: 'quiet', ariaLabel: `${text}: ${name}` }, text); b.onclick = () => send(what, b); return b; };
    const row = (...kids) => el('div', { className: 'part' }, el('span', { className: 'soft' }, name), el('div', {}, kids, bad));
    if (p.path) return row(el('div', { className: 'ask' }, out(p.path, textFor(p.path)), p.path !== INTEGRATED && el('a', { className: 'soft', href: withIt(p.path) }, WITH), a.mine && act('Remove', { do: 'remove' })));
    const link = el('input', { type: 'url', maxLength: 300, spellcheck: false, placeholder: `theretroweb.com/${PARTS[p.part].kinds[0]}/...`, ariaLabel: `Address for the ${name.toLowerCase()}` }), add = el('button', { type: 'submit' }, 'Add Link');
    const form = el('form', { className: 'ask', noValidate: true }, p.find && el('a', { className: 'button', href: findOn(p), target: '_blank', rel: 'noopener' }, 'Find it'), link, add, PARTS[p.part].onBoard && act('Integrated', { do: 'integrated' }));
    form.onsubmit = e => { e.preventDefault(); send({ link: link.value }, add); };
    return row(p.text || 'Unknown', p.offers.length > 0 && el('div', { className: 'offers' }, el('p', { className: 't-green' }, p.offers.length > 1 ? 'Is it one of these?' : 'Is it this one?'),
      p.offers.map(x => el('div', { className: 'ask' }, act('Yes', x.path === INTEGRATED ? { do: 'integrated' } : { link: onWeb(x.path) }), el('span', {}, out(x.path, textFor(x.path)), x.why && el('span', { className: 'soft' }, ` (${x.why})`)))), act(p.offers.length > 1 ? 'None of these' : 'No', { do: 'no' })), form);
  };
  if (a.parts) draw(a.parts);
  else { box.hidden = true; if (a.mine) fetch(`/api/results/${id}`).then(async res => { if (res.ok) draw((await res.json()).parts); }).catch(() => { /* they are on the saved page */ }); }
  return box;
}

/* The box to say that it was an emulator, before submitting, or null */
const emulated = r => { if (!suspected(r)) return null; const box = el('input', { type: 'checkbox' }); return { box, all: el('p', {}, el('label', {}, box, ` ${ASK_EMULATED}`)) }; };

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
  const button = el('button', { type: 'button', className: 'main' }, 'Submit'), text = el('p', { role: 'status' }, NOTICE), said = emulated(r);
  const bar = el('div', { className: 'card save' }, text, ...(said ? [said.all] : []), button);
  button.onclick = async () => {
    button.disabled = true; text.textContent = 'Sending...';
    try {
      const me = await whoAmI(), res = await fetch(`/api/results${said && said.box.checked ? '?emulated=1' : ''}`, { method: 'POST', body: code }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      history.replaceState(null, '', `/r/${a.id}`);
      text.textContent = a.isNew ? 'Saved. This page is now public.' : 'These results were already saved.';
      show(code, judged(r, a), bar);   /* with what the sender said */
      if (said) said.all.remove();
      button.replaceWith(link(a.id)); bar.append(sender(a.id, a, me), parts(a.id, a), pictures(a.id), discard(a.id, a.mine));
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
    show(a.code, Object.assign(judged(isReport(a.code) ? parse(a.code, SpeedsysCode.emulator) : SpeedsysCode.decode(a.code), a), { parts: a.parts }), null, el('div', { className: 'card save last' },
      el('p', {}, savedOn(a)), link(a.id), sender(a.id, a, me), parts(a.id, a), pictures(a.id), discard(a.id, a.mine)));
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
      card('Download', 0, el('p', {}, el('a', { className: 'button', href: PROGRAM.file, download: '' }, `Download SPEEDSYS ${PROGRAM.version}`)), el('p', {}, `SPEEDSYS.EXE, ${PROGRAM.kb} KB`), el('p', {}, `Last updated ${PROGRAM.date}`),
        el('p', {}, ABOUT.map(([text, href], i) => [i ? ' | ' : '', el('a', { href, target: '_blank', rel: 'noopener' }, text)])),
        el('p', { className: 't-yellow' }, `SPEEDSYS ${PROGRAM.version} is still in beta. `, el('a', { href: '#releases' }, 'Release notes'))),
      card('Search', 1, el('form', { action: '/search' }, el('p', {}, el('label', { htmlFor: 'q' }, 'By processor, chipset, drive or controller:')), el('div', { className: 'ask' }, el('input', { id: 'q', name: 'q', maxLength: 200, spellcheck: false }), el('button', { type: 'submit' }, 'Search'))),
        el('p', {}, el('a', { href: '/search' }, 'View all results'))),
      card('By name', 2, find),
      card('With a phone', 3, el('p', {}, 'Press ', key('Q'), ' in SPEEDSYS and scan the QR code. Your phone shows the results. They are only saved if you press Submit.')),
      card('With a file', 4, el('p', {}, el('label', { htmlFor: 'file' }, 'Choose a file that SPEEDSYS 4.78 or newer wrote: the text report (.TXT) or the picture of the screen (.PCX). The report has more values. You see it here first. Serial numbers, names and comments are not sent.')), file, wrong),
      releases()));
}

function releases() {
  const box = card(`Release history of SPEEDSYS ${PROGRAM.version}`, 5, RELEASES.map(([date, changes]) => [el('h3', {}, date), el('ul', {}, changes.map(t => el('li', {}, t)))]),
    el('p', {}, el('a', { href: CHANGES, target: '_blank', rel: 'noopener' }, 'All changes since 4.79')));
  box.id = 'releases';
  return box;
}

function start() {
  if (location.hash === '#releases' && location.pathname === '/') {   /* a place on the home page, not a code */
    if (!document.getElementById('releases')) home();
    return document.getElementById('releases').scrollIntoView();
  }
  const at = /^\/([ru])\/([^/]+)$/.exec(location.pathname);
  if (at) (at[1] === 'r' ? saved : person)(at[2]); else if (location.hash.length > 1) fromAddress(bare(location.hash));
  else if (location.search.length > 100) fromAddress(bare(location.search)); else home();
}
addEventListener('hashchange', start);
main.replaceChildren();
main.className = '';   /* no longer the simple page, which style.css hides at first */
start();
