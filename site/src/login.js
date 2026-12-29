/* Logins with an account somebody already has, only over HTTPS. Google or GitHub say
 * who it is; of that only their number for the account is kept, no e-mail address,
 * no real name and no password. Each one is offered when its two secrets are set.
 *
 *   GET /login?to=/r/ID         the choice
 *   GET /login/google?to=       to Google, and back to /login/google/done
 */
import { Refused, go, goodName, secure, visitor } from './common.js';

const DAYS = 90;
const text = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = n => text(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => text(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

async function ask(env, address, init) {
  const res = await (env.FETCH || fetch)(address, { ...init, headers: { Accept: 'application/json', 'User-Agent': 'speedsys-results', ...init.headers } });
  const a = await res.json().catch(() => null);
  if (!res.ok || !a || a.error) throw new Error(`${new URL(address).hostname}: ${res.status} ${a && a.error || ''}`);
  return a;
}
const form = f => ({ method: 'POST', body: new URLSearchParams(f), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

/* Each: label, address with its parameters, and who(), which returns the account's lasting number */
function providers(env) {
  const all = {};
  if (env.GOOGLE_ID && env.GOOGLE_SECRET) all.google = {
    label: 'Google', address: 'https://accounts.google.com/o/oauth2/v2/auth',
    more: { client_id: env.GOOGLE_ID, scope: 'openid profile', prompt: 'select_account' },
    async who(f) {
      const { id_token } = await ask(env, 'https://oauth2.googleapis.com/token', form({ ...f, client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_SECRET, grant_type: 'authorization_code' }));
      /* It comes straight from Google over HTTPS, so its signature needs no check */
      const t = JSON.parse(atob(id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (!['https://accounts.google.com', 'accounts.google.com'].includes(t.iss) || t.aud !== env.GOOGLE_ID || !(t.exp * 1000 > Date.now()) || t.nonce !== await sha(f.code_verifier))
        throw new Error('Google: wrong ID token');
      return t.sub;
    },
  };
  if (env.GITHUB_ID && env.GITHUB_SECRET) all.github = {
    label: 'GitHub', address: 'https://github.com/login/oauth/authorize',
    more: { client_id: env.GITHUB_ID, prompt: 'select_account' },   /* no scope: only what is public */
    async who(f) {
      const { access_token } = await ask(env, 'https://github.com/login/oauth/access_token', form({ ...f, client_id: env.GITHUB_ID, client_secret: env.GITHUB_SECRET }));
      return (await ask(env, 'https://api.github.com/user', { headers: { Authorization: `Bearer ${access_token}` } })).id;
    },
  };
  return { ...all, ...env.LOCAL_LOGIN };   /* from local.mjs, for trying it without Google or GitHub */
}
export const logins = env => Object.entries(providers(env)).map(([id, p]) => ({ id, label: p.label }));

/* __Host-: browsers take and send these only over HTTPS. On this PC there is no HTTPS. */
const cookieName = (url, n) => (url.protocol === 'https:' || !isLocal(url) ? '__Host-' : '') + n;
const isLocal = url => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
const cookie = (url, n, value, seconds) => `${cookieName(url, n)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${cookieName(url, n) === n ? '' : '; Secure'}`;
function readCookie(request, url, n) {
  for (const c of (request.headers.get('Cookie') || '').split(/;\s*/)) if (c.startsWith(cookieName(url, n) + '=')) return c.slice(c.indexOf('=') + 1);
  return '';
}

/* Only a page of this site */
export const inside = to => /^\/(?![/\\])[\x21-\x7e]{0,300}$/.test(to || '') && !to.includes('\\') ? to : '/me';
export const siteOf = url => isLocal(url) ? url.origin : `https://${url.host}`;

export async function login(request, env, url) {
  const [, , id, done] = url.pathname.split('/'), all = providers(env);
  const p = Object.hasOwn(all, id) ? all[id] : null;
  if (!p || (done !== undefined && done !== 'done')) throw new Refused(404, 'There is no such login.');
  const back = `${siteOf(url)}/login/${id}/done`;

  if (!done) {
    const state = random(18), verifier = random(32), challenge = await sha(verifier), to = new URL(p.address, url);
    const all = { ...p.more, response_type: 'code', redirect_uri: back, state, nonce: challenge, code_challenge: challenge, code_challenge_method: 'S256' };
    if (id === 'github') delete all.nonce;
    for (const k in all) to.searchParams.set(k, all[k]);
    return go(to.href, cookie(url, 'login', [id, state, verifier, encodeURIComponent(inside(url.searchParams.get('to')))].join('|'), 600));
  }

  const [with_, state, verifier, to] = readCookie(request, url, 'login').split('|'), forget = cookie(url, 'login', '', 0);
  if (url.searchParams.get('error')) return go('/login', forget);   /* the visitor said no */
  const code = url.searchParams.get('code');
  if (!state || with_ !== id || url.searchParams.get('state') !== state || !code) throw new Refused(400, 'This login has expired. Start it again.');
  if (!(await env.SAVE_LIMIT.limit({ key: visitor(request) })).success) throw new Refused(429, 'Too many at once. Wait a minute.');
  let sub;
  try { sub = await p.who({ code, redirect_uri: back, code_verifier: verifier }); } catch (e) { console.error(e.message); }
  if (!sub) throw new Refused(502, `${p.label} did not confirm the login. Try again.`);

  const now = Date.now(), who = `${id}:${sub}`;
  await env.DB.prepare('INSERT INTO accounts (id, login, created) VALUES (?, ?, ?) ON CONFLICT (login) DO NOTHING').bind(random(12), who, now).run();
  const a = await env.DB.prepare('SELECT id, name FROM accounts WHERE login = ?').bind(who).first();
  const token = random(32);
  await env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now).run();
  await env.DB.prepare('INSERT INTO sessions (token, account, expires) VALUES (?, ?, ?)').bind(await sha(token), a.id, now + DAYS * 864e5).run();
  const next = inside(decodeURIComponent(to));
  return go(a.name ? next : `/me?to=${encodeURIComponent(next)}`, forget, cookie(url, 'session', token, DAYS * 86400));
}

/* The account that is logged in: {id, name}, name is null until it is chosen; or null */
export async function account(request, env, url) {
  const token = secure(request, url) && readCookie(request, url, 'session');
  return token ? env.DB.prepare('SELECT a.id, a.name, a.name_key FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.token = ? AND s.expires > ?')
    .bind(await sha(token), Date.now()).first() : null;
}

export async function logout(request, env, url) {
  await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await sha(readCookie(request, url, 'session'))).run();
  return go('/', cookie(url, 'session', '', 0));
}

/* One name for each account and one account for each name */
export async function chooseName(env, me, text) {
  const n = goodName(text);
  await env.DB.prepare('UPDATE OR IGNORE accounts SET name = ?, name_key = ? WHERE id = ? AND name IS NULL').bind(n.name, n.key, me.id).run();
  const a = await env.DB.prepare('SELECT name, name_key FROM accounts WHERE id = ?').bind(me.id).first();
  if (!a || !a.name) throw new Refused(409, 'Somebody else has this name. Choose another one.');
  if (a.name_key !== n.key) throw new Refused(409, `Your name is already ${a.name}.`);
}

/* The results stay, without a name */
export async function forget(env, id) {
  await env.DB.prepare('UPDATE results SET owner = NULL, name = NULL, name_key = NULL WHERE owner = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM sessions WHERE account = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(id).run();
}
