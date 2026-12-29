/* Tries both ways in. The groups run at the same time, each with its own server
 * and empty database, because the limits count per server. */
import net from 'node:net';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { full, report } from './encode.mjs';
import { clean, codeIn, parse } from '../public/report.js';
import { keyOf } from '../public/name.js';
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
group('text reports', async ({ PORT, site, post, adm }) => {
  const t = report(), r = parse(clean(t)), json = JSON.stringify(r);
  const at = p => p.split('.').reduce((o, k) => o?.[k], r);
  for (const [p, v] of Object.entries({ version: '4.78', 'cpu.name': 'Test Pentium(r) III-X', 'cpu.mhz': 1063, 'cpu.cpuid': '06B1', 'cpu.multiplier': 5.5, 'cpu.benchmark': 1233.63, memoryMB: 256, 'cacheKB.1': 512, memoryBandwidth: 996.63,
    bios: 'Test BIOS v1', biosDate: '12/31/03', board: 'Board 0744', chipset: 'Chip 830', os: 'PC-DOS 6.00', video: 'Video M6', 'disk.model': 'DISK MK-2', 'disk.sizeMB': 19077, 'disk.test': 'full', 'disk.averageSeekMs': 14.32, 'disk.maxSeekMs': 22.07,
    'disk.verify.max': 11878, 'disk.read.average': 9299, 'disk.write.average': 8000, 'disk.index': 288.92, 'disk.firmware': 'M1.42 A', 'disk.dma': 'UDMA 5', 'memory.read.cache.1': 937.6, 'memory.write.memory': 386.82, 'memory.moveMMX.cache.0': 1635.9,
    'modules.length': 1, 'modules.0.sizeMB': 256, 'modules.0.part': 'KVR-1', 'modules.0.cycleNs': 7.5, 'pci.length': 2, 'pci.0.subVendor': '0E11', 'pci.0.subDevice': '0030', 'pci.1.subVendor': null }))
    ok(`report: ${p}`, at(p) === v, at(p));
  const ctrl = x => parse(clean(t.replace('End of report', 'Additional Tests\n\n' + x + '\nEnd of report'))).storage; ok('the storage controller', ctrl('Storage Ctrl      : OPTi 82C611') === 'OPTi 82C611' && ctrl('VLB IDE           : QDI QD6500') === 'QDI QD6500' && r.storage === '');
  ok('no private line is kept', !/SECRET/i.test(clean(t)) && !/SECRET/i.test(json), clean(t));
  ok('cleaning twice changes nothing', clean(clean(t)) === clean(t));
  for (const [what, other] of [['Windows line ends', t.replace(/\n/g, '\r\n')], ['frames after a conversion', t.replace(/[^\x00-\x7f]/g, '-')], ['text around it', 'Hello!\n> ' + t + '\nBye']]) ok(`the same with ${what}`, clean(other) === clean(t));
  ok('a beta', parse(clean(t.replace('Ver 4.78', 'Ver 4.80\xe11'))).version === '4.80\u03b21' && parse(clean(t.replace('Ver 4.78', 'Ver 4.80\u03b21'))).beta === 1);

  let a = await (await post(t)).json(); const id = a.id;
  ok('a report is saved', a.isNew === true, a);
  a = await (await post(clean(t))).json(); ok('and what the browser sends is the same one', a.id === id && !a.isNew, a);
  a = await (await fetch(`${site}/api/results/${id}`)).json(); ok('only the known lines are saved', a.source === 'report' && a.code === clean(t), a);
  let p = await (await fetch(`${site}/r/${id}`)).text(); ok('its page', /Nobody can tell/.test(p) && p.includes('Test Pentium(r) III-X 1063 MHz') && p.includes('1,020.19') && !/SECRET/i.test(p), p);
  p = await (await adm()).text(); ok('admin', p.includes(`href="/r/${id}"`) && p.includes('<td>report</td>'));

  /* With the code: the same result as the QR code's */
  const code = full('IN A REPORT'), put = c => t.replace('End of report', () => `Result code:\n${c.match(/.{1,75}/g).join('\n')}\n\nEnd of report`);
  ok('the code in a report', codeIn(put(code)) === code);
  a = await (await post(put(code))).json(); const b = await (await post(code)).json(); ok('a report with a code is that code', a.isNew && a.id === b.id && !b.isNew, [a, b]);
  a = await (await fetch(`${site}/api/results/${a.id}`)).json(); ok('and counts as checked', a.source === 'web' && a.code === code, a);
  for (const [what, x] of [['a damaged code', put(code.slice(0, 99) + (code[99] === 'A' ? 'B' : 'A') + code.slice(100))], ['small letters in the code', put(code.toLowerCase())], ['an empty code', t.replace('End of report', 'Result code:\n\nEnd of report')],
    ['no end', t.slice(0, t.indexOf('End of'))], ['no processor', t.replace(/^Processor .*/m, '')], ['4.77', t.replace('4.78', '4.77')], ['9999 drives', t.replace('End of report', 'Additional Tests\n' + 'Option ROM : X\n'.repeat(999) + 'End of report')]]) {
    const res = await post(x); ok(`report, ${what}: 400`, res.status === 400, await res.text());
  }
  ok('names in a report stay text', !/<script>/i.test(await (await fetch(`${site}/r/${(await (await post(report('<SCRIPT>ALERT(1)</SCRIPT>'))).json()).id}`)).text()));

  /* The file form of the simple page */
  const send = (bytes, name = 'report') => { const f = new FormData(); f.append(name, new Blob([bytes]), 'SSTREP00.TXT'); return fetch(site + '/show', { method: 'POST', body: f, headers: { Origin: site } }); };
  const bytes = Uint8Array.from(t.replace(/\n/g, '\r\n'), c => c.charCodeAt(0));
  let res = await send(bytes); p = await res.text(); ok('a file is shown', res.status === 200 && p.includes('action="/save"') && p.includes('Test Pentium') && !/SECRET/i.test(p), p);
  const hidden = /name="code" value="([^"]*)"/.exec(p)[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
  res = await fetch(site + '/save', { method: 'POST', redirect: 'manual', headers: { Origin: site }, body: new URLSearchParams({ code: hidden.replace(/\n/g, '\r\n') }) });
  ok('and saved from there as the same one', res.headers.get('location') === `/r/${id}`, res.headers.get('location'));
  ok('a picture: 400', (await send(new Uint8Array(5000))).status === 400); ok('no file: 400', (await send(bytes, 'x')).status === 400 && (await send('')).status === 400);
  ok('a file too long: 413', (await send(new Uint8Array(1e5))).status === 413);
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
  const none = environment(':memory:', 'x', {}); const no = await worker.fetch(new Request('https://dbcc.net/login'), none); const nt = await no.text(); ok('without secrets: only passwords', nt.includes('id="password"') && !nt.includes('With an account'));
}),
group('Microsoft and Apple', async () => {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), sent = {}; let token = {};
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const APPLE_KEY = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64').replace(/.{64}/g, '$&\n')}\n-----END PRIVATE KEY-----`;
  const FETCH = async (address, init) => {
    sent.address = address; sent.f = Object.fromEntries(init.body);
    return Response.json({ id_token: `x.${b64({ exp: Date.now() / 1000 + 60, email: 'secret@example.org', ...token })}.x` });
  };
  const env = environment(':memory:', 'x', { MICROSOFT_ID: 'mi', MICROSOFT_SECRET: 'ms', APPLE_ID: 'ai', APPLE_TEAM: 'TEAM', APPLE_KEY_ID: 'KEY', APPLE_KEY, FETCH });
  const at = (path, cookie = '') => worker.fetch(new Request('https://dbcc.net' + path, { headers: { Cookie: cookie, 'CF-Connecting-IP': path.slice(0, 12) + Math.random() } }), env);
  const go = async (how, t) => {
    const a = await at(`/login/${how}?to=/u/x`), q = new URL(a.headers.get('Location')).searchParams;
    token = { aud: how === 'apple' ? 'ai' : 'mi', sub: 'person', nonce: q.get('nonce'), ...t };
    const b = await at(`/login/${how}/done?code=c&state=${q.get('state')}`, a.headers.getSetCookie()[0].split(';')[0]);
    return { status: b.status, to: b.headers.get('Location'), q, start: a.headers.get('Location') };
  };
  const page = await (await at('/login')).text(); ok('both are offered', page.includes('/login/microsoft?') && page.includes('/login/apple?') && !page.includes('/login/google?'));
  const tid = '9188040d-6c67-4c5b-b112-36a304b66dad', iss = `https://login.microsoftonline.com/${tid}/v2.0`;
  let r = await go('microsoft', { iss, tid });
  ok('Microsoft', r.to === '/me?to=%2Fu%2Fx' && r.start.startsWith('https://login.microsoftonline.com/common/oauth2/v2.0/authorize?') && r.q.get('scope') === 'openid' && r.q.get('code_challenge_method') === 'S256' && sent.f.client_secret === 'ms' && sent.f.code_verifier, r);
  for (const t of [{ iss: iss.replace('91', '92'), tid }, { iss: 'https://login.microsoftonline.com/x/v2.0', tid: 'x' }, { iss, tid, aud: 'ai' }, { iss, tid, nonce: 'no' }, { iss, tid, exp: 1 }]) ok(`Microsoft refused: ${JSON.stringify(t)}`, (await go('microsoft', t)).status === 502);
  r = await go('apple', { iss: 'https://appleid.apple.com' });
  ok('Apple', r.to === '/me?to=%2Fu%2Fx' && r.start.startsWith('https://appleid.apple.com/auth/authorize?') && r.q.get('response_mode') === 'query' && !r.q.has('scope') && !r.q.has('code_challenge') && !sent.f.code_verifier && sent.address === 'https://appleid.apple.com/auth/token', r);
  const [h, p, sign] = sent.f.client_secret.split('.'), claims = JSON.parse(Buffer.from(p, 'base64url'));
  ok('Apple: the signed secret', await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(sign, 'base64url'), Buffer.from(`${h}.${p}`)) && JSON.parse(Buffer.from(h, 'base64url')).kid === 'KEY' && claims.iss === 'TEAM' && claims.sub === 'ai' && claims.exp - claims.iat === 300, claims);
  for (const t of [{ iss: 'https://evil.example' }, { iss: 'https://appleid.apple.com', aud: 'mi' }, { iss: 'https://appleid.apple.com', nonce: 'no' }]) ok(`Apple refused: ${JSON.stringify(t)}`, (await go('apple', t)).status === 502);
  const db = JSON.stringify((await env.DB.prepare('SELECT * FROM accounts').bind().all()).results); ok('two people, no address', /microsoft:person/.test(db) && /apple:person/.test(db) && !/secret@/.test(db), db);
}),
group('passwords', async () => {
  const env = environment(':memory:', 'test-only', {}), K = c => c.repeat(43); let ip = 0;
  const limits = env.LOGIN_LIMIT; env.LOGIN_LIMIT = { limit: async () => ({ success: true }) };   /* many tries with one name, on purpose */
  const browser = (base = 'https://dbcc.net') => {
    let cookie = '';
    const go = async (path, body, more = {}) => {
      const r = await worker.fetch(new Request(base + path, { method: body === undefined ? 'GET' : 'POST', body: body && typeof body === 'object' && !(body instanceof URLSearchParams) ? JSON.stringify(body) : body,
        headers: { 'CF-Connecting-IP': '10.1.' + (ip++ >> 8) + '.' + (ip & 255), Cookie: cookie, ...(body !== undefined && { Origin: base }), ...more } }), env);
      for (const c of r.headers.getSetCookie()) cookie = c.split(';')[0];
      const text = await r.text(); let a = {}; try { a = JSON.parse(text); } catch { /* a page */ }
      return { status: r.status, text, to: r.headers.get('Location'), ...a };
    };
    go.pw = (kind, f, more) => go('/login/password', { do: kind, ...f }, more);
    go.who = async () => (await go('/api/me')).name;
    return go;
  };
  const ann = browser(), other = browser(), eve = browser();
  let r = await ann.pw('new', { name: 'Ann B', fresh: K('a') }); const code = r.code;
  ok('a new login', r.status === 200 && /^([0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{5}$/.test(code) && await ann.who() === 'Ann B', r);
  ok('its page', /data-name="Ann B"/.test((await ann('/me')).text));
  for (const name of ['ann b', 'ANN  B']) ok(`the name ${name} is taken`, (await eve.pw('new', { name, fresh: K('e') })).status === 409);
  r = await other.pw('in', { name: 'ann  b', key: K('a') }); ok('log in elsewhere', r.status === 200 && r.code === null && await other.who() === 'Ann B', r);
  ok('a wrong password', (await eve.pw('in', { name: 'Ann B', key: K('b') })).status === 403 && await eve.who() === null);
  const no = await eve.pw('in', { name: 'Nobody', key: K('b') }); ok('an unknown name says the same', no.status === 403 && /name or the password/.test(no.error));
  for (const f of [{ name: 'Ann B' }, { name: 'Ann B', key: 'short' }, { name: 7, key: K('a') }, { name: 'Ann B', key: [K('a')] }]) ok(`refused: ${JSON.stringify(f).slice(0, 40)}`, (await eve.pw('in', f)).status === 400);
  ok('not JSON', (await eve('/login/password', 'do=in')).status === 400 && (await eve.pw('constructor', { name: 'x', key: K('a'), fresh: K('a') })).status === 400);
  ok('from another site', (await eve.pw('in', { name: 'Ann B', key: K('a') }, { Origin: 'https://example.org' })).status === 403);
  ok('over HTTP', (await browser('http://dbcc.net').pw('in', { name: 'Ann B', key: K('a') })).status === 403);

  ok('change: only when logged in', (await eve.pw('change', { name: 'Ann B', key: K('a'), fresh: K('c') })).status === 403);
  ok('change: the old password is needed', (await ann.pw('change', { name: 'Ann B', key: K('x'), fresh: K('c') })).status === 403);
  await eve.pw('new', { name: 'Eve', fresh: K('e') }); ok('change: not somebody else\'s', (await eve.pw('change', { name: 'Ann B', key: K('a'), fresh: K('c') })).status === 403);
  r = await ann.pw('change', { name: 'Ann B', key: K('a'), fresh: K('c') }); const code2 = r.code;
  ok('changed: others are logged out', r.status === 200 && code2 !== code && await ann.who() === 'Ann B' && await other.who() === null, r);
  ok('the old password is gone', (await other.pw('in', { name: 'Ann B', key: K('a') })).status === 403 && (await other.pw('in', { name: 'Ann B', key: K('c') })).status === 200);

  ok('reset: an old code', (await eve.pw('reset', { name: 'Ann B', code, fresh: K('d') })).status === 403);
  ok('reset: no code', (await eve.pw('reset', { name: 'Ann B', code: '', fresh: K('d') })).status === 403 && (await eve.pw('reset', { name: 'Ann B', fresh: K('d') })).status === 403 && (await eve.pw('reset', { name: 'Eve', code: code2, fresh: K('d') })).status === 403);
  const lost = browser(); r = await lost.pw('reset', { name: 'Ann B', code: code2.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o'), fresh: K('d') });
  ok('reset with the code, typed carelessly', r.status === 200 && r.code !== code2 && await lost.who() === 'Ann B' && await ann.who() === null, r);

  const all = async t => JSON.stringify((await env.DB.prepare('SELECT * FROM ' + t).bind().all()).results), db = await all('passwords');
  ok('nothing usable is kept', !db.includes(K('d')) && !db.includes(r.code) && !db.includes(r.code.replace(/-/g, '')), db);
  await lost('/forget', new URLSearchParams()); ok('deleted with its password', !/Ann/.test(await all('accounts')) && JSON.parse(await all('passwords')).length === 1);
  ok('and the name is free', (await ann.pw('new', { name: 'Ann B', fresh: K('z') })).status === 200);
  env.LOGIN_LIMIT = limits;
  let tries = 0; for (let i = 0; i < 25; i++) if ((await eve.pw('in', { name: 'Ann B', key: K('y') })).status === 429) tries++;
  ok('guessing from many addresses is slowed down', tries > 0);
  const k = await keyOf('Ann B', 'correct horse'); ok('what the browser makes of a password', /^[\w-]{43}$/.test(k) && k === await keyOf('ann  b', 'correct horse') && k !== await keyOf('Ann C', 'correct horse') && k === '5vZXJwkZRPtpu7nMUf8oYXm7VhbpgCbviKr2P5jJ7kw', k);
}),
group('limit', async ({ dos }) => {
  /* 45: a new minute can start in between, and then one of the two still gets more than 20 */
  let seen = 0; for (let i = 0; i < 45; i++) if (/ 429 /.test(await dos(c))) seen++; ok('too many: 429', seen > 0);
})]);
console.log(failed ? `${failed} of ${done} FAILED` : `all ${done} passed`);
process.exitCode = failed ? 1 : 0;
