/* The server for dbcc.net: a Cloudflare Worker, also run by ../local.mjs.
 *
 *   GET  /?CODE             from SPEEDSYS's W key, plain HTTP: saves the result
 *
 * Pages. Each is complete, simple HTML for old browsers; newer ones replace it (public/result.js).
 *   GET  /                  the start page; for a QR code the script reads the part after #
 *   GET  /?CODE             from a browser: shows the result and saves nothing
 *   GET  /r/ID              a saved result
 *   GET  /r/ID.png          its picture for message boards; /r/ID-small.png is a banner. See picture.js
 *   GET  /u/NAME            everything sent under a name; ?page=1 for older ones
 *   GET  /find?name=        to /u/NAME
 *   GET  /search?q=&cpu=&chipset=&storage=&drive=&board=&video=&sort=&view=vga&checked=1    the newest 100, see search.js; checked= and emulated= have no field on the page
 *   GET  /charts?what=&by=  averages for each processor, drive and so on
 *                           all three: emulated= for emulated ones, search takes no or only, the others 1 to include them
 *   POST /show, /save, /name    the forms, with code=, code=, id= and name=. /show also takes a file, report=
 *                           code can be a text report everywhere; see ../public/report.js
 *
 * For the script:
 *   GET  /api/results/ID    {id, code, created, source, name, waiting, owned, mine, said, ruling, parts}   said, ruling: see emulator.js; parts: links.js
 *   POST /api/results       the code as text, from the Submit button: {id, isNew, name, waiting}; ?emulated=1 if the sender says so
 *   POST /api/results/ID/emulated  1 or 0, only from its owner: {said}
 *   POST /api/results/ID/link   part=, and link= or do=remove or do=no, only from its owner: {parts}. See links.js
 *   POST /api/results/ID/name   a name as text, once for each result: {name, waiting}
 *                           waiting: a name was sent over plain HTTP and is not public
 *   GET  /api/names/NAME?page=0 {name, more, results: [{id, created, source, cpu, drive, tag}]}
 *                           owned: whoever is logged in under that name claimed it
 *   POST /api/results/ID/claim  the name given over HTTP, if there is one; needs a login
 *   POST /api/compare       the code as text: how it compares with the others; saves nothing
 *   GET  /api/me            {in, name, logins}
 *
 * Only over HTTPS:
 *   GET  /me                what a login has, and what it can claim
 *   POST /me, /logout, /forget, /claim, /emulated, /link, /delete    its forms; /delete takes id= and sure=1
 *   GET  /login             see login.js
 *   GET, POST /admin        hide and delete results, mark emulated ones
 */
import SpeedsysCode from '../../web/speedsys-code.js';
import { admin } from './admin.js';
import { Refused, cleanName, go, goodName, secure, visitor } from './common.js';
import { account, chooseName, forget, inside, login, logins, logout, password, siteOf } from './login.js';
import { partsOf, setLink } from './links.js';
import { catchUp, charts, compare, keep, search, tagOf } from './search.js';
import { large, small } from './picture.js';
import * as plain from './plain.js';
import { judged } from '../public/emulator.js';
import { controllerNames } from './names.js';
import { clean, codeIn, isReport, parse, textOf, trouble } from '../public/report.js';
import { isPcx } from '../public/pcx.js';

const MAX_CODE = 2500;      /* characters; real codes have 550 to 800 */
const MAX_TEXT = 65536;     /* bytes of what is sent; text reports have up to about 15000 */
const MAX_FORM = 200000;    /* the same in a form, where most characters can take three */
const PAGE = 100;           /* results in one part of a list */
const MAX_NEW_A_DAY = 500;  /* new results from everybody together */

const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
    "connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};
/* No Strict-Transport-Security, and no redirect to HTTPS here: DOS can only use plain HTTP */

export default {
  async fetch(request, env) {
    let res;
    try {
      res = await route(request, env, new URL(request.url));
    } catch (e) {
      if (!(e instanceof Refused)) console.error(e);
      const status = e instanceof Refused ? e.status : 500, text = e instanceof Refused ? e.message : 'The server has a problem. Try again later.';
      const path = new URL(request.url).pathname;
      res = path.startsWith('/api/') ? json({ error: text }, status) : plain.message('This did not work', text, status);
    }
    res = new Response(res.body, res);   /* keeps several Set-Cookie lines */
    for (const k in HEADERS) res.headers.set(k, HEADERS[k]);
    return res;
  },
};

