/* Tries both ways in. The groups run at the same time, each with its own server
 * and empty database, because the limits count per server. */
import net from 'node:net';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { full } from './encode.mjs';
import { environment, site as serve } from '../local.mjs';
import worker from '../src/worker.js';

const at = p => fileURLToPath(new URL(p, import.meta.url));
const codes = Object.fromEntries(readdirSync(at('codes')).map(f => [f, readFileSync(at('codes/' + f), 'latin1').trim().split('#').pop()]));
let failed = 0, done = 0;
const ok = (what, good, seen) => { done++; if (!good) { failed++; console.log('FAILED', what, seen ?? ''); } };

async function group(name, run) {
  const server = serve(':memory:', 'test-only');
  try {
    await new Promise((r, no) => server.listen(0, '127.0.0.1', r).once('error', no));
    const { port: PORT } = server.address(), site = `http://127.0.0.1:${PORT}`;
    await run(tools(PORT, site));
  } catch (e) { failed++; console.log('FAILED', name, e); }
  server.close(); server.closeAllConnections();
}

function tools(PORT, site) {
/* What net.h sends */
const dos = (code, host = `127.0.0.1:${PORT}`) => new Promise((done, no) => {
  const s = net.connect(PORT, '127.0.0.1'); let a = '';
  s.on('data', d => a += d).on('end', () => done(a)).on('error', no);
  s.write(`GET /?${code} HTTP/1.0\r\nHost: ${host}\r\nUser-Agent: SPEEDSYS/4.80\r\nConnection: close\r\n\r\n`);
});
const post = (body, origin = site) => fetch(site + '/api/results', { method: 'POST', body, headers: { Origin: origin } });
const auth = 'Basic ' + btoa('x:test-only');
const adm = (f, headers = {}) => fetch(site + '/admin', { redirect: 'manual', headers: { Authorization: auth, Origin: site, ...headers }, ...(f && { method: 'POST', body: new URLSearchParams(f) }) });
return { PORT, site, dos, post, adm };
}

