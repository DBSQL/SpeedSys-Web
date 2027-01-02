/* Runs the site on this PC, without Cloudflare: http://localhost:8080
 * Settings (environment): PORT, HOST (0.0.0.0 lets other machines in), DATA (the
 * database file), ADMIN_PASSWORD. */
import http from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import './build.mjs';
import worker from './src/worker.js';

const at = p => fileURLToPath(new URL(p, import.meta.url));

/* What the Worker uses of Cloudflare's D1, rate limits and static files */
const database = db => ({
  prepare(sql) {
    const bind = (...a) => {
      const s = db.prepare(sql);
      return {
        first: async () => s.get(...a) ?? null,
        all: async () => ({ results: s.all(...a) }),
        run: async () => { s.run(...a); },
      };
    };
    return { bind, ...bind() };
  },
});
function limiter(limit) {
  let minute = 0, n = new Map();
  return {
    async limit({ key }) {
      const m = Math.floor(Date.now() / 6e4);
      if (m !== minute) { minute = m; n = new Map(); }
      n.set(key, (n.get(key) || 0) + 1);
      return { success: n.get(key) <= limit };
    },
  };
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.EXE': 'application/octet-stream' };
const ASSETS = {
  async fetch(request) {
    const file = normalize(join(at('dist'), new URL(request.url).pathname));
    try {
      if (!file.startsWith(at('dist')) || !TYPES[extname(file)]) throw 0;
      return new Response(readFileSync(file), { headers: { 'Content-Type': TYPES[extname(file)], 'Cache-Control': 'no-cache' } });
    } catch { return new Response(null, { status: 404 }); }
  },
};
/* A pretend login, so that logins can be tried without Google or GitHub. It can't get on
 * Cloudflare: settings there are texts, and this is a function. */
const LOCAL = { LOCAL_LOGIN: { test: { label: 'Pretend login (only on this PC)', address: '/pretend-login', more: {}, who: async ({ code }) => code } } };
function pretend(url, res) {
  const to = n => { const u = new URL('/login/test/done', url); u.searchParams.set('state', url.searchParams.get('state')); u.searchParams.set('code', n); return u.pathname + u.search.replace(/&/g, '&amp;'); };
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>Pretend login</title><link rel="stylesheet" href="/style.css"><main><h1>Who are you?</h1>${[1, 2, 3].map(n => `<p><a class="button" href="${to(n)}">Person ${n}</a></p>`).join('')}</main>`);
}
/* A server of its own, with its own database and limits; not listening yet */
export function site(data, ADMIN_PASSWORD, more = LOCAL) {
  const env = environment(data, ADMIN_PASSWORD, more);
  return http.createServer((req, res) => answer(req, res, env));
}
export function environment(data, ADMIN_PASSWORD, more) {
  if (data !== ':memory:') mkdirSync(dirname(data), { recursive: true });
  const db = new DatabaseSync(data);
  /* The indexes in schema.sql need these columns */
  const has = db.prepare('PRAGMA table_info(facts)').all(); if (has.length && !has.some(c => c.name === 'video_id')) db.exec('ALTER TABLE facts ADD COLUMN video_id TEXT');
  if (has.length && !has.some(c => c.name === 'storage_id')) db.exec('ALTER TABLE facts ADD COLUMN storage_id TEXT');
  db.exec(readFileSync(at('src/schema.sql'), 'utf8'));
  if (!db.prepare('PRAGMA table_info(results)').all().some(c => c.name === 'said')) db.exec(readFileSync(at('src/emulator.sql'), 'utf8'));
  if (!db.prepare('PRAGMA table_info(facts)').all().some(c => c.name === 'cpu_class')) db.exec(readFileSync(at('src/similar.sql'), 'utf8'));
  if (!db.prepare('PRAGMA table_info(results)').all().some(c => c.name === 'mhz')) db.exec(readFileSync(at('src/clock.sql'), 'utf8'));
  if (!db.prepare('PRAGMA table_info(facts)').all().some(c => c.name === 'transfer')) db.exec(readFileSync(at('src/bus.sql'), 'utf8'));
  if (!db.prepare('PRAGMA table_info(facts)').all().some(c => c.name === 'vga_kb')) db.exec(readFileSync(at('src/vga.sql'), 'utf8'));
  if (!db.prepare('PRAGMA table_info(facts)').all().some(c => c.name === 'fsb')) db.exec(readFileSync(at('src/fsb.sql'), 'utf8'));
  db.exec('INSERT OR IGNORE INTO facts (id, version) SELECT id, 0 FROM results');
  return { DB: database(db), ASSETS, SAVE_LIMIT: limiter(20), ADMIN_LIMIT: limiter(60), LOGIN_LIMIT: limiter(10), ADMIN_PASSWORD, ...more };
}
async function answer(req, res, env) {
  try {
    if (req.url.startsWith('/pretend-login?') && env.LOCAL_LOGIN) return pretend(new URL(req.url, `http://${req.headers.host}`), res);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) headers.set(k, String(v));
    headers.set('CF-Connecting-IP', req.socket.remoteAddress);
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {   /* the rest of a huge one is thrown away */
      const parts = []; let n = 0;
      for await (const p of req) if ((n += p.length) - p.length < 3e5) parts.push(p);
      body = Buffer.concat(parts);
    }
    const r = await worker.fetch(new Request(new URL(`http://${req.headers.host || 'localhost'}${req.url}`), { method: req.method, headers, body }), env);
    const cookies = r.headers.getSetCookie();
    res.writeHead(r.status, { ...Object.fromEntries(r.headers), ...(cookies.length && { 'set-cookie': cookies }) });
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { PORT = 8080, HOST = '127.0.0.1', DATA = at('data/results.db') } = process.env;
  const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString('base64url');
  site(DATA, password).listen(+PORT, HOST, () => console.log(`http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/  admin page: /admin` +
    (process.env.ADMIN_PASSWORD ? '' : `, password for this run: ${password}`)));
}
