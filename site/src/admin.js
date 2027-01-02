/* The page to remove results: /admin, any user name, password ADMIN_PASSWORD.
 * Hide keeps the code, so that sending it again does not bring it back. */
import { INTEGRATED, address } from '../public/links.js';
import { secure } from './common.js';
import { forget } from './login.js';
import { allNames, setName } from './names.js';
import { catchUp, tagOf } from './search.js';

const PAGE = 100;

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const html = (body, status = 200, headers = {}) => new Response(
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SPEEDSYS results: admin</title><link rel="stylesheet" href="/style.css">
<header class="top"><a href="/">SPEEDSYS results</a></header><main>${body}</main></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
function password(request) {
  const m = /^Basic (.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  try {
    const s = new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)));
    return s.slice(s.indexOf(':') + 1);
  } catch { return null; }
}

export async function admin(request, env, url, who, decode) {
  /* The password must never travel over plain HTTP */
  if (!secure(request, url))
    return request.method === 'GET' ? Response.redirect(`https://${url.host}/admin`, 301) : html('<p>Use HTTPS.</p>', 403);
  if (!env.ADMIN_PASSWORD) return html('<p>No admin password is set.</p>', 503);
  if (!(await env.ADMIN_LIMIT.limit({ key: who })).success) return html('<p>Too many requests. Wait a minute.</p>', 429);
  const given = password(request);
  if (given === null || !await same(given, env.ADMIN_PASSWORD))
    return html('<p>The password is needed.</p>', 401, { 'WWW-Authenticate': 'Basic realm="SPEEDSYS results", charset="UTF-8"' });

  /* ?name= shows one sender's results, the hidden ones too */
  const sender = (url.searchParams.get('name') || '').toLowerCase();
  const here = page => `/admin?page=${page}${sender ? `&name=${encodeURIComponent(sender)}` : ''}`;
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return html('<p>Use the buttons on the admin page.</p>', 403);
    const f = await request.formData(), id = String(f.get('id'));
    if (f.get('do') === 'forget') {
      const r = await env.DB.prepare('SELECT owner FROM results WHERE id = ?').bind(id).first();
      if (r && r.owner) await forget(env, r.owner);
      return new Response(null, { status: 303, headers: { Location: '/admin' } });
    }
    if (['card', 'controller'].includes(f.get('do'))) { await setName(env, f.get('do'), id, String(f.get('name') || '')); return new Response(null, { status: 303, headers: { Location: '/admin' } }); }
    const sql = {
      hide: 'UPDATE results SET hidden = 1 WHERE id = ?',
      show: 'UPDATE results SET hidden = 0 WHERE id = ?',
      unname: 'UPDATE results SET name = NULL, name_key = NULL, claim = NULL, claim_key = NULL, owner = NULL WHERE id = ?',
      emulated: 'UPDATE results SET ruling = 1 WHERE id = ?',
      unmark: 'UPDATE results SET ruling = 0 WHERE id = ?',
      asfound: 'UPDATE results SET ruling = NULL WHERE id = ?',
      unlink: 'DELETE FROM links WHERE id = ?',
      delete: 'DELETE FROM results WHERE id = ? AND hidden <> 0',
    }[f.get('do')];
    if (!sql) return html('<p>Unknown action.</p>', 400);
    await env.DB.prepare(sql).bind(id).run();
    if (f.get('do') === 'delete') for (const t of ['facts', 'links']) await env.DB.prepare(`DELETE FROM ${t} WHERE id = ? AND id NOT IN (SELECT id FROM results)`).bind(id).run();
    return new Response(null, { status: 303, headers: { Location: here(pageOf(url)) } });
  }
  if (request.method !== 'GET') return html('<p>This does not work here.</p>', 405);

  const page = pageOf(url), all = "SELECT r.*, f.emulator, (SELECT GROUP_CONCAT(l.path, ' ') FROM links l WHERE l.id = r.id AND l.path <> '') AS links FROM results r LEFT JOIN facts f ON f.id = r.id ";
  await catchUp(env, decode);
  const { results } = await (sender ? env.DB.prepare(all + 'WHERE r.name_key = ? ORDER BY r.created DESC, r.id LIMIT ? OFFSET ?').bind(sender, PAGE + 1, page * PAGE)
    : env.DB.prepare(all + 'ORDER BY r.created DESC, r.id LIMIT ? OFFSET ?').bind(PAGE + 1, page * PAGE)).all();
  const button = (r, what, label) => `<button name="do" value="${what}">${label}</button>`;
  const rows = results.slice(0, PAGE).map(r => `<tr${r.hidden ? ' class="off"' : ''}>
<td>${esc(new Date(r.created).toISOString().slice(0, 16).replace('T', ' '))}</td>
<td><a href="${['report', 'picture'].includes(r.source) ? `/r/${esc(r.id)}` : `/#${esc(r.code)}`}">${esc(r.cpu || 'unknown')}</a></td><td>${esc(r.drive || '-')}</td>
<td>${r.name ? `<a href="/admin?name=${esc(encodeURIComponent(r.name_key))}">${esc(r.name)}</a>${r.owner ? ' (login)' : ''}` : r.claim ? `${esc(r.claim)} (not confirmed)` : '-'}</td>
<td>${esc(r.ip || '-')}</td><td class="ua">${esc(r.browser || '-')}</td>
<td>${r.source === 'dos' ? 'W key' : ['report', 'picture'].includes(r.source) ? r.source : 'web'}</td><td>${esc(r.sends)}</td><td>${r.hidden === 2 ? 'deleted by its owner' : r.hidden ? 'hidden' : 'public'}</td><td>${esc(tagOf(r) || '-')}<br><small>found: ${esc(r.emulator === '?' ? 'possible' : r.emulator || 'nothing')}, sender: ${r.said ? 'yes' : 'no'}${r.ruling === null ? '' : ', set here'}</small></td><td>${r.links ? r.links.split(' ').map(x => x === INTEGRATED ? 'integrated' : `<a href="${esc(address(x))}">${esc(x)}</a>`).join('<br>') : '-'}</td>
<td><form method="post" action="${esc(here(page))}"><input type="hidden" name="id" value="${esc(r.id)}">
${r.hidden ? button(r, 'show', 'Show again') + button(r, 'delete', 'Delete for good') : button(r, 'hide', 'Hide')}${r.name || r.claim ? button(r, 'unname', 'Remove the name') : ''}${r.owner ? button(r, 'forget', 'Delete the login') : ''}${r.ruling === 1 ? '' : button(r, 'emulated', 'Mark as emulated')}${r.ruling === 0 ? '' : button(r, 'unmark', 'No emulator tag')}${r.ruling === null ? '' : button(r, 'asfound', 'Tag as found')}${r.links ? button(r, 'unlink', 'Remove the links') : ''}</form></td></tr>`).join('');
  const named = []; if (!sender && !page) for (const [kind, title] of [['card', 'Video cards'], ['controller', 'Storage controllers']]) named.push([kind, title, await allNames(env, kind)]);
  return html(`<h1>${sender ? `Results of ${esc(sender)}` : 'Saved results'}</h1>
${sender ? '<p><a href="/admin">All results</a></p>' : ''}
<p>A hidden result stays hidden when it is sent again. A deleted one can come back that way. Only hidden results can be deleted. Deleting a login takes its name off all its results and frees the name. Times are UTC.</p>
<p>The emulator tag comes from what the machine showed and what the sender says. "Mark as emulated" and "No emulator tag" overrule both; "Tag as found" takes that back.</p>
${rows ? `<div class="scroll"><table><thead><tr><th>Saved</th><th>Processor</th><th>Drive</th><th>Name</th><th>IP address</th><th>Browser</th><th>From</th><th>Sent</th><th>State</th><th>Emulator</th><th>The Retro Web</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p>Nothing here.</p>'}
<p>${page ? `<a href="${esc(here(page - 1))}">Newer</a> ` : ''}${results.length > PAGE ? `<a href="${esc(here(page + 1))}">Older</a>` : ''}</p>
${named.map(([kind, title, all]) => all.length ? `<h1>${title} by PCI number</h1>
<p>SPEEDSYS has no name for these. The names come from the list of the PCI ID Project; one typed here goes first, and an empty one brings back the list's.</p>
<div class="scroll"><table><thead><tr><th>Number</th><th>Results</th><th>Name</th></tr></thead><tbody>${all.map(c => `<tr><td>${esc(c.id)}</td><td>${c.n}</td><td><form method="post" action="/admin"><input type="hidden" name="id" value="${esc(c.id)}"><input type="text" name="name" size="50" maxlength="100" aria-label="Name of ${esc(c.id)}" value="${esc(c.name || '')}"> <button name="do" value="${kind}">Save</button>${c.source === 'admin' ? ' typed here' : c.name ? '' : ' no name found'}</form></td></tr>`).join('\n')}</tbody></table></div>` : '').join('\n')}`);
}
const pageOf = url => Math.min(1e5, Math.max(0, parseInt(url.searchParams.get('page'), 10) || 0));