async function route(request, env, url) {
  const path = url.pathname, get = request.method === 'GET' || request.method === 'HEAD';
  if (path === '/admin') return admin(request, env, url, visitor(request), decoded);
  if (/^\/(me|login|logout|forget|claim|emulated|link|delete)(\/|$)/.test(path)) return own(request, env, url);
  const form = request.method === 'POST' && /^\/(show|save|name)$/.exec(path);
  if (form) return submitted(request, env, url, form[1]);
  const naming = /^\/api\/results\/([0-9a-z]{8})\/(name|claim|emulated|link)$/.exec(path);
  if ((naming || path === '/api/results') && request.method === 'POST') {
    fromHere(request, url);
    if (naming && naming[2] !== 'name') {
      const me = await account(request, env, url);
      if (naming[2] === 'emulated') return json(await setSaid(request, env, me, naming[1], await limitedText(request) === '1'));
      if (naming[2] === 'link') return json({ parts: await link(request, env, me, naming[1], new URLSearchParams(await limitedText(request))) });
      return json(await claim(request, env, me, naming[1], await limitedText(request)));
    }
    if (naming) return json(await setName(request, env, url, naming[1], await limitedText(request)));
    return json(await save(request, env, await limitedText(request, MAX_TEXT), 'web', await account(request, env, url), url.searchParams.get('emulated') === '1'));
  }
  if (path === '/api/compare' && request.method === 'POST') {
    fromHere(request, url);
    const code = sent(await limitedText(request, MAX_TEXT));
    return json(await compare(env, await idOf(code), decoded(code), decoded, url.searchParams.get('emulated') === '1'));
  }
  if (!get) throw new Refused(405, 'This does not work here.');
  if (path === '/' && url.search.length > 1) {
    if (/^SPEEDSYS\//i.test(request.headers.get('User-Agent') || '')) {
      if (request.method !== 'GET') throw new Refused(405, 'Use GET.');
      const { id } = await save(request, env, url.search, 'dos');
      return new Response(`Saved: https://${url.host}/r/${id}\r\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    /* A person opened the address: show it, saving is their decision */
    const code = bare(url.search);
    if (code) return plain.unsaved(code, decoded(code));
  }
  const one = /^\/api\/results\/([0-9a-z]{8})$/.exec(path);
  if (one) { const a = await byId(env, one[1], await account(request, env, url)); return json({ ...a, parts: await partsOf(env, a.id, a.shown, a.mine, decoded), shown: undefined }); }
  if (path === '/api/me') { const me = await account(request, env, url); return json({ in: !!me, name: me && me.name, logins: logins(env).length + 1 }); }
  if (path.startsWith('/api/names/')) return json(await byName(env, path.slice(11), url.searchParams.get('page')));
  if (path.startsWith('/api/')) throw new Refused(404, 'There is nothing here.');
  if (path === '/') return plain.home();
  if (path === '/search') return plain.search({ ...await search(env, url.searchParams, decoded), language: request.headers.get('Accept-Language') });
  if (path === '/charts') return plain.charts(await charts(env, url.searchParams, decoded));
  if (path === '/find') return go('/u/' + encodeURIComponent((url.searchParams.get('name') || '').trim() || '-'));
  const drawn = /^\/r\/([0-9a-z]{8})(-small)?\.png$/.exec(path);
  if (drawn) {
    /* Cloudflare and browsers keep it for an hour and not longer, as a result can be hidden */
    const kept = globalThis.caches?.default, key = `https://${url.host}${path}`, old = kept && await kept.match(key);
    if (old) return old;
    const a = await byId(env, drawn[1]), r = a.shown, address = `dbcc.net/r/${drawn[1]}`;
    const res = new Response(await (drawn[2] ? small : large)(r, address), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' } });
    if (kept) await kept.put(key, res.clone());
    return res;
  }
  if (path.startsWith('/r/')) {
    const me = await account(request, env, url), a = await byId(env, path.slice(3), me), r = a.shown;
    a.parts = await partsOf(env, a.id, r, a.mine, decoded);
    return plain.saved(a, r, secure(request, url), me, url.host);
  }
  if (path.startsWith('/u/')) {
    const page = Math.max(0, parseInt(url.searchParams.get('page'), 10) || 0);
    return plain.person(await byName(env, path.slice(3), page), page);
  }
  const res = await env.ASSETS.fetch(request);
  if (res.status === 404) throw new Refused(404, 'There is no such page.');
  if (!path.endsWith('.EXE')) return res;
  /* Old browsers would show a program as text */
  const file = new Response(res.body, res); file.headers.set('Content-Type', 'application/octet-stream'); file.headers.set('Content-Disposition', 'attachment; filename="SPEEDSYS.EXE"');
  return file;
}

/* Everything that has to do with a login. Never over plain HTTP. */
async function own(request, env, url) {
  const path = url.pathname, post = request.method === 'POST';
  if (!secure(request, url)) {
    if (post) throw new Refused(403, 'Use HTTPS.');
    return go(`https://${url.host}${path}${url.search}`);
  }
  if (!post) {
    if (request.method !== 'GET') throw new Refused(405, 'This does not work here.');
    if (path === '/login') return plain.login(logins(env), inside(url.searchParams.get('to')));
    if (path.startsWith('/login/')) return login(request, env, url);
    if (path !== '/me') throw new Refused(404, 'There is no such page.');
    const me = await account(request, env, url), page = Math.max(0, parseInt(url.searchParams.get('page'), 10) || 0);
    if (!me) return go('/login');
    return plain.me(me, inside(url.searchParams.get('to')), me.name ? await mine(env, me, page) : null, page);
  }
  /* Every browser that can log in sends Origin */
  if (request.headers.get('Origin') !== siteOf(url)) throw new Refused(403, 'Use the buttons on this site.');
  const me = await account(request, env, url), body = await limitedText(request), f = new URLSearchParams(body);
  if (path === '/login/password') try {
    const a = await password(request, env, url, me, body), res = json({ code: a.code });
    res.headers.append('Set-Cookie', a.cookie);
    return res;
  } catch (e) { if (e instanceof Refused) return json({ error: e.message }, e.status); throw e; }
  if (!me) return go('/login');
  if (path === '/logout') return logout(request, env, url);
  if (path === '/forget') { await forget(env, me.id); return logout(request, env, url); }
  if (path === '/me') { await chooseName(env, me, f.get('name') || ''); return go(inside(f.get('to'))); }
  if (path === '/claim') { await claim(request, env, me, f.get('id') || '', f.get('name') || ''); return go(inside(f.get('to') || `/r/${f.get('id')}`)); }
  if (path === '/emulated') { await setSaid(request, env, me, f.get('id') || '', f.get('emulated') === '1'); return go(`/r/${f.get('id')}`); }
  if (path === '/link') { await link(request, env, me, f.get('id') || '', f); return go(`/r/${f.get('id')}`); }
  if (path === '/delete') { await discard(request, env, me, f.get('id') || '', f.get('sure') === '1'); return go('/me'); }
  throw new Refused(404, 'There is nothing here.');
}

/* A line of a list, with its tag */
const LIST = 'SELECT r.id, r.created, r.source, r.cpu, r.drive, r.name, r.said, r.ruling, f.emulator FROM results r LEFT JOIN facts f ON f.id = r.id ';
const row = r => ({ id: r.id, created: r.created, source: r.source, cpu: r.cpu, drive: r.drive, tag: tagOf(r) });

/* A login's results, and those somebody sent under the same name without one */
async function mine(env, me, page) {
  await catchUp(env, decoded);
  const { results } = await env.DB.prepare(LIST + 'WHERE r.owner = ? AND r.hidden = 0 ORDER BY r.created DESC, r.id LIMIT ? OFFSET ?')
    .bind(me.id, PAGE + 1, PAGE * Math.min(1e5, page)).all();
  const { results: open } = await env.DB.prepare(LIST + 'WHERE r.owner IS NULL AND r.hidden = 0 AND (r.name_key = ? OR r.claim_key = ?) ORDER BY r.created DESC, r.id LIMIT ?')
    .bind(me.name_key, me.name_key, PAGE).all();
  return { results: results.slice(0, PAGE).map(row), more: results.length > PAGE, open: open.map(row) };
}

/* Puts a result under a login's name. One that has a name already needs the same name:
 * the login's own, or for a private one also the name typed in. The admin page undoes it. */
async function claim(request, env, me, id, typed) {
  if (!secure(request, new URL(request.url)) || !me) throw new Refused(401, 'Log in first.');
  if (!me.name) throw new Refused(409, 'Choose your name first.');
  if (!(await env.SAVE_LIMIT.limit({ key: visitor(request) })).success) throw new Refused(429, 'Too many at once. Wait a minute.');
  const n = cleanName(typed), key = n ? n.key : me.name_key;
  await env.DB.prepare(`UPDATE results SET owner = ?, name = ?, name_key = ?, claim = NULL, claim_key = NULL WHERE id = ? AND hidden = 0 AND owner IS NULL
    AND (name_key IS NULL OR name_key = ?) AND (claim_key IS NULL OR claim_key IN (?, ?))`).bind(me.id, me.name, me.name_key, id, me.name_key, me.name_key, key).run();
  const now = await env.DB.prepare('SELECT owner, name FROM results WHERE id = ? AND hidden = 0').bind(id).first();
  if (!now) throw new Refused(404, 'There is no such result, or it was removed.');
  if (now.owner === me.id) return { name: me.name, waiting: false, owned: true, mine: true };
  throw new Refused(409, now.name ? `This result already has the name ${now.name}.` : 'The sender gave another name. Type the name you gave then.');
}

/* The owner says if it was an emulator, also later. What the machine showed stays as it is. */
async function setSaid(request, env, me, id, said) {
  await onlyOwner(request, env, me, id);
  await env.DB.prepare('UPDATE results SET said = ? WHERE id = ? AND owner = ? AND hidden = 0').bind(said ? 1 : 0, id, me.id).run();
  return { said };
}
async function link(request, env, me, id, f) {
  const { code } = await onlyOwner(request, env, me, id);
  await setLink(env, id, f);
  return partsOf(env, id, decoded(code), true, decoded);
}
/* Only hides it: the admin page still has it, and can show it again. Sending the code once more doesn't bring it back */
async function discard(request, env, me, id, sure) {
  await onlyOwner(request, env, me, id);
  if (!sure) throw new Refused(400, 'Use the button on the page of the result.');
  await env.DB.prepare('UPDATE results SET hidden = 2 WHERE id = ? AND owner = ? AND hidden = 0').bind(id, me.id).run();
}
async function onlyOwner(request, env, me, id) {
  if (!me) throw new Refused(401, 'Log in first.');
  if (!(await env.SAVE_LIMIT.limit({ key: visitor(request) })).success) throw new Refused(429, 'Too many at once. Wait a minute.');
  const r = await env.DB.prepare('SELECT code FROM results WHERE id = ? AND owner = ? AND hidden = 0').bind(id, me.id).first();
  if (!r) throw new Refused(403, 'Only the owner of a result can change this.');
  return r;
}

/* The forms of the simple pages */
async function submitted(request, env, url, what) {
  fromHere(request, url);
  const type = request.headers.get('Content-Type') || '', file = what === 'show' && /^multipart\/form-data/i.test(type);
  const f = file ? await upload(request, type) : new URLSearchParams(await limitedText(request, MAX_FORM)), code = f.get('code') || '';
  if (what === 'show') {
    const c = sent(code);
    return plain.unsaved(c, decoded(c));
  }
  if (what === 'save') return go('/r/' + (await save(request, env, code, 'web', await account(request, env, url), f.get('emulated') === '1')).id);
  const id = f.get('id') || '';
  await setName(request, env, url, id, f.get('name') || '');
  return go('/r/' + encodeURIComponent(id));
}

/* Another site must not make its visitors submit something. Every newer browser
 * says with Origin where a form is; old ones only have Referer, or nothing. */
function fromHere(request, url) {
  let from = request.headers.get('Origin');
  if (from === null) try { from = new URL(request.headers.get('Referer')).origin; } catch { return; }
  if (from !== url.origin) throw new Refused(403, 'Submit results from this site.');
}

/* The form with a file. Its bytes are not UTF-8, so the text is made here. */
async function upload(request, type) {
  let file = null;
  const body = await limited(request, MAX_TEXT);
  try { file = (await new Response(body, { headers: { 'Content-Type': type } }).formData()).get('report'); } catch { /* not a form */ }
  if (!file || typeof file === 'string' || !file.size) throw new Refused(400, 'Choose a file first.');
  const bytes = new Uint8Array(await file.arrayBuffer()), text = textOf(bytes);
  if (isPcx(bytes)) throw new Refused(400, 'Pictures of the screen need a newer browser. Choose the text report here.');
  if (!isReport(text)) throw new Refused(400, 'This is not a text report from SPEEDSYS. Its name ends in .TXT.');
  return new Map([['code', text]]);
}

/* What somebody sent: a code, or the lines of a text report that may be kept */
function sent(text) {
  if (isReport(text)) try {
    const code = codeIn(text);
    if (code === null) return clean(text);
    text = code;
  } catch (e) { throw new Refused(400, `${e.message}.`); }
  const code = bare(text);
  if (!code) throw new Refused(400, 'This is not a SPEEDSYS code or report.');
  return code;
}

function decoded(code) {
  const report = isReport(code);
  try { return report ? parse(code, SpeedsysCode.emulator) : SpeedsysCode.decode(code); } catch (e) { throw new Refused(400, `${report ? e.message : trouble(e)}.`); }
}

/* A saved result; shown is what is in it, with the names of this site */
async function byId(env, id, me = null) {
  const r = await env.DB.prepare('SELECT r.id, r.code, r.created, r.source, r.name, r.claim IS NOT NULL AND r.name IS NULL AS waiting, r.owner, r.said, r.ruling, r.mhz, p.name AS card FROM results r LEFT JOIN facts f ON f.id = r.id LEFT JOIN pci_names p ON p.id = f.video_id WHERE r.id = ? AND r.hidden = 0').bind(id).first();
  if (!r) throw new Refused(404, 'There is no such result, or it was removed.');
  const { owner, ...a } = r;
  const shown = decoded(a.code), all = { ...a, names: await controllerNames(env, shown), waiting: !!r.waiting, said: !!r.said, owned: !!owner, mine: !!me && owner === me.id };
  return { ...all, shown: judged(shown, all) };
}

/* The code in an address or in what follows its ? or #, or null. Something may
 * have been added to it, for example &fbclid=... */
function bare(text) {
  try { text = decodeURIComponent(text); } catch { return null; }
  text = text.replace(/\s+/g, '').toUpperCase();
  text = text.slice(Math.max(text.lastIndexOf('#'), text.indexOf('?')) + 1).split('&')[0];
  return /^[0-9A-Z\-$*.:]+$/.test(text) && text.length <= MAX_CODE ? text : null;
}

async function save(request, env, text, source, me = null, said = false) {
  if (!(await env.SAVE_LIMIT.limit({ key: visitor(request) })).success) throw new Refused(429, 'Too many results at once. Wait a minute.');
  const code = sent(text), r = decoded(code);
  if (r.unverified) source = r.picture ? 'picture' : 'report';

  const id = await idOf(code), old = await env.DB.prepare('SELECT r.code, r.name, r.claim, r.owner, r.hidden, r.said, r.ruling, r.mhz, p.name AS card FROM results r LEFT JOIN facts f ON f.id = r.id LEFT JOIN pci_names p ON p.id = f.video_id WHERE r.id = ?').bind(id).first();
  if (old) {
    if (old.code !== code) throw new Refused(409, 'This result can not be saved.');
    /* Only its owner can still say that it was an emulator, not anybody who has the code */
    const mine = !!me && old.owner === me.id && !old.hidden, now = !!old.said || said && mine;
    await env.DB.prepare('UPDATE results SET sends = sends + 1, said = ? WHERE id = ?').bind(now ? 1 : 0, id).run();
    return { id, isNew: false, mine, said: !old.hidden && now, ruling: old.hidden ? null : old.ruling, mhz: old.hidden ? null : old.mhz, card: old.card, names: await controllerNames(env, r), name: old.hidden ? null : old.name, waiting: !old.hidden && !old.name && !!old.claim, owned: !old.hidden && !!old.owner };
  }
  const now = Date.now();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM results WHERE created > ?').bind(now - 864e5).first();
  if (n >= MAX_NEW_A_DAY) throw new Refused(503, 'Too many new results today. Try again tomorrow.');
  /* First, as results without a line in facts would not be found */
  await keep(env, id, r);
  await env.DB.prepare('INSERT INTO results (id, code, created, source, cpu, drive, ip, browser, owner, name, name_key, said) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET sends = sends + 1')
    .bind(id, code, now, source, r.cpu.name + (r.cpu.mhz ? ` ${r.cpu.mhz} MHz` : ''), r.disk ? r.disk.model : '',
      request.headers.get('CF-Connecting-IP') || '', (request.headers.get('User-Agent') || '').slice(0, 300),
      me && me.name ? me.id : null, me ? me.name : null, me ? me.name_key : null, said ? 1 : 0).run();
  return { id, isNew: true, name: me ? me.name : null, waiting: false, owned: !!(me && me.name), mine: !!(me && me.name), said, ruling: null, card: r.card, names: r.names };
}

/* The first name stays, or else anybody could take over a result. Only the admin page removes one.
 * One sent over plain HTTP is kept, but only shown on the admin page: it becomes public when
 * its owner logs in over HTTPS and claims the result. Until then nobody else can name the
 * result either. A name that belongs to a login can only be used by claiming. */
async function setName(request, env, url, id, text) {
  if (!(await env.SAVE_LIMIT.limit({ key: visitor(request) })).success) throw new Refused(429, 'Too many at once. Wait a minute.');
  const n = goodName(text);
  const free = 'WHERE id = ? AND name IS NULL AND claim IS NULL AND hidden = 0';
  if (secure(request, url)) await env.DB.prepare(`UPDATE results SET name = ?, name_key = ? ${free} AND NOT EXISTS (SELECT 1 FROM accounts WHERE name_key = ?)`).bind(n.name, n.key, id, n.key).run();
  else await env.DB.prepare(`UPDATE results SET claim = ?, claim_key = ? ${free}`).bind(n.name, n.key, id).run();
  const now = await env.DB.prepare('SELECT name, name_key, claim, owner FROM results WHERE id = ? AND hidden = 0').bind(id).first();
  if (!now) throw new Refused(404, 'There is no such result, or it was removed.');
  if (!now.name) {
    if (!now.claim) throw new Refused(409, 'This name belongs to somebody with a login. If it is yours, log in.');
    if (secure(request, url)) throw new Refused(409, 'The sender already gave a name. It is not public until they log in and claim the result.');
    return { name: null, waiting: true };
  }
  if (now.name_key !== n.key) throw new Refused(409, `This result already has the name ${now.name}.`);
  return { name: now.name, waiting: false, owned: !!now.owner };
}

async function byName(env, text, page) {
  let n = null;
  try { n = cleanName(decodeURIComponent(text)); } catch { /* not a name */ }
  const from = PAGE * Math.min(1e5, Math.max(0, parseInt(page, 10) || 0));
  /* When a login has the name, results others sent under it before are left out */
  if (n) await catchUp(env, decoded);
  const has = n && await env.DB.prepare('SELECT id FROM accounts WHERE name_key = ?').bind(n.key).first();
  const { results } = n ? await env.DB.prepare(LIST + 'WHERE r.name_key = ? AND (? IS NULL OR r.owner = ?) AND r.hidden = 0 ORDER BY r.created DESC, r.id LIMIT ? OFFSET ?')
    .bind(n.key, has ? has.id : null, has ? has.id : null, PAGE + 1, from).all() : { results: [] };
  if (!results.length) throw new Refused(404, 'There are no results under this name.');
  return { name: results[0].name, owned: !!has, more: results.length > PAGE, results: results.slice(0, PAGE).map(row) };
}

/* 8 characters, 40 bits, without the letters that look like digits */
async function idOf(code) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)));
  return Array.from(h.slice(0, 8), x => '0123456789abcdefghjkmnpqrstvwxyz'[x & 31]).join('');
}

async function limitedText(request, max = MAX_CODE + 200) {
  return new TextDecoder().decode(await limited(request, max));
}
async function limited(request, max) {
  const parts = [];
  let n = 0;
  if (request.body) for await (const p of request.body) {
    n += p.length;
    if (n > max) throw new Refused(413, 'This is too long for a result from SPEEDSYS.');
    parts.push(p);
  }
  return new Blob(parts).arrayBuffer();
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