const c = codes['f_ok.txt'];
await Promise.all([
group('good codes', async ({ site, dos, post }) => {
  const ids = {};
  for (const [f, code] of Object.entries(codes)) {
    const a = await dos(code); ids[f] = /\/r\/(\w{8})\r\n$/.exec(a)?.[1];
    ok(`W: ${f}`, /^HTTP\/1\.[01] 200 /.test(a) && ids[f], a);
    const r = await (await fetch(`${site}/api/results/${ids[f]}`)).json();
    ok(`${f} comes back the same`, r.code === code && r.source === 'dos', r);
  }
  const id = ids['f_ok.txt'];
  let r = await (await post(c)).json(); ok('the same code twice', r.id === id && r.isNew === false, r);
  r = await (await post('https://dbcc.net/#' + c.toLowerCase() + '&fbclid=abc')).json(); ok('the same with an address, small letters and an addition', r.id === id && !r.isNew, r);
  r = await (await post(full())).json(); ok('a new one from the web', r.isNew === true, r);
  for (const [n, v] of [[480, '4.80'], [48001, '4.80β1'], [48112, '4.81β12']]) {
    const p = await fetch(site + '/r/' + /\/r\/(\w{8})/.exec(await dos(full('VERSION ' + n, '', n)))[1]), t = await p.text();
    ok('version ' + v, t.includes('SPEEDSYS ' + v.replace('β', '&#946;') + '&nbsp;') && /charset=utf-8/i.test(p.headers.get('content-type')), t.match(/SPEEDSYS \d[^<]*/));
  }

}),
group('bad codes', async ({ dos, post, adm }) => {
  for (const [what, bad] of [['one character changed', c.slice(0, 99) + (c[99] === 'A' ? 'B' : 'A') + c.slice(100)], ['cut off', c.slice(0, -3)], ['without the CRC', c.slice(0, -6)],
    ['other characters', c + '<B>'], ['nothing', ''], ['bad escape', '%E0%A4%A'], ['only a word', 'HELLO']]) {
    ok(`web, ${what}: 400`, (await post(bad)).status === 400);
    if (bad) { const a = await dos(bad); ok(`W, ${what}: 400`, /^HTTP\/1\.[01] 400 /.test(a) || (bad.includes('<') && / 400 /.test(a)), a.slice(0, 60)); }
  }
  ok('too long: 413', (await post('A'.repeat(1e6))).status === 413);
  ok('another site: 403', (await post(c, 'https://example.org')).status === 403);
  ok('nothing was saved', !(await (await adm()).text()).includes('/#'));

}),
group('pages', async ({ site, adm }) => {
  let r = await fetch(`${site}/?${c}`, { redirect: 'manual' });
  ok('a browser at /?CODE is shown the result and saves nothing', r.status === 200 && (await r.text()).includes('action="/save"') && !(await (await adm()).text()).includes('/#'));
  r = await fetch(site + '/?utm_source=x'); ok('/?something else is the page', r.status === 200 && (await r.text()).includes('result.js'));
  const script = readFileSync(at('../public/result.js'), 'utf8'); ok('the script shows what style.css hides', script.includes("main.className = ''"));
  ok('no HTTPS rule for browsers', !r.headers.get('strict-transport-security'));
  ok('pages have a content policy', /default-src 'none'/.test(r.headers.get('content-security-policy')));
  ok('no files from outside', (await fetch(site + '/..%2f..%2fpackage.json')).status === 404 && (await fetch(site + '/x.js')).status === 404);

}),
group('admin', async ({ PORT, site, dos, post, adm }) => {
  const { id } = await (await post(c)).json();
  ok('admin needs the password', (await fetch(site + '/admin')).status === 401 && (await adm(null, { Authorization: 'Basic ' + btoa('x:no') })).status === 401);
  ok('admin from another site: 403', (await adm({ id, do: 'hide' }, { Origin: 'https://example.org' })).status === 403);
  const get = async () => (await fetch(`${site}/api/results/${id}`)).status;
  await adm({ id, do: 'delete' }); ok('a public result is not deleted', await get() === 200);
  ok('hide', (await adm({ id, do: 'hide' })).status === 303 && await get() === 404);
  ok('sent again it stays hidden, and the PC sees OK', / 200 /.test(await dos(c)) && await get() === 404);
  await adm({ id, do: 'show' }); ok('show again', await get() === 200);
  await adm({ id, do: 'hide' }); await adm({ id, do: 'delete' }); ok('delete', !(await (await adm()).text()).includes(id));
  await post(full()); const t = await (await adm()).text();
  ok('admin shows names as text', t.includes('&#60;IMG') && !t.includes('<IMG'));
  /* a public name over plain HTTP: the password is not even asked for */
  const plain = await new Promise(done => { const s = net.connect(PORT, '127.0.0.1'); let a = ''; s.on('data', d => a += d).on('end', () => done(a)); s.write('GET /admin HTTP/1.0\r\nHost: dbcc.net\r\n\r\n'); });
  ok('admin over plain HTTP goes to HTTPS', / 301 /.test(plain) && /location: https:\/\/dbcc\.net\/admin/i.test(plain), plain.slice(0, 200));
}),
group('old browsers', async ({ PORT, site, adm }) => {
  /* HTTP/1.0 with no Origin, no script, as Netscape or IE 5 would */
  const old = (method, path, f, more = '', host = 'dbcc.net') => new Promise((done, no) => {
    const s = net.connect(PORT, '127.0.0.1'), body = f ? String(new URLSearchParams(f)) : ''; let a = '';
    s.setEncoding('utf8'); s.on('data', d => a += d).on('end', () => done({ status: +a.slice(9, 12), to: /^location: (.*?)\r?$/im.exec(a)?.[1], text: a.slice(a.indexOf('\r\n\r\n') + 4), all: a })).on('error', no);
    s.write(`${method} ${path} HTTP/1.0\r\nHost: ${host}\r\nUser-Agent: Mozilla/3.0 (Win95; I)\r\n${more}${f ? `Content-Type: application/x-www-form-urlencoded\r\nContent-Length: ${body.length}\r\n` : ''}\r\n${body}`);
  });
  let r = await old('GET', '/'); ok('start page with both forms', r.status === 200 && r.text.includes('action="/show"') && r.text.includes('action="/find"'));
  const broken = c.replace(/(.{60})/g, '$1\r\n');   /* pasted with line breaks */
  r = await old('POST', '/show', { code: 'https://dbcc.net/#' + broken });
  ok('show', r.status === 200 && r.text.includes('INTEL PENTIUM 120 MHz') && r.text.includes('(assumed)') && r.text.includes('512 KB') && r.text.includes('Submit'), r.text.slice(0, 300));
  ok('showing saves nothing', !(await (await adm()).text()).includes('/#'));
  const code = /name="code" value="([^"]+)"/.exec(r.text)?.[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)); ok('the form holds the code', code === c);
  r = await old('POST', '/save', { code }); ok('save goes to the result', r.status === 302 && /^\/r\/\w{8}$/.test(r.to), r.all);
  const at = r.to, id = at.slice(3);
  r = await old('GET', at); ok('saved, asks for the name', r.status === 200 && r.text.includes('action="/name"') && r.text.includes('Drive speed') === false && r.text.includes('Linear read'), r.status);
  r = await old('POST', '/name', { id, name: 'Zo\u00eb 95' }); ok('name', r.status === 302 && r.to === at, r.all);
  r = await old('GET', at); ok('a name over HTTP stays private', r.text.includes('It is not public') && !/Zo/.test(r.text) && !r.text.includes('action="/name"'));
  let j = await (await fetch(`${site}/api/results/${id}`)).text(); ok('also for the script', !j.includes('Zo') && JSON.parse(j).waiting === true && !('claim' in JSON.parse(j)), j);
  ok('and it has no list', (await old('GET', '/u/zo%C3%AB%2095')).status === 404);
  ok('nobody else can name it, even over a secure connection', (await fetch(`${site}/api/results/${id}/name`, { method: 'POST', body: 'Thief', headers: { Origin: site } })).status === 409);
  ok('the admin page shows it', (await (await adm()).text()).includes('Zo&#235; 95 (not confirmed)') || (await (await adm()).text()).includes('Zo\u00eb 95 (not confirmed)'));
  await adm({ id, do: 'unname' });
  const here = `127.0.0.1:${PORT}`;
  r = await old('POST', '/name', { id, name: 'Zo\u00eb 95' }, '', here); r = await old('GET', at, null, '', here);
  ok('a name over a secure one is shown, in ASCII', r.text.includes('Zo&#235; 95') && !r.text.includes('action="/name"') && !/[^\x00-\x7f]/.test(r.text));
  r = await old('GET', '/find?name=zo%C3%AB+95'); ok('find', r.status === 302, r.all);
  r = await old('GET', r.to); ok('all results of the name', r.status === 200 && r.text.includes(at), r.text);
  r = await old('GET', '/find?name='); r = await old('GET', r.to); ok('find nothing: a page', r.status === 404 && r.text.includes('<h1>'));
  r = await old('POST', '/save', { code: c.slice(0, -6) }); ok('without the CRC: a page with 400', r.status === 400 && r.text.includes('Start page'));
  r = await old('POST', '/save', { code: c }, 'Origin: https://example.org\r\n'); ok('a form elsewhere (Origin): 403', r.status === 403);
  r = await old('POST', '/save', { code: c }, 'Origin: null\r\n'); ok('a hidden form elsewhere: 403', r.status === 403);
  r = await old('POST', '/save', { code: c }, 'Referer: http://example.org/x\r\n'); ok('a form elsewhere (Referer): 403', r.status === 403);
  r = await old('GET', '/?' + full()); ok('names stay text', r.status === 200 && !/<(img|b>1999|u>ssd|i>part)/i.test(r.text) && !/<script>/i.test(r.text) && r.text.includes('&#60;IMG'));
}),
group('names', async ({ site, post, adm, dos }) => {
  const name = (id, n, origin = site) => fetch(`${site}/api/results/${id}/name`, { method: 'POST', body: n, headers: { Origin: origin } });
  const list = async n => { const r = await fetch(`${site}/api/names/${encodeURIComponent(n)}`); return r.status === 200 ? r.json() : r.status; };
  const ids = [];
  for (const k of Object.values(codes).slice(0, 2)) ids.push((await (await post(k)).json()).id);
  ids.push(/\/r\/(\w{8})/.exec(await dos(full('NAMED LATER')))[1]);
  ok('no name yet', await list('Retro Fan') === 404 && (await (await fetch(`${site}/api/results/${ids[0]}`)).json()).name === null);
  const secret = JSON.stringify([await (await fetch(`${site}/api/results/${ids[2]}`)).json()]), page = await (await adm()).text();
  ok('IP address and browser are on the admin page', page.includes('127.0.0.1') && page.includes('SPEEDSYS/4.80') && page.includes('node'));
  ok('and nowhere else', !/127\.0\.0\.1|SPEEDSYS\/4|"ip"|browser/.test(secret));
  ok('name one', (await name(ids[0], '  Retro   Fan ')).status === 200);
  await name(ids[2], 'RETRO FAN'); await name(ids[1], 'Zo\u00eb');
  let l = await list('retro fan');
  ok('all results of a name, in any case, also from W', l.results?.length === 2 && l.results.every(r => r.id !== ids[1]) && l.more === false && Object.keys(l.results[0]).join() === 'id,created,source,cpu,drive', l);
  ok('letters beyond ASCII', (await list('zo\u00cb')).results?.length === 1);
  ok('the first name stays', (await name(ids[0], 'Somebody else')).status === 409 && (await name(ids[0], 'retro fan')).status === 200);
  ok('sent again it knows the name', (await (await post(Object.values(codes)[0])).json()).name === 'Retro Fan');
  for (const bad of ['', '   ', '<b>x</b>', 'me@example.org', 'x'.repeat(31), '\u202eabc', '-x']) ok(`no such name: ${JSON.stringify(bad)}`, (await name(ids[1], bad)).status === 400);
  ok('from another site: 403', (await name(ids[1], 'X', 'https://example.org')).status === 403);
  ok('no such result: 404', (await name('00000000', 'X')).status === 404);
  await adm({ id: ids[0], do: 'hide' }); ok('a hidden result is not listed', (await list('retro fan')).results?.length === 1);
  const all = await (await fetch(site + '/admin?name=retro%20fan', { headers: { Authorization: 'Basic ' + btoa('x:test-only') } })).text();
  ok('admin sees all of a name', all.includes(ids[0]) && all.includes(ids[2]) && !all.includes(ids[1]));
  await adm({ id: ids[2], do: 'unname' }); ok('admin removes a name', await list('retro fan') === 404);
}),
group('logins', async () => {
  /* The worker itself, as https://dbcc.net, with stand-ins for Google and GitHub */
  const people = {}; let last, spoil = {};
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const FETCH = async (address, init) => {
    const f = init.body && Object.fromEntries(init.body);
    if (address === 'https://oauth2.googleapis.com/token') {
      const p = people[f.code]; last = f;
      if (!p || f.client_secret !== 'gs') return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return Response.json({ id_token: `x.${b64({ iss: 'https://accounts.google.com', aud: 'gi', exp: Date.now() / 1000 + 60, sub: p.sub, nonce: p.nonce, email: 'secret@example.org', name: 'Real Name', ...spoil })}.x` });
    }
    if (address === 'https://github.com/login/oauth/access_token') return Response.json(f.client_secret === 'hs' && f.code_verifier ? { access_token: 't' + f.code } : { error: 'bad' });
    if (address === 'https://api.github.com/user') return Response.json({ id: +init.headers.Authorization.slice(8), login: 'octo', email: 'secret@example.org' });
    throw new Error(address);
  };
  const env = environment(':memory:', 'test-only', { GOOGLE_ID: 'gi', GOOGLE_SECRET: 'gs', GITHUB_ID: 'hi', GITHUB_SECRET: 'hs', FETCH });
  let ip = 0;
  /* One browser with its cookies */
  const browser = (base = 'https://dbcc.net') => {
    const jar = {}, me = '10.0.0.' + ++ip;
    const go = async (path, f, more = {}) => {
      const r = await worker.fetch(new Request(base + path, { method: f === undefined ? 'GET' : 'POST', body: f && typeof f === 'object' ? new URLSearchParams(f) : f,
        headers: { 'CF-Connecting-IP': me, 'User-Agent': 'Mozilla/5.0', Cookie: Object.entries(jar).map(x => x.join('=')).join('; '), ...(f !== undefined && { Origin: base }), ...more } }), env);
      for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) delete jar[k]; else jar[k] = v; go.set = c; }
      return { status: r.status, to: r.headers.get('Location'), text: await r.text() };
    };
    go.jar = jar;
    go.login = async (sub, to = '/me', how = 'google') => {
      const u = new URL((await go(`/login/${how}?to=${encodeURIComponent(to)}`)).to), q = u.searchParams, code = how === 'google' ? 'c' + sub : String(sub);
      people[code] = { sub, nonce: q.get('nonce') };
      return { ...await go(`/login/${how}/done?code=${code}&state=${encodeURIComponent(q.get('state'))}`), u };
    };
    return go;
  };
  const list = Object.values(codes), api = async (b, p, f) => { const r = await b(p, f); return { ...r, ...JSON.parse(r.text) }; };
  const ann = browser(), bob = browser(), guest = browser(), old = browser('http://dbcc.net');

  let r = await guest('/me'); ok('/me needs a login', r.status === 302 && r.to === '/login');
  r = await guest('/login'); ok('both are offered', r.text.includes('/login/google?') && r.text.includes('/login/github?') && !r.text.includes('Pretend'));
  r = await old('/me'); ok('over HTTP: to HTTPS', r.status === 302 && r.to === 'https://dbcc.net/me', r);
  r = await old('/login/google'); ok('a login never starts over HTTP', r.to === 'https://dbcc.net/login/google' && !Object.keys(old.jar).length);
  ok('its forms do not work over HTTP', (await old('/claim', { id: 'x' })).status === 403);

  r = await ann.login(111, '/u/x'); const q = r.u.searchParams;
  ok('what Google is asked', r.u.origin === 'https://accounts.google.com' && q.get('redirect_uri') === 'https://dbcc.net/login/google/done' && q.get('scope') === 'openid profile' && q.get('code_challenge_method') === 'S256' && last.code_verifier.length === 43, r.u.href);
  ok('a new login chooses a name first', r.status === 302 && r.to === '/me?to=%2Fu%2Fx', r);
  ok('the cookie is only for HTTPS and not for scripts', /^__Host-session=.*; Path=\/; HttpOnly; SameSite=Lax; .*Secure/.test(ann.set), ann.set);
  r = await ann('/me?to=%2Fu%2Fx'); ok('asks for the name', r.text.includes('action="/me"') && r.text.includes('value="/u/x"'));
  r = await ann('/me', { name: 'Ann', to: '/u/x' }); ok('and goes on', r.to === '/u/x');
  ok('the name stays', (await ann('/me', { name: 'Other' })).status === 409);
  await bob.login(222, '/me', 'github'); ok('GitHub works', (await bob('/me')).text.includes('You are logged in'));
  ok('one name, one login', (await bob('/me', { name: 'ANN' })).status === 409); await bob('/me', { name: 'Bob' });
  ok('/api/me', (await api(ann, '/api/me')).name === 'Ann' && (await api(guest, '/api/me')).in === false);
  const again = browser(); r = await again.login(111, '/r/abc'); ok('the same person again', r.to === '/r/abc' && (await api(again, '/api/me')).name === 'Ann');
  const db = JSON.stringify([(await env.DB.prepare('SELECT * FROM accounts').bind().all()).results, (await env.DB.prepare('SELECT * FROM sessions').bind().all()).results]);
  ok('no address, real name or cookie is kept', !/secret|Real Name|octo/.test(db) && !db.includes(ann.jar['__Host-session']) && db.includes('google:111') && db.includes('github:222'), db);

  /* results */
  r = await api(ann, '/api/results', list[0]); ok('a new result gets the name at once', r.name === 'Ann' && r.owned === true, r); const first = r.id;
  r = await api(bob, `/api/results/${first}/claim`, ''); ok('nobody else can claim it', r.status === 409, r);
  const w = async code => (await worker.fetch(new Request(`http://dbcc.net/?${code}`, { headers: { 'User-Agent': 'SPEEDSYS/4.80' } }), env)).text().then(t => /\/r\/(\w{8})/.exec(t)[1]);
  const sent = await w(list[1]); r = await old('/name', { id: sent, name: 'Ann' });
  ok('its owner sees it waiting', (await ann('/me')).text.includes(`value="${sent}"`) && !(await bob('/me')).text.includes(sent) && !(await guest(`/r/${sent}`)).text.includes('Ann<'));
  ok('claiming needs a login', (await guest(`/api/results/${sent}/claim`, 'Ann')).status === 401 && (await guest('/claim', { id: sent, name: 'Ann' })).to === '/login');
  ok('and the right name', (await bob(`/api/results/${sent}/claim`, '')).status === 409 && (await bob(`/api/results/${sent}/claim`, 'Annie')).status === 409);
  ok('not from another site', (await ann('/claim', { id: sent }, { Origin: 'https://example.org' })).status === 403 && (await ann('/claim', { id: sent }, { Origin: 'http://dbcc.net' })).status === 403 && (await ann(`/api/results/${sent}/claim`, '', { Origin: 'http://dbcc.net' })).status === 403);
  r = await ann('/claim', { id: sent, to: '/me' }); ok('claimed: public', r.to === '/me' && (await api(guest, `/api/results/${sent}`)).name === 'Ann' && (await api(guest, '/api/names/ann')).results.length === 2);
  const typed = await w(list[2]); await old('/name', { id: typed, name: 'My 486' });
  r = await api(bob, `/api/results/${typed}/claim`, 'my  486'); ok('claimed with the name given over HTTP', r.name === 'Bob' && r.owned && !(await guest(`/r/${typed}`)).text.includes('486<'), r);
  const free = await w(list[3]); ok('one without a name', (await api(bob, `/api/results/${free}/claim`, '')).owned === true);

  /* names without a login */
  const g1 = (await api(guest, '/api/results', full('ONE'))).id;
  r = await api(guest, `/api/results/${g1}/name`, 'Bob'); ok('the name of a login needs that login', r.status === 409 && /log in/.test(r.error), r);
  await guest(`/api/results/${g1}/name`, 'Cat'); ok('another name works, not confirmed', (await guest(`/r/${g1}`)).text.includes('(not confirmed)') && (await api(guest, '/api/names/cat')).owned === false);
  const cat = browser(); await cat.login(333); await cat('/me', { name: 'Cat' });
  ok('once a login has it, its list holds only its own', (await guest('/u/cat')).status === 404 && (await cat('/me')).text.includes(`value="${g1}"`));
  ok('others can not claim it', (await bob(`/api/results/${g1}/claim`, 'cat')).status === 409);
  await cat('/claim', { id: g1 }); ok('its owner can', (await api(guest, '/api/names/cat')).owned === true && !(await guest(`/r/${g1}`)).text.includes('(not confirmed)'));

  /* wrong logins */
  const x = browser(); const u = new URL((await x('/login/google')).to); people.cx = { sub: 9, nonce: u.searchParams.get('nonce') };
  ok('wrong state', (await x('/login/google/done?code=cx&state=no')).status === 400);
  ok('a login somebody else started', (await browser()('/login/google/done?code=cx&state=' + u.searchParams.get('state'))).status === 400);
  ok('started with the other one', (await x('/login/github/done?code=cx&state=' + u.searchParams.get('state'))).status === 400);
  for (const s of [{ aud: 'other' }, { iss: 'https://evil.example' }, { exp: 1 }, { nonce: 'other' }]) { spoil = s; ok(`refused: ${JSON.stringify(s)}`, (await browser().login(9)).status === 502); } spoil = {};
  ok('unknown ones', (await x('/login/test')).status === 404 && (await x('/login/constructor')).status === 404 && (await x('/login/google/x')).status === 404);
  for (const to of ['//evil.example', 'https://evil.example', '/\\evil.example', '/x\r\nSet-Cookie: a=b']) { const b = browser(); ok(`no way to ${JSON.stringify(to)}`, (await b.login(111, to)).to === '/me'); }
  ok('a made-up cookie', (await worker.fetch(new Request('https://dbcc.net/me', { headers: { Cookie: '__Host-session=abc' } }), env)).headers.get('Location') === '/login');
  ok('a login cookie over HTTP does nothing', (await worker.fetch(new Request('http://dbcc.net/api/me', { headers: { Cookie: `__Host-session=${ann.jar['__Host-session']}` } }), env)).json().then ? (await (await worker.fetch(new Request('http://dbcc.net/api/me', { headers: { Cookie: `__Host-session=${ann.jar['__Host-session']}` } }), env)).json()).in === false : false);

  /* the end */
  const kept = again.jar['__Host-session']; await again('/logout', {}); again.jar['__Host-session'] = kept;
  ok('logged out for good', (await again('/me')).to === '/login' && (await ann('/me')).status === 200);
  await env.DB.prepare('UPDATE sessions SET expires = ?').bind(1).run(); ok('it expires', (await cat('/me')).to === '/login');
  await ann.login(111); await ann('/forget', {});
  ok('deleted: results stay without the name', (await api(guest, `/api/results/${first}`)).name === null && (await guest('/u/ann')).status === 404 && !(await env.DB.prepare('SELECT 1 FROM accounts WHERE name_key = ?').bind('ann').first()));
  const admin = f => worker.fetch(new Request('https://dbcc.net/admin', { method: 'POST', body: new URLSearchParams(f), headers: { Origin: 'https://dbcc.net', Authorization: 'Basic ' + btoa('x:test-only') } }), env);
  await admin({ id: typed, do: 'unname' }); ok('admin takes one result back', (await api(guest, `/api/results/${typed}`)).owned === false && (await api(guest, `/api/results/${free}`)).name === 'Bob');
  await admin({ id: free, do: 'forget' }); ok('admin deletes a login', (await api(guest, `/api/results/${free}`)).name === null && !(await env.DB.prepare('SELECT 1 FROM accounts WHERE name_key = ?').bind('bob').first()));
  const none = environment(':memory:', 'x', {}); const no = await worker.fetch(new Request('https://dbcc.net/login'), none); ok('without secrets: no logins', (await no.text()).includes('not set up yet'));
}),
group('limit', async ({ dos }) => {
  /* 45: a new minute can start in between, and then one of the two still gets more than 20 */
  let seen = 0; for (let i = 0; i < 45; i++) if (/ 429 /.test(await dos(c))) seen++; ok('too many: 429', seen > 0);
})]);
console.log(failed ? `${failed} of ${done} FAILED` : `all ${done} passed`);
process.exitCode = failed ? 1 : 0;
