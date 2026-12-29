/* Logins, only over HTTPS: with a name and a password, or with an account somebody already
 * has at Google, Microsoft, Apple or GitHub. Those say who it is; of that only their number
 * for the account is kept, no e-mail address and no real name. Each one is offered when
 * its secrets are set.
 *
 *   GET  /login?to=/r/ID        the choice
 *   GET  /login/google?to=      to Google, and back to /login/google/done
 *   POST /login/password        from public/password.js, as JSON: {do, name, key, fresh, code}
 *                               do: in, new, reset (with the recovery code) or change
 */
import { Refused, cleanName, go, goodName, secure, visitor } from './common.js';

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

/* What an ID token says. It comes straight from the provider over HTTPS, so its signature needs no check */
async function claims(id_token, aud, from, f) {
  const t = JSON.parse(atob(id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  if (!from(t) || t.aud !== aud || !(t.exp * 1000 > Date.now()) || t.nonce !== await sha(f.code_verifier)) throw new Error('wrong ID token');
  return t.sub;
}
/* Apple wants a new signed token in place of a secret, made with the key from its .p8 file */
async function appleSecret(env) {
  const now = Math.floor(Date.now() / 1000), part = o => text(new TextEncoder().encode(JSON.stringify(o)));
  const body = `${part({ alg: 'ES256', kid: env.APPLE_KEY_ID })}.${part({ iss: env.APPLE_TEAM, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: env.APPLE_ID })}`;
  const der = Uint8Array.from(atob(env.APPLE_KEY.replace(/-----[^-]+-----|\\n|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `${body}.${text(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body))))}`;
}

/* Each: label, address with its parameters, and who(), which returns the account's lasting number */
function providers(env) {
  const all = {};
  if (env.GOOGLE_ID && env.GOOGLE_SECRET) all.google = {
    label: 'Google', address: 'https://accounts.google.com/o/oauth2/v2/auth',
    more: { client_id: env.GOOGLE_ID, scope: 'openid profile', prompt: 'select_account' },
    async who(f) {
      const { id_token } = await ask(env, 'https://oauth2.googleapis.com/token', form({ ...f, client_id: env.GOOGLE_ID, client_secret: env.GOOGLE_SECRET, grant_type: 'authorization_code' }));
      return claims(id_token, env.GOOGLE_ID, t => ['https://accounts.google.com', 'accounts.google.com'].includes(t.iss), f);
    },
  };
  /* common: personal accounts and those of schools and companies. sub is the person's number for this site only. */
  if (env.MICROSOFT_ID && env.MICROSOFT_SECRET) all.microsoft = {
    label: 'Microsoft', address: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    more: { client_id: env.MICROSOFT_ID, scope: 'openid', response_mode: 'query', prompt: 'select_account' },
    async who(f) {
      const { id_token } = await ask(env, 'https://login.microsoftonline.com/common/oauth2/v2.0/token', form({ ...f, client_id: env.MICROSOFT_ID, client_secret: env.MICROSOFT_SECRET, grant_type: 'authorization_code' }));
      return claims(id_token, env.MICROSOFT_ID, t => /^[0-9a-f-]{36}$/.test(t.tid) && t.iss === `https://login.microsoftonline.com/${t.tid}/v2.0`, f);
    },
  };
  /* No scope, or else Apple would answer with a POST from its own site, which gets no cookies */
  if (env.APPLE_ID && env.APPLE_TEAM && env.APPLE_KEY_ID && env.APPLE_KEY) all.apple = {
    label: 'Apple', address: 'https://appleid.apple.com/auth/authorize', without: ['code_challenge', 'code_challenge_method'],
    more: { client_id: env.APPLE_ID, response_mode: 'query' },
    async who({ code, redirect_uri, code_verifier }) {
      const { id_token } = await ask(env, 'https://appleid.apple.com/auth/token', form({ code, redirect_uri, client_id: env.APPLE_ID, client_secret: await appleSecret(env), grant_type: 'authorization_code' }));
      return claims(id_token, env.APPLE_ID, t => t.iss === 'https://appleid.apple.com', { code_verifier });
    },
  };
  if (env.GITHUB_ID && env.GITHUB_SECRET) all.github = {
    label: 'GitHub', address: 'https://github.com/login/oauth/authorize', without: ['nonce'],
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
    for (const k of p.without || []) delete all[k];
    for (const k in all) to.searchParams.set(k, all[k]);
    return go(to.href, cookie(url, 'login', [id, state, verifier, encodeURIComponent(inside(url.searchParams.get('to')))].join('|'), 600));
  }

  const [with_, state, verifier, to] = readCookie(request, url, 'login').split('|'), forget = cookie(url, 'login', '', 0);
  if (url.searchParams.get('error')) return go('/login', forget);   /* the visitor said no */
  const code = url.searchParams.get('code');
  if (!state || with_ !== id || url.searchParams.get('state') !== state || !code) throw new Refused(400, 'This login has expired. Start it again.');
  if (!(await env.SAVE_LIMIT.limit({ key: visitor(request) })).success) throw new Refused(429, 'Too many at once. Wait a minute.');
  let sub;
  try { sub = await p.who({ code, redirect_uri: back, code_verifier: verifier }); } catch (e) { console.error(`${p.label}: ${e.message}`); }
  if (!sub) throw new Refused(502, `${p.label} did not confirm the login. Try again.`);

  const now = Date.now(), who = `${id}:${sub}`;
  await env.DB.prepare('INSERT INTO accounts (id, login, created) VALUES (?, ?, ?) ON CONFLICT (login) DO NOTHING').bind(random(12), who, now).run();
  const a = await env.DB.prepare('SELECT id, name FROM accounts WHERE login = ?').bind(who).first();
  const next = inside(decodeURIComponent(to));
  return go(a.name ? next : `/me?to=${encodeURIComponent(next)}`, forget, await begin(env, url, a.id));
}

/* The cookie of a new session */
async function begin(env, url, id) {
  const token = random(32), now = Date.now();
  await env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now).run();
  await env.DB.prepare('INSERT INTO sessions (token, account, expires) VALUES (?, ?, ?)').bind(await sha(token), id, now + DAYS * 864e5).run();
  return cookie(url, 'session', token, DAYS * 86400);
}

const MAX_NEW_A_DAY = 200;   /* new logins with a password, from everybody together */
/* 125 bits, without the letters that look like digits */
const recoveryCode = () => Array.from(crypto.getRandomValues(new Uint8Array(25)), x => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[x & 31]).join('').replace(/.{5}(?=.)/g, '$&-');
const plainCode = s => String(s).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

/* Returns {code}, the new recovery code if there is one, and the cookie */
export async function password(request, env, url, me, body) {
  let a = null;
  try { a = JSON.parse(body); } catch { /* not from the form */ }
  const kind = a && a.do, isKey = k => typeof k === 'string' && /^[\w-]{43}$/.test(k);
  const wantsKey = kind === 'in' || kind === 'change', wantsFresh = kind !== 'in';
  if (!['in', 'new', 'reset', 'change'].includes(kind) || typeof a.name !== 'string' || wantsKey && !isKey(a.key) || wantsFresh && !isKey(a.fresh)) throw new Refused(400, 'Use the form on this site.');
  const n = kind === 'new' ? goodName(a.name) : cleanName(a.name) || { key: '' };
  for (const key of [`from ${visitor(request)}`, `name ${n.key}`]) if (!(await env.LOGIN_LIMIT.limit({ key })).success) throw new Refused(429, 'Too many tries. Wait a minute.');

  const salt = random(16), code = wantsFresh ? recoveryCode() : null;
  let id;
  if (kind === 'new') {
    const { n: today } = await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts WHERE login LIKE 'name:%' AND created > ?").bind(Date.now() - 864e5).first();
    if (today >= MAX_NEW_A_DAY) throw new Refused(503, 'Too many new logins today. Try again tomorrow.');
    id = random(12);
    /* First the password: a login without one could never be used again */
    await env.DB.prepare('INSERT INTO passwords (account, salt, hash, recovery) VALUES (?, ?, ?, ?)').bind(id, salt, await sha(`${salt}:${a.fresh}`), await sha(plainCode(code))).run();
    await env.DB.prepare('INSERT OR IGNORE INTO accounts (id, login, created, name, name_key) VALUES (?, ?, ?, ?, ?)').bind(id, `name:${n.key}`, Date.now(), n.name, n.key).run();
    if (!await env.DB.prepare('SELECT 1 FROM accounts WHERE id = ?').bind(id).first()) {
      await env.DB.prepare('DELETE FROM passwords WHERE account = ?').bind(id).run();
      throw new Refused(409, 'Somebody else has this name. Choose another one.');
    }
  } else {
    const p = await env.DB.prepare('SELECT p.* FROM passwords p JOIN accounts a ON a.id = p.account WHERE a.login = ?').bind(`name:${n.key}`).first();
    const right = p && (kind === 'reset' ? await sha(plainCode(a.code || '')) === p.recovery : await sha(`${p.salt}:${a.key}`) === p.hash);
    if (!right || kind === 'change' && (!me || me.id !== p.account))
      throw new Refused(403, kind === 'reset' ? 'The name or the recovery code is wrong.' : kind === 'change' ? 'The password is wrong.' : 'The name or the password is wrong.');
    id = p.account;
    if (wantsFresh) {
      /* The old code in the condition: it works only once, also when used twice at the same time */
      await env.DB.prepare('UPDATE passwords SET salt = ?, hash = ?, recovery = ? WHERE account = ? AND recovery = ?').bind(salt, await sha(`${salt}:${a.fresh}`), await sha(plainCode(code)), id, p.recovery).run();
      if (!await env.DB.prepare('SELECT 1 FROM passwords WHERE account = ? AND salt = ?').bind(id, salt).first()) throw new Refused(409, 'The password was just changed. Log in again.');
      await env.DB.prepare('DELETE FROM sessions WHERE account = ?').bind(id).run();
    }
  }
  return { code, cookie: await begin(env, url, id) };
}

/* The account that is logged in: {id, name}, name is null until it is chosen; or null */
export async function account(request, env, url) {
  const token = secure(request, url) && readCookie(request, url, 'session');
  return token ? env.DB.prepare("SELECT a.id, a.name, a.name_key, a.login LIKE 'name:%' AS own FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.token = ? AND s.expires > ?")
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
  await env.DB.prepare('DELETE FROM passwords WHERE account = ?').bind(id).run();
  await env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(id).run();
}
