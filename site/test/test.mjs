/* Tries both ways in. The groups run at the same time, each with its own server
 * and empty database, because the limits count per server. */
import { createRequire } from 'node:module';
import net from 'node:net';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, inflateSync } from 'node:zlib';
import { format2, full, machine, report } from './encode.mjs';
import { clean, codeIn, parse, textOf, trouble } from '../public/report.js';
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
  for (const [f, code] of Object.entries(codes).filter(([f]) => !f.startsWith("e_"))) {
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
group('format 2', async ({ site, dos, post }) => {
  const a = await dos(format2()), id = /\/r\/(\w{8})\r\n$/.exec(a)?.[1]; ok('format 2 is saved', / 200 /.test(a.slice(0, 20)) && id, a);
  const b = await (await post(format2())).json(); ok('format 2 from the web', b.id === id && !b.isNew, b);
  const p = await (await fetch(`${site}/r/${id}`)).text(); ok('format 2, simple page', /~66\.67.MHz|~66\.67&nbsp;MHz/.test(p) && /VGA 13h write/.test(p) && !/\[object|undefined/.test(p), p.slice(0, 3000));
  const png = await fetch(`${site}/r/${id}.png`); ok('format 2, picture', png.status === 200 && (await png.arrayBuffer()).byteLength > 3000);
  ok('format 2 can be found', (await (await fetch(`${site}/search?q=format+2`)).text()).includes(`/r/${id}`));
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
    bios: 'Test BIOS v1', biosDate: '12/31/03', board: 'Board 0744', chipset: 'Chip 830', os: 'PC-DOS 6.00', videoCard: 'Video M6', 'disk.model': 'DISK MK-2', 'disk.sizeMB': 19077, 'disk.test': 'full', 'disk.averageSeekMs': 14.32, 'disk.maxSeekMs': 22.07,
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
  ok('start page with the program', r.text.includes('<a href="/SPEEDSYS.EXE"><b>Download SPEEDSYS ') && r.text.includes('github.com/RetroStorage/speedsys'), r.text);
  { const { RELEASES } = await import('../public/download.js'), days = RELEASES.map(x => x[0]);
    ok('beta note and release history', /still in beta\. <a href="#releases">/.test(r.text) && r.text.includes('<a name="releases">') && days.every(d => /^\d{4}-\d\d-\d\d$/.test(d) && r.text.includes(`<h3>${d}</h3>`)) && String(days) === String([...new Set(days)].sort().reverse()) && RELEASES.every(x => x[1].length), days); }
  { const { PROGRAM } = await import('../public/download.js'), got = await fetch(site + PROGRAM.file), exe = Buffer.from(await got.arrayBuffer());
    ok('the program', got.status === 200 && exe.equals(readFileSync(new URL('../public/SPEEDSYS.EXE', import.meta.url))) && exe.toString('latin1', 0, 2) === 'MZ' && /attachment/.test(got.headers.get('content-disposition')) && got.headers.get('content-type') === 'application/octet-stream', [got.status, ...got.headers]);
    ok('the program is what the page says', exe.includes(`Ver ${PROGRAM.version}`) && Math.round(exe.length / 1000) === PROGRAM.kb, [exe.length, PROGRAM]); }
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
group('search and compare', async ({ site, post, adm }) => {
  const get = async p => { const r = await fetch(site + p); return { status: r.status, text: await r.text() }; }, found = r => [...new Set(r.text.match(/\/r\/\w{8}/g) || [])].length;
  const all = [
    { cpu: 'AMD AM5X86', mhz: 133, index: 44, chipset: 'OPTI 82C495', drive: 'QUANTUM FIREBALL', read: 4000, vlb: 1 },
    { cpu: 'AMD AM5X86', mhz: 133, index: 48, chipset: 'SIS 85C471', drive: 'ST3491', read: 1500, access: 30, vlb: 2 },
    { cpu: 'INTEL PENTIUM', mhz: 100, index: 80, chipset: 'INTEL 82430FX (TRITON)', drive: 'QUANTUM FIREBALL', read: 6000, access: 12, pci: [[0x8086, 0x122D], [0x8086, 0x7010]] },
    { cpu: 'INTEL PENTIUM', mhz: 100, index: 5, chipset: 'WINDOWSY', drive: 'SLOW 100%', windows: 1 }];
  const sent = []; for (const m of all) sent.push(await (await post(machine(m))).json());
  ok('all saved', sent.every(a => a.isNew), JSON.stringify(sent));
  await post(report('AMD Am5x86(tm)'));
  let r = await get('/search'); ok('search: everything', r.status === 200 && found(r) === 5 && r.text.includes('5 results'), found(r));
  ok('it knows what there is', r.text.includes('<option value="OPTI 82C495">') && r.text.includes('<option value="QDI QD6500">'));
  for (const [q, n] of [['cpu=am5x86', 3], ['cpu=Am5x86(tm)+133', 2], ['chipset=82c495', 1], ['storage=qd6500', 1], ['storage=piix3', 0], ['q=piix3', 1], ['drive=fireball&cpu=pentium', 1], ['q=8086:7010', 1], ['q=fireball+amd', 1], ['q=ms-dos+6.22', 4],
    ['drive=100%25', 1], ['drive=%25', 1], ['cpu=_', 0], ['cpu=%27+OR+1=1', 0], ['cpu=am5x86&checked=1', 2], ['chipset=nothing', 0], ['sort=nonsense', 5], ['page=1', 5]]) ok(`search: ${q}`, found(await get('/search?' + q)) === n, found(await get('/search?' + q)));
  const order = async s => (await get('/search?checked=1&sort=' + s)).text.match(/\/r\/(\w{8})/g).map(x => sent.findIndex(a => a.id === x.slice(3))).join('');
  ok('fastest first', await order('cpu_index') === '2103', await order('cpu_index')); ok('shortest first', (await order('disk_access')).startsWith('2'), await order('disk_access'));
  r = await get('/search?cpu=%22%3E%3Cscript%3Ealert(1)%3C/script%3E'); ok('what is typed stays text', r.status === 200 && !r.text.includes('<script>alert'));
  await post(full()); r = await get('/search'); const c2 = await get('/charts'); ok('what is in a code too', !/<(img|b>1999|u>ssd|i>part|script>)/i.test(r.text + c2.text));
  r = await get('/charts?what=cpu&by=cpu_index'); ok('charts: the average', /AMD AM5X86 133 MHZ<\/a><\/td><td align="right">46</.test(r.text), r.text.slice(900, 2500)); ok('charts: not under Windows', !r.text.includes('WINDOWSY') && />80<\/td>/.test(r.text));
  for (const p of ['/charts?what=storage&by=disk_read', '/charts?what=drive&by=disk_access', '/charts?what=x&by=y', '/charts?what=constructor&by=__proto__']) ok(p, (await get(p)).status === 200);
  const cmp = async (body, origin = site) => { const x = await fetch(site + '/api/compare', { method: 'POST', body, headers: { Origin: origin } }); return { status: x.status, ...await x.json() }; };
  let a = await cmp(machine(all[1])), m = a.all.find(x => x.name === 'Processor benchmark');
  ok('compare: not with itself, not with Windows', m.n === 1 && m.own === 48 && !m.values.includes(48) && !m.values.includes(5), JSON.stringify(m));
  ok('compare: the same processor', m.same[0].n === 1 && m.same[0].mean === 44, JSON.stringify(m.same)); const t = a.all.find(x => x.lower); ok('compare: less is better', t.better === 0 && t.own === 30, JSON.stringify(t));
  const before = found(await get('/search')); a = await cmp(machine({ cpu: 'NEVER SAVED', index: 1e6 })); ok('compare saves nothing', a.all[0].better === 1 && found(await get('/search')) === before);
  ok('compare: a report', (await cmp(report('Other'))).all.length > 2); ok('compare: a damaged code', (await cmp('ABC')).status === 400); ok('it says what to do', /damaged or cut off\. Copy the report/.test((await cmp('ABC')).error) && /newer SPEEDSYS/.test(trouble(new Error('This page does not know format 2'))));
  r = await get('/'); ok('no box for a code, no network card', !/textarea|network card|press W/.test(r.text) && r.text.includes('type="file"')); ok('compare: from elsewhere', (await cmp(machine({}), 'https://example.org')).status === 403);
  await adm({ id: sent[0].id, do: 'hide' }); ok('hidden ones are not found', found(await get('/search?chipset=82c495')) === 0 && !(await get('/charts?what=chipset&by=cpu_index')).text.includes('OPTI 82C495'));
  await adm({ id: sent[0].id, do: 'delete' }); await post(machine(all[0])); ok('and come back only when sent after deleting', found(await get('/search?chipset=82c495')) === 1);
}),
group('pictures', async ({ site, post, adm }) => {
  /* Reads the file as a browser would: every part's checksum, the size, all lines, only colours that exist */
  const read = b => { let at = 8, seen = {}; if (b.toString('latin1', 1, 4) !== 'PNG') throw new Error('no PNG');
    while (at < b.length) { const n = b.readUInt32BE(at), name = b.toString('latin1', at + 4, at + 8); if (crc32(b.subarray(at + 4, at + 8 + n)) !== b.readUInt32BE(at + 8 + n)) throw new Error('checksum of ' + name); seen[name] = b.subarray(at + 8, at + 8 + n); at += 12 + n; }
    const w = seen.IHDR.readUInt32BE(0), h = seen.IHDR.readUInt32BE(4), raw = inflateSync(seen.IDAT), row = w / 2 + 1, used = new Set();
    for (let y = 0; y < h; y++) for (let x = 0; x < row; x++) { const v = raw[y * row + x]; if (!x) { if (v) throw new Error('filter'); } else { used.add(v >> 4); used.add(v & 15); } }
    return { w, h, whole: raw.length === row * h && !!seen.IEND, right: Math.max(...used) < seen.PLTE.length / 3, colors: used.size }; };
  const get = async p => { const r = await fetch(site + p); return { status: r.status, type: r.headers.get('content-type'), keep: r.headers.get('cache-control'), body: Buffer.from(await r.arrayBuffer()) }; };
  let id;
  for (const [name, body] of [['41 points', codes['n_41mmx.txt']], ['81 points', codes['n_81mmx.txt']], ['no drive', codes['s_nodrive.txt']], ['everything', full()], ['a report', report('Other(tm) \u00fc')], ['very fast', machine({ cpu: 'X'.repeat(60), index: 1e5, ram: 5e4, read: 4e6, score: 2e5 })], ['Windows', machine({ windows: 1 })]]) {
    ({ id } = await (await post(body)).json());
    for (const [kind, w, h] of [['', 640, 480], ['-small', 468, 60]]) { const a = await get(`/r/${id}${kind}.png`); let p = {}; try { p = read(a.body); } catch (e) { p.error = e.message; }
      ok(`picture${kind}, ${name}`, a.status === 200 && a.type === 'image/png' && p.w === w && p.h === h && p.whole && p.right && p.colors > 3 && a.body.length < 40000, JSON.stringify({ ...a, body: a.body.length, ...p })); }
  }
  ok('kept for an hour', (await get(`/r/${id}.png`)).keep === 'public, max-age=3600');
  const page = (await get('/r/' + id)).body.toString(); ok('the page has the codes', page.includes(`[url=https://127.0.0.1`) && page.includes(`/r/${id}-small.png[/img][/url]`) && page.includes(`/r/${id}.png">`) && page.includes('og:image'));
  const evil = (await (await post(full('X"><script>', ''))).json()).id, t = (await get('/r/' + evil)).body.toString(); ok('nothing gets out of the preview', !/<script>/i.test(t));
  ok('no picture', (await get('/r/00000000.png')).status === 404); ok('another kind', (await get(`/r/${id}-big.png`)).status === 404);
  await adm({ id, do: 'hide' }); ok('not of a hidden one', (await get(`/r/${id}.png`)).status === 404);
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
  ok('all results of a name, in any case, also from W', l.results?.length === 2 && l.results.every(r => r.id !== ids[1]) && l.more === false && Object.keys(l.results[0]).join() === 'id,created,source,cpu,drive,tag', l);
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
group('emulators', async () => {
  const env = environment(':memory:', 'test-only', {}), D = createRequire(import.meta.url)('../../web/speedsys-code.js'); let ip = 0;
  const go = async (path, body, cookie = '', more = {}) => { const r = await worker.fetch(new Request('https://dbcc.net' + path, { method: body === undefined ? 'GET' : 'POST', body, headers: { 'CF-Connecting-IP': '10.2.0.' + ip++, Cookie: cookie, ...(body !== undefined && { Origin: 'https://dbcc.net' }), ...more } }), env);
    const text = await r.text(); let a = {}; try { a = JSON.parse(text); } catch { /* a page */ } return { status: r.status, text, to: r.headers.get('Location'), cookie: r.headers.getSetCookie()[0]?.split(';')[0], ...a }; };
  const login = async (name, k) => (await go('/login/password', JSON.stringify({ do: 'new', name, fresh: k.repeat(43) }))).cookie, form = f => new URLSearchParams(f);
  const admin = f => go('/admin', f && form(f), '', { Authorization: 'Basic ' + btoa('x:test-only') });
  const ids = async p => [...new Set((await go(p)).text.match(/\/r\/\w{8}/g) || [])].map(x => x.slice(3)).sort().join(), sure = 'Emulated (86Box)', maybe = 'Possibly emulated', word = 'Emulated, says the submitter';
  const ann = await login('Ann', 'a'), bob = await login('Bob', 'b');

  const box = await go('/api/results', codes['e_86box.txt']), perhaps = await go('/api/results', codes['e_maybe.txt']);
  const real = await go('/api/results', machine({ index: 40 }), ann), told = await go('/api/results?emulated=1', machine({ index: 50, chipset: 'TOLD' }), ann);
  ok('it knows its owner', real.mine && !box.mine && told.said === true && real.said === false, JSON.stringify(told));
  for (const [id, t] of [[box.id, sure], [perhaps.id, maybe], [told.id, word]]) {
    const p = await go('/r/' + id); ok(`page: ${t}`, p.text.includes(t), p.text.slice(900, 1800));
    ok(`search: ${t}`, (await go('/search')).text.includes(`>${t}</font>`)); }
  ok('no tag, and no word about real hardware', !/mulated/.test((await go('/r/' + real.id)).text) && !/real (hardware|pc)/i.test((await go('/r/' + real.id)).text + (await go('/search')).text + (await go('/charts')).text));
  ok('lists', JSON.stringify((await go('/api/names/ann')).results.map(r => r.tag).sort()) === JSON.stringify(['', word]) && (await go('/u/ann')).text.includes(word) && (await go('/me', undefined, ann)).text.includes(word));
  ok('search: all, without, only', (await ids('/search')).split(',').length === 4 && await ids('/search?emulated=no') === real.id && (await ids('/search?emulated=only')).split(',').length === 3 && await ids('/search?q=86box') === box.id, JSON.stringify([box.id, perhaps.id, real.id, told.id, await ids('/search'), await ids('/search?emulated=no'), await ids('/search?emulated=only'), await ids('/search?q=86box')]));

  /* averages */
  let t = (await go('/charts?what=cpu&by=cpu_index')).text; ok('charts: left out', />40<\/td>/.test(t) && !/PENTIUM|AM5X86|>45</.test(t) && t.includes('Include them'), t);
  t = (await go('/search')).text; ok('search: no fields for verified or emulated ones', !/name="(checked|emulated)"/.test(t) && !t.includes('without emulated'), t);
  { const p = (await go('/r/' + real.id)).text, at = p.indexOf('<p>Saved '); ok('page: who sent it comes after the results', at > p.indexOf('<h1>') && at > p.lastIndexOf('<h2>Memory') && p.indexOf('Sent by') > at, p); }
  ok('dates are YYYY-MM-DD', /<td>20\d\d-[01]\d-[0-3]\d/.test(t) && /Saved 20\d\d-[01]\d-[0-3]\d/.test((await go('/r/' + real.id)).text), t);
  ok('search: the headings', t.includes('for="storage">Storage Controller<') && t.includes('for="drive">Storage<') && t.includes('<th align="right">Processor<br>Benchmark</th><th align="right">Memory<br>MB/s</th><th>Chipset</th><th>Bus MHz</th><th>Storage<br>Controller</th><th>Storage</th><th>Estimated<br>Transfer</th><th align="right">Storage<br>Benchmark</th><th>Reported</th>') && t.includes('>Storage Benchmark, fastest first<'), t);
  { const plain = await import('../src/plain.js'), { factsOf } = await import('../src/search.js'), D = (await import('../../web/speedsys-code.js')).default, { format2 } = await import('./encode.mjs');
    const bus = o => factsOf(D.decode(format2(o))).bus, got = [bus({}), bus({ pci: 0, agp: 0, agpGuess: 0 }), bus({ isa: 0, pci: 0, agp: 0, agpGuess: 0 })];
    ok('search: the bus, PCI before ISA', got.join() === 'PCI 33.3 MHz,ISA 8.33 MHz,', got);
    ok('search: a bus clock has three digits', [[33.41, false], [66.67, true], [24.78, false], [133.33, false]].map(([mhz, estimated]) => { const r = D.decode(format2()); r.pciBus = { mhz, estimated }; return factsOf(r).bus; }).join() === 'PCI 33.4 MHz,PCI ~66.7 MHz,PCI 24.8 MHz,PCI 133 MHz');
    { const fsb = o => { const r = D.decode(format2()); Object.assign(r.cpu, { tscMHz: null, multiplier: null, multiplierAssumed: false }, o); return factsOf(r).fsb; };
      for (const [what, o, want] of [['K6-2', { name: 'AMD K6-2', mhz: 350, multiplier: 3.5 }, '100'], ['5x86', { name: 'AMD AM5X86', mhz: 133, multiplier: 4 }, '33.3'], ['an assumed multiplier', { name: 'INTEL PENTIUM MMX', mhz: 166, tscMHz: 165.85, multiplier: 2.5, multiplierAssumed: true }, '~66.3'], ['only the TSC', { name: 'AMD Athlon(tm)XP 3200+', mhz: null, tscMHz: 2191.23, multiplier: 11 }, '199'],
        ['a 386', { name: '80386SX', mhz: 16 }, '16.0'], ['a 486 without a multiplier', { name: 'AMD Am486DX4WB(tm)', mhz: 100 }, ''], ['an Athlon with a wrong clock', { name: 'AMD ATHLON XP', mhz: 1000, multiplier: 14 }, ''], ['no clock', { name: 'AMD ATHLON XP', mhz: null, multiplier: 14 }, '']]) ok('FSB: ' + what, fsb(o) === want, fsb(o)); }
    const way = ({ disk, ...o }, speed = 30000) => { const r = D.decode(format2()); Object.assign(r, { pci: [], pciBus: null, controllers: null, storagePci: null, storage: null, vlbIde: null }, o); Object.assign(r.disk, { bufferedRead: speed }, disk); r.disk.read.average = r.disk.read.max = 1000; return factsOf(r).transfer; };
    const on = { pci: [{ vendor: '8086', device: '7010' }], storagePci: 0 }, drive = { ata: null, modes: '', firmware: '' };
    for (const [what, got, want] of [['no PCI bus', way({}, 2300), 'PIO'], ['VL-bus chip', way({ vlbIde: 'Promise PDC20230C', storage: 'Promise PDC20230C' }), 'PIO'], ['ISA IDE in a board with PCI', way({ pci: on.pci, storage: 'Legacy IDE' }, 2300), 'PIO'], ['VL-bus without the drive\'s data', way({ storage: 'VLB IDE', disk: drive }), 'PIO'],
      ['PCI, 7 MB/s', way(on, 7164), ''], ['PCI, 16.6 MB/s', way(on, 16200), ''], ['PCI, 30 MB/s', way(on, 28883), 'UDMA 2'], ['PCI, 54 MB/s', way(on, 52658), 'UDMA 4'], ['PCI, 72 MB/s', way(on, 69993), 'UDMA 5'], ['PCI, a little above 100', way(on, 99000), 'UDMA 5'], ['PCI, 120 MB/s', way(on, 117000), 'UDMA 6'], ['faster than IDE', way(on, 157350), ''],
      ['SATA', way({ storage: 'Promise PDC20775 SATAII150 TX2plus' }), ''], ['SCSI', way({ storage: 'BusLogic BT-445S SCSI', disk: drive }), ''], ['nothing known of the drive', way({ disk: drive }), ''], ['Windows', way({ windows: true }), ''], ['an old picture, no buses', way({ picture: true, isa: { mhz: null } }), '']]) ok(`estimated transfer: ${what}`, got === want, got);
    { const r = D.decode(format2()); r.disk = null; ok('estimated transfer: no drive', factsOf(r).transfer === ''); }
    { const two = [{ vendor: '105A', device: '3D75' }, { vendor: '1106', device: '0571' }], of = (pci, disk = {}, more = {}) => { const r = D.decode(format2()); Object.assign(r, { pci, controllers: null, storagePci: null, storage: null, vlbIde: null }, more); Object.assign(r.disk, disk); return factsOf(r); }, no = { ata: null, modes: '', firmware: '' };
      const a = of(two); ok('controller: two, and not known which', a.storage === '' && a.words.includes('VIA VT82XXXX EIDE') && a.words.includes('PROMISE PDC20775'), [a.storage, a.words]);
      ok('controller: the one of the tested drive', of(two, {}, { storagePci: 1 }).storage === 'VIA VT82XXXX EIDE', of(two, {}, { storagePci: 1 }).storage);
      ok('controller: the only one, for an IDE drive', of([two[1]]).storage === 'VIA VT82XXXX EIDE' && of([two[1]], no).storage === '', [of([two[1]]).storage, of([two[1]], no).storage]);
      const r = D.decode(format2()); Object.assign(r, { pci: two, controllers: null, storagePci: null, disk: null }); ok('controller: no drive tested', factsOf(r).storage === '', factsOf(r).storage); }
    const html = (title, bus) => plain.search({ asked: {}, by: '', known: {}, count: 1, results: [{ id: 'aaaaaaaa', title, bus, chipset: 'C1', cpu_index: null, memory: null, disk_index: null, created: 1, source: 'web', tag: '' }] }), text = async (...x) => { const r = await html(...x); return typeof r === 'string' ? r : r.text(); };
    for (const [title, name, mhz, b] of [['AMD K6-2 350 MHz', 'AMD K6-2', '350', 'PCI 33.4 MHz'], ['AMD Athlon XP 2500+', 'AMD Athlon XP 2500+', '', ''], ['AMD ATHLON 64 X2 DUAL CORE 5600+ 2813 MHz', 'AMD ATHLON 64 X2 5600+', '2813', ''], ['AMD Phenom(tm) 9500 Quad Core 2200 MHz', 'AMD Phenom(tm) 9500', '2200', ''], ['INTEL CORE2 QUAD Q6600 2400 MHz', 'INTEL CORE2 QUAD Q6600', '2400', ''], ['X 3.00GHZ 700 MHz', 'X 3.00GHZ', '700', null]]) {
      const p = await text(title, b); ok(`search: the clock of ${title}`, p.includes(`>${name}</a></td><td align="right">${mhz}</td><td align="right"></td><td align="right">-</td><td align="right">-</td><td>C1</td><td>${(b || '').replace(' MHz', '')}</td>`), p); }
    { const col = async all => { const h = await plain.search({ asked: {}, by: '', known: {}, count: 1, results: all.map(v => ({ id: 'aaaaaaaa', title: 'X', cpu_index: v, memory: null, disk_index: null, created: 1, source: 'web', tag: '' })) }); return [...(typeof h === 'string' ? h : await h.text()).matchAll(/<td align="right"><\/td><td align="right"><\/td><td align="right">(.*?)<\/td>/g)].map(m => m[1].replace(/&nbsp;/g, '_')).join('|'); };
      const got = [await col([4117.4, 401.59, 149]), await col([5286.77, 99.96, 48.31, 1.61, null]), await col([.123, 20])];
      ok('search: three digits, and nothing after them', got.join(' ; ') === '4,117|402|149 ; 5,287|100|48.3|1.61|- ; 0.123|20.0', got); }
    { const h = await plain.search({ asked: {}, by: '', known: {}, count: 1, results: [{ id: 'aaaaaaaa', title: 'X', chipset: 'VIA KT266/A,KT333, <B>', cpu_index: null, memory: null, disk_index: null, created: 1, source: 'web', tag: '' }] }), p = typeof h === 'string' ? h : await h.text(); ok('search: a chipset can wrap after a comma', p.includes('<td>VIA KT266/A,<wbr>KT333, &#60;B') || p.includes('<td>VIA KT266/A,<wbr>KT333, &lt;B'), p); }
    ok('search: the columns', t.includes('<th>Processor</th><th align="right">CPU<br>MHz</th><th align="right">FSB<br>MHz</th><th align="right">Processor<br>Benchmark</th><th align="right">Memory<br>MB/s</th><th>Chipset</th><th>Bus MHz</th>'), t);
    { const base = { id: 'aaaaaaaa', title: 'X', cpu_index: 7, memory: 8, disk_index: 9, created: 1, source: 'web', tag: '' }, draw = async (r, more = {}) => { const h = await plain.search({ asked: {}, by: '', known: {}, count: 1, results: [{ ...base, ...r }], ...more }); return typeof h === 'string' ? h : h.text(); };
      const p = await draw({ storage: 'INTEL 82371AB/EB/MB PIIX4/E/M EIDE', disk: 'ABCDEFGHIJKLMNOPQRSTUVWX' });
      ok('search: long names of the storage are cut at a space', p.includes('<td title="INTEL 82371AB/EB/MB PIIX4/E/M EIDE">INTEL 82371AB/EB/MB PIIX4/E/M</td><td>ABCDEFGHIJKLMNOPQRSTUVWX</td>'), p);
      { const x = n => 'X'.repeat(n); for (const [what, name, want] of [['32 fit', 'PROMISE PDC40718 (SATA 300 TX4)', null], ['32 without a space', x(32), null], ['33 without a space', x(33), x(32)], ['a space right after 24', x(24) + ' ' + x(20), x(24)], ['the first of two', x(26) + ' XX ' + x(20), x(26)], ['a space before', x(23) + ' ' + x(20), x(23) + ' ' + x(8)], ['a space after 32', x(33) + ' X', x(32)]])
        for (const k of ['storage', 'disk']) { const h = await draw({ storage: 'S', disk: 'D', [k]: name }); ok(`search: ${k}, ${what}`, h.includes(want ? `<td title="${name}">${want}</td>` : `<td>${name}</td>`), h); } }
      const v = await draw({ video: 'S3 TRIO64', vga_kb: 2048, vga_13h: 45015, vga_x: 3455, vga_101h: null, vga_vesa: 0, storage: 'NOT HERE' }, { view: 'vga' });
      ok('search with VGA: the columns', v.includes('<th>Video Card</th><th align="right">VGA<br>MB</th><th align="right">13h<br>MB/s</th><th align="right">X<br>MB/s</th><th align="right">101h<br>MB/s</th><th align="right">VESA<br>MB/s</th><th>Reported</th>') && v.includes('<td>S3 TRIO64</td><td align="right">2</td><td align="right">44.0</td><td align="right">3.37</td><td align="right">-</td><td align="right">0</td><td>') && !v.includes('NOT HERE') && !/<th[^>]*>Storage/.test(v), v);
      ok('search with VGA: memory under 1 MB', (await draw({ vga_kb: 256 }, { view: 'vga' })).includes('<td align="right">0.25</td>') && (await draw({ vga_kb: 512 }, { view: 'vga' })).includes('<td align="right">0.5</td>') && (await draw({ vga_kb: 262144 }, { view: 'vga' })).includes('<td align="right">256</td>'));
      const as = async language => { const p = await draw({ cpu_index: 269369.4, memory: 1.609, bus: 'PCI ~33.4 MHz' }, { language }); return [/<td align="right">([^<]+)<\/td><td align="right">([^<]+)<\/td><td>-<\/td><td>(PCI[^<]*)<\/td>/.exec(p)].map(m => [m[3], m[1], m[2]].join(' ')).join(); };
      for (const [language, want] of [[null, 'PCI ~33.4 269,369 1.61'], ['en-GB,en;q=0.9', 'PCI ~33.4 269,369 1.61'], ['de-DE,de;q=0.9,en;q=0.8', 'PCI ~33,4 269.369 1,61'], ['de;q=0.9', 'PCI ~33,4 269.369 1,61'], ['fr', 'PCI ~33,4 269&#160;369 1,61'], ['ar-EG', null], ['*', 'PCI ~33.4 269,369 1.61'], ['"><b>,x', 'PCI ~33.4 269,369 1.61'], ['xx-YY', 'PCI ~33.4 269,369 1.61']]) {
        const got = await as(language); ok('search: numbers for ' + language, want === null ? /^PCI ~33\D+4 269\D+369 1\D+61$/.test(got) : got === want, got); }
      { const x = n => 'X'.repeat(n), shown = async video => /<td(?: title="([^"]*)")?>([^<]*)<\/td><td align="right">-<\/td><td align="right">-/.exec(await draw({ video }, { view: 'vga' }));
        for (const [what, name, want] of [['50 characters', x(44) + ' ' + x(5), null], ['a space in column 50', x(49) + ' ' + x(5), x(49)], ['the last of two', x(40) + ' ' + x(4) + ' ' + x(20), x(40) + ' ' + x(4)], ['a space in column 40', x(39) + ' ' + x(30), x(39)], ['only one in column 39', x(38) + ' ' + x(30), x(38) + ' ' + x(11)], ['only one in column 51', x(50) + ' ' + x(5), x(50)], ['no space', x(60), x(50)], ['none', '', '-']]) {
          const m = await shown(name); ok('search with VGA: a long name, ' + what, m && m[2] === (want || name) && m[1] === (want && name ? name : undefined), m); } }
      const r = D.decode(format2()); Object.assign(r, { videoMemory: { kb: 4096, kbs: 20449 }, video: { mode13h: 52540, modeX: 26530, mode101h: null } }); const f = factsOf(r);
      ok('search with VGA: what is kept', [f.vga_kb, f.vga_vesa, f.vga_13h, f.vga_x, f.vga_101h].join() === '4096,20449,52540,26530,', f);
      for (const [kb, want] of [[192, 256], [256, 256], [448, 512], [768, 1024], [1024, 1024], [1984, 2048], [3072, 4096], [8128, 8192], [16320, 16384], [16384, 16384], [262080, 262144]]) { r.videoMemory = { kb, kbs: 1 }; ok(`search with VGA: ${kb} KB`, factsOf(r).vga_kb === want, factsOf(r).vga_kb); }
      Object.assign(r, { videoMemory: null, video: null }); const g = factsOf(r); ok('search with VGA: nothing measured', [g.vga_kb, g.vga_vesa, g.vga_13h].every(x => x === null), g); } }
  { const v = (await go('/search?view=vga&sort=vga_13h&cpu=zz')).text, s = (await go('/search?sort=disk_index')).text, m = (await go('/search?view=vga&sort=memory&cpu=zz')).text;
    const de = (await go('/search?view=vga', undefined, '', { 'Accept-Language': 'de-DE,de;q=0.9' })).text; ok('search: the style of the browser', /<td align="right">\d+,\d+<\/td>/.test(de) && !/<td align="right">\d+\.\d{1,2}<\/td>/.test(de), de);
    { const names = p => [...p.matchAll(/<(?:input type="text"|select) id="(\w+)"/g)].map(m => m[1]).join(), old = (await go('/search?view=vga&drive=fireball')).text, both = (await go('/search?drive=x&video=y&cpu=z')).text;
      ok('search: the fields of each screen, in the order of the columns', names(t) === 'cpu,chipset,storage,drive,board,q,sort' && names(v) === 'cpu,chipset,video,board,q,sort', names(t) + ' ' + names(v));
      ok('search: a field of the other screen only if it is used', names(old) === 'cpu,chipset,video,board,drive,q,sort' && old.includes('value="fireball"'), names(old));
      ok('search: the other screen gets only what it has', /<a href="\/search\?view=vga&#38;cpu=z&#38;video=y">|<a href="\/search\?view=vga&amp;cpu=z&amp;video=y">/.test(both), both.slice(1000, 2000));
      const c = (await go('/charts?what=video&by=cpu_index&emulated=1')).text; ok('charts: video cards open the search with VGA', !/href="\/search\?video=/.test(c)); }
    ok('search: two screens', t.includes('<b>Search with Storage</b>') && t.includes('<a href="/search?view=vga">Search with VGA</a>') && v.includes('<b>Search with VGA</b>') && v.includes('name="view" value="vga"') && v.includes('selected>Mode 13h, fastest first<') && !v.includes('>Storage Benchmark, fastest'), v);
    ok('search: the other screen keeps the search', v.includes('<a href="/search?cpu=zz">Search with Storage</a>') && m.includes('<a href="/search?cpu=zz&#38;sort=memory">') || m.includes('<a href="/search?cpu=zz&amp;sort=memory">'), m);
    ok('search: an order of the other screen is left out', s.includes('<a href="/search?view=vga">Search with VGA</a>') && (await go('/search?sort=vga_13h')).status === 200 && (await go('/search?view=vga&sort=disk_index')).status === 200);
    for (const k of ['vga_13h', 'vga_x', 'vga_101h', 'vga_vesa']) ok('search with VGA: by ' + k, (await go('/search?view=vga&sort=' + k)).status === 200); }
  { const by = (await go('/search?sort=disk_read')).text, other = (await go('/search?sort=disk_buffer')).text;
    ok('search: no linear read', !t.includes('Linear Read') && !/<th[^>]*>Linear/.test(by) && by.includes('selected>Linear Read, fastest first<') && /<th[^>]*>Buffered<br>Read KB/.test(other) && !other.includes('Linear Read'), by); }
  ok('search: says what a chart left out', (await go('/search?emulated=no')).text.includes('1 result, without emulated ones'));
  t = (await go('/charts?what=cpu&by=cpu_index&emulated=1')).text; ok('charts: included', />45<\/td>/.test(t) && t.includes('Leave them out'), t);
  const n = async (q, code) => (await go('/api/compare' + q, code)).all?.[0].n;
  ok('compare', await n('', machine({ index: 1 })) === 1 && await n('?emulated=1', machine({ index: 1 })) === 4 && await n('', codes['e_86box.txt']) === 1 && await n('', machine({ index: 40 })) === 0);

  /* the owner, and nobody else */
  const say = (id, v, who) => go(`/api/results/${id}/emulated`, v, who);
  ok('only the owner', (await say(real.id, '1')).status === 401 && (await say(real.id, '1', bob)).status === 403 && (await say(box.id, '0', bob)).status === 403 && (await go('/emulated', form({ id: real.id, emulated: '1' }), bob)).status === 403);
  ok('not from another site', (await go(`/api/results/${real.id}/emulated`, '1', ann, { Origin: 'https://example.org' })).status === 403);
  await go('/api/results?emulated=1', machine({ index: 40 })); await go('/api/results?emulated=1', machine({ index: 40 }), bob); ok('sending it again changes nothing for others', (await go('/api/results/' + real.id)).said === false);
  ok('the owner sets it', (await say(real.id, '1', ann)).said === true && (await go('/r/' + real.id)).text.includes(word));
  ok('no box on a saved result', !(await go('/r/' + real.id, undefined, ann)).text.includes('action="/emulated"') && !(await go('/r/' + real.id, undefined, bob)).text.includes('action="/emulated"') && (await go('/emulated', form({ id: real.id }), ann)).to === '/r/' + real.id && !/mulated,/.test((await go('/r/' + real.id)).text));
  ok('sending it again without the word keeps it', (await go('/api/results', machine({ index: 50, chipset: 'TOLD' }), ann)).said === true);

  /* the admin page overrules */
  t = (await admin()).text; ok('admin: what was found and said', t.includes('found: 86Box, sender: no') && t.includes('found: possible, sender: no') && t.includes('found: nothing, sender: yes'), t);
  const was = Buffer.from(await (await worker.fetch(new Request(`https://dbcc.net/r/${perhaps.id}.png`), env)).arrayBuffer());
  await admin({ id: perhaps.id, do: 'unmark' }); ok('admin: a wrong guess is gone everywhere', !/ossibly/.test((await go('/r/' + perhaps.id)).text) && (await ids('/search?emulated=no')).includes(perhaps.id) && await n('', machine({ index: 1 })) === 2 && (await go('/api/results/' + perhaps.id)).ruling === 0);
  ok('also in the picture', !was.equals(Buffer.from(await (await worker.fetch(new Request(`https://dbcc.net/r/${perhaps.id}.png`), env)).arrayBuffer())));
  await admin({ id: perhaps.id, do: 'asfound' }); ok('admin: as found', (await go('/r/' + perhaps.id)).text.includes(maybe));
  await admin({ id: real.id, do: 'emulated' }); t = (await go('/r/' + real.id)).text; ok('admin: marks one', t.includes('Emulated.') && !t.includes(word) && !(await ids('/search?emulated=no')).includes(real.id));
  await admin({ id: told.id, do: 'unmark' }); ok('admin: over the sender', !(await go('/r/' + told.id)).text.includes(word));

  /* the simple pages */
  t = (await go('/show', form({ code: codes['e_86box.txt'] }))).text; ok('simple page before submitting: known, no question', t.includes(sure) && t.includes('value="Submit"') && !t.includes('type="checkbox"'));
  t = (await go('/show', form({ code: codes['e_maybe.txt'] }))).text; ok('simple page before submitting: suspected, a question', t.includes('type="checkbox" name="emulated"') && !t.includes('checked'));
  t = (await go('/show', form({ code: machine({ index: 40 }) }))).text; ok('simple page before submitting: no sign, no question', !/mulated/.test(t.replace(/<form[^]*?<\/form>/g, '')) && t.includes('value="Submit"') && !t.includes('type="checkbox"'));
  t = await go('/save', form({ code: machine({ index: 60, chipset: 'OLD' }), emulated: '1' })); ok('its box', (await go(t.to)).text.includes(word));

  /* reports without a code */
  const more = l => report().replace('End of report', () => `Additional Tests\n\nMB Cache          : 512KB WT (21ns/29ns)\n${l}\nRandom access     : L1 21 ns, MB Cache 21 ns, RAM 29 ns\nEnd of report`), of = l => parse(clean(more(l)), D.emulator).emulator;
  ok('report: a name', of('Emulator          : 86Box')?.name === '86Box' && of('Emulator          : 86Box').certain); ok('report: possible', of('Emulator          : possible (timing)')?.certain === false && of('Emulator          : possible, by the memory timing')?.certain === false);
  ok('report: worked out from the timing', of('')?.certain === false); ok('report: nothing', parse(clean(report()), D.emulator).emulator === null);
  ok('a real Am5x86 is no guess', D.emulator({ cacheKB: [16, null, null], cpu: { l1Mode: 'write-back' }, pci: [], mbCache: { kb: 512, l1Ns: 7.5, ns: 66, ramNs: 1139 } }) === null);
  const id = (await go('/api/results', more('Emulator          : <B>X</B>'))).id; t = (await go('/r/' + id)).text; ok('its name stays text', t.includes('Emulated (&#60;B&#62;X') && !t.includes('<B>X'), t.slice(0, 900));

  /* the displays */
  const { judged } = await import('../public/emulator.js'), { report: shown } = await import('../public/text.js'), { screen } = await import('../public/screen.js');
  const texts = r => { const all = []; screen(r, '', (tag, a, text) => { if (text) all.push([a.x, a.y, text]); return { append() {} }; }); return all; }, at = (l, r) => shown(r).split('\n').filter(x => x.startsWith('Emulator')).join() === l;
  for (const [what, r, want] of [['certain', D.decode(codes['e_86box.txt']), '86Box'], ['possible', D.decode(codes['e_maybe.txt']), 'possible (timing)'], ['a report', parse(clean(more('Emulator          : 86Box'))), '86Box'], ['the sender', judged(parse(clean(more('')), D.emulator), { said: true }), 'yes, says the submitter']]) {
    ok(`display: ${what}`, at(`Emulator          : ${want}`, r) && texts(r).some(([x, y, s], i, l) => x === 18 && s === 'Emulator' && l[i + 1][1] === y && l[i + 1][2] === ': ' + want), JSON.stringify([shown(r).match(/Emul.*/), texts(r).filter(x => x[0] < 310)])); }
  const off = judged(parse(clean(more('Emulator          : 86Box'))), { ruling: 0 }); ok('display: overruled', at('', off) && !texts(off).some(x => /Emulator/.test(x[2])));
}),
group('links to The Retro Web', async () => {
  const { address, alike, nameOf, pathOf, search: findOn, textFor } = await import('../public/links.js');
  const not = (t, part = 'board') => { try { pathOf(t, part); return ''; } catch (e) { return e.message; } };
  for (const [t, part, want] of [['https://theretroweb.com/motherboards/s/asus-a7v333', 'board', '/motherboards/s/asus-a7v333'], [' theretroweb.com/motherboards/s/asus-a7v333/#downloads ', 'board', '/motherboards/s/asus-a7v333'],
    ['http://www.TheRetroWeb.com/chipsets/1169?x=1', 'chipset', '/chipsets/1169'], ['https://theretroweb.com/chips/250', 'video', '/chips/250'], ['https://theretroweb.com/expansioncards/s/promise-eide2300-plus', 'storage', '/expansioncards/s/promise-eide2300-plus']]) ok(`address: ${t}`, pathOf(t, part) === want, pathOf(t, part));
  for (const t of ['https://example.org/motherboards/s/x', 'https://theretroweb.com.example.org/motherboards/s/x', 'https://example.org/?https://theretroweb.com/motherboards/s/x', 'https://x@theretroweb.com/motherboards/1', 'javascript:alert(1)//theretroweb.com/motherboards/1',
    'https://theretroweb.com/motherboards', 'https://theretroweb.com/motherboards/s/', 'https://theretroweb.com/motherboards/s/../../login', 'https://theretroweb.com/motherboards/s/"><b>', `https://theretroweb.com/motherboards/s/${'x'.repeat(200)}`]) ok(`no address: ${t.slice(0, 70)}`, /^This is not the address/.test(not(t)), not(t));
  ok('no address: empty, or another kind', /^Paste/.test(not(' ')) && /mainboard.*theretroweb\.com\/motherboards\/$/.test(not('https://theretroweb.com/chips/1')) && /\/chipsets\/ or /.test(not('https://theretroweb.com/motherboards/1', 'chipset')), not('https://theretroweb.com/chips/1'));
  ok('names', nameOf('/motherboards/s/gigabyte-ga-g33m-s2-rev-1-x') === 'GIGABYTE GA G33M S2 REV 1 X' && nameOf('/chips/250') === '' && textFor('/chips/250') === 'chip 250 on The Retro Web' && address('/chips/250') === 'https://theretroweb.com/chips/250');
  ok('the web search', decodeURIComponent(findOn({ part: 'board', find: 'ASUS A7V333' })).endsWith('?q=site:theretroweb.com/motherboards ASUS A7V333') && decodeURIComponent(findOn({ part: 'video', find: 'NVIDIA GEFORCE4 MX 440SE WITH AGP 8X [NV18.2] GUI+3D ACCELERATOR' })).endsWith('?q=site:theretroweb.com NVIDIA GEFORCE4 MX 440SE WITH AGP 8X'), findOn({ part: 'video', find: 'A [B] & C' }));

  const env = environment(':memory:', 'test-only', {}); let ip = 0;
  const go = async (path, body, cookie = '', more = {}, host = 'https://dbcc.net') => { const r = await worker.fetch(new Request(host + path, { method: body === undefined ? 'GET' : 'POST', body, headers: { 'CF-Connecting-IP': '10.3.0.' + ip++, Cookie: cookie, ...(body !== undefined && { Origin: host }), ...more } }), env);
    const text = await r.text(); let a = {}; try { a = JSON.parse(text); } catch { /* a page */ } return { status: r.status, text, to: r.headers.get('Location'), cookie: r.headers.getSetCookie()[0]?.split(';')[0], ...a }; };
  const login = async (name, k) => (await go('/login/password', JSON.stringify({ do: 'new', name, fresh: k.repeat(43) }))).cookie, form = f => new URLSearchParams(f);
  const ann = await login('Ann', 'a'), bob = await login('Bob', 'b'), A = 'https://theretroweb.com/motherboards/s/asus-vl-i486sv2gx4', C = 'https://theretroweb.com/chipsets/55';
  const set = (id, part, link, who = ann, more = {}) => go(`/api/results/${id}/link`, form({ part, ...(link && { link }), ...more }), who), of = async (id, who) => Object.fromEntries((await go('/api/results/' + id, undefined, who)).parts.map(p => [p.part, p]));
  /* made for this: its board is not known, its chipset is */
  const save = async (index, who, chipset = 'SIS 85C471') => (await go('/api/results', machine({ index, chipset, board: '' }), who)).id, one = await save(1, ann), two = await save(2, bob), three = await save(3, bob), other = await save(4, bob, 'UMC 8881'), free = await save(5);
  let p = await of(one, ann); ok('the owner sees all five, others none', Object.keys(p).join() === 'board,chipset,storage,drive,video' && p.chipset.text === 'SIS 85C471' && Object.keys(await of(one)).length === 0 && Object.keys(await of(one, bob)).length === 0, JSON.stringify(p));
  ok('a board without a name is searched by its chipset', p.board.text === '' && p.board.find === 'SIS 85C471 TEST', JSON.stringify(p.board));
  ok('only the owner', (await set(one, 'board', A, '')).status === 401 && (await set(one, 'board', A, bob)).status === 403 && (await set(free, 'board', A, bob)).status === 403 && (await go('/link', form({ id: one, part: 'board', link: A }), bob)).status === 403);
  ok('not from another site', (await go(`/api/results/${one}/link`, form({ part: 'board', link: A }), ann, { Origin: 'https://example.org' })).status === 403 && (await go('/link', form({ id: one, part: 'board', link: A }), ann, { Origin: 'https://example.org' })).status === 403);
  ok('not over plain HTTP', (await go(`/api/results/${one}/link`, form({ part: 'board', link: A }), ann, {}, 'http://dbcc.net')).status >= 400);
  ok('wrong ones', (await set(one, 'board', 'https://example.org/motherboards/1')).status === 400 && (await set(one, 'board')).status === 400 && (await set(one, 'x', A)).status === 400 && (await set(one, 'constructor', A)).status === 400 && Object.keys(await of(one)).length === 0);
  const r = await set(one, 'board', A + '?x=1'); ok('set', r.status === 200 && r.parts.length === 5 && r.parts[0].path === '/motherboards/s/asus-vl-i486sv2gx4', r.text); await set(one, 'chipset', C);
  p = await of(one); ok('now everybody sees them', p.board.path === '/motherboards/s/asus-vl-i486sv2gx4' && p.chipset.path === '/chipsets/55' && !p.storage && !('offers' in p.board), JSON.stringify(p));
  let t = (await go('/r/' + one)).text; ok('on the simple page', t.includes(`<a href="${A}">ASUS VL I486SV2GX4</a>`) && t.includes(`<a href="${C}">chipset 55 on The Retro Web</a>`) && !t.includes('action="/link"') && !(await go('/r/' + two)).text.includes('The Retro Web'), t.slice(900, 3500));
  ok('the code stays as it is', (await go('/api/results/' + one)).code === machine({ index: 1, chipset: 'SIS 85C471', board: '' }));
  p = await of(two, bob); ok('offered to the same chipset', JSON.stringify([p.chipset.offers, p.board.offers]) === '[[{"path":"/chipsets/55","why":""}],[{"path":"/motherboards/s/asus-vl-i486sv2gx4","why":"same chipset and BIOS date"}]]' && !p.chipset.path && Object.keys(await of(two)).length === 0 && !(await of(other, bob)).chipset.offers.length && !(await of(other, bob)).board.offers.length, JSON.stringify(p));
  t = (await go('/r/' + two, undefined, bob)).text; ok('with yes and no on the simple page', t.includes('value="Yes"') && t.includes(`name="link" value="${C}"`) && t.includes('value="Add link"'), t.slice(900, 3500));
  ok('yes', (await go('/link', form({ id: two, part: 'chipset', link: C }), bob)).to === '/r/' + two && (await of(two)).chipset.path === '/chipsets/55');
  await set(three, 'chipset', '', bob, { do: 'no' }); ok('no', Object.keys(await of(three)).length === 0 && !(await of(three, bob)).chipset.offers.length && !(await go('/r/' + three)).text.includes('The Retro Web'));
  await set(other, 'chipset', 'https://theretroweb.com/chipsets/9', bob);

  const ids = async q => [...new Set((await go('/search?' + q)).text.match(/\/r\/\w{8}/g) || [])].map(x => x.slice(3)).sort().join();
  ok('search by the name in a link', await ids('q=i486sv2gx4') === one && await ids('board=ASUS+VL/I486SV2GX4') === one && await ids('video=i486sv2gx4') === '' && await ids('board=i486sv2gx4&q=nothing') === '' && (await ids('chipset=85c471')).split(',').length === 4, await ids('q=i486sv2gx4'));
  const d1 = await save(21, bob, 'D'), d2 = await save(22, bob, 'D'), DRIVE = 'https://theretroweb.com/harddrives/s/quantum-fireball-ex6-4a';
  ok('a drive', (await set(d1, 'drive', DRIVE, bob)).status === 200 && (await of(d1)).drive.path === '/harddrives/s/quantum-fireball-ex6-4a' && JSON.stringify((await of(d2, bob)).drive.offers) === '[{"path":"/harddrives/s/quantum-fireball-ex6-4a","why":""}]' && await ids('drive=ex6.4a') === d1 && await ids('storage=ex6.4a') === '' && await ids(new URLSearchParams({ q: DRIVE }).toString()) === d1, JSON.stringify(await of(d2, bob)));
  ok('a drive: only as one', (await set(d1, 'storage', DRIVE, bob)).status === 400 && (await set(d1, 'drive', C, bob)).status === 400 && (await set(d1, 'drive', '', bob, { do: 'integrated' })).status === 400 && textFor('/harddrives/12') === 'drive 12 on The Retro Web');
  for (const id of [d1, d2]) { await env.DB.prepare('DELETE FROM links WHERE id = ?').bind(id).run(); await env.DB.prepare('UPDATE results SET hidden = 1 WHERE id = ?').bind(id).run(); }
  /* on the mainboard, without a page */
  const [v1, v2, v3] = [await save(11, bob, 'V'), await save(12, bob, 'V'), await save(13, bob, 'V')], on = { do: 'integrated' };
  await env.DB.prepare("UPDATE facts SET video = 'ATI RAGE128' WHERE id = ?").bind(v1).run();
  ok('integrated: only storage and video', (await set(v1, 'board', '', bob, on)).status === 400 && (await set(v1, 'chipset', '', bob, on)).status === 400 && (await set(v1, 'video', '', ann, on)).status === 403 && (await set(v1, 'video', '', bob, on)).parts[4].path === '/integrated');
  t = (await go('/r/' + v1)).text; ok('integrated: shown without a link', t.includes('Integrated on the mainboard') && !/href="[^"]*integrated/i.test(t) && Object.keys(await of(v1)).join() === 'video', t.slice(900, 3500));
  ok('integrated: found', await ids('q=integrated') === v1 && await ids('video=integrated') === v1 && await ids('storage=integrated') === '');
  t = (await go('/r/' + v2, undefined, bob)).text; ok('integrated: a button for two parts', t.split('value="Integrated"').length === 3);
  ok('integrated: on the simple page', (await go('/link', form({ id: v2, part: 'storage', do: 'integrated' }), bob)).to === '/r/' + v2 && (await of(v2)).storage.path === '/integrated');
  ok('integrated: not by pasting it', (await set(v3, 'video', 'https://theretroweb.com/integrated', bob)).status === 400);
  t = (await go('/admin', undefined, '', { Authorization: 'Basic ' + btoa('x:test-only') })).text; ok('integrated: admin', t.includes('<td>integrated</td>'));
  /* offered for the same name, not for a similar one */
  const { partsOf } = await import('../src/links.js'), card = async video => { const r = (await import('../../web/speedsys-code.js')).default.decode(codes['e_86box.txt']); const { factsOf } = await import('../src/search.js'); r.videoPci = null; r.videoCard = video; return [factsOf(r).video, (await partsOf(env, 'none', r, true)).find(x => x.part === 'video').offers]; };
  const [n1, o1] = await card('ATI RAGE128'), [n2, o2] = await card('ATI RAGE128X');
  ok('integrated: offered for the same name only', n1 === 'ATI RAGE128' && n2 === 'ATI RAGE128X' && o1.length === 1 && o1[0].path === '/integrated' && o2.length === 0, JSON.stringify([n1, o1, n2, o2]));
  for (const id of [v1, v2, v3]) { await env.DB.prepare('DELETE FROM links WHERE id = ?').bind(id).run(); await env.DB.prepare('UPDATE results SET hidden = 1 WHERE id = ?').bind(id).run(); }

  /* names that are alike, and others that only look so */
  const same = (a, b) => alike(a, b) > 0 && alike(b, a) > 0, other2 = (a, b) => alike(a, b) === 0 && alike(b, a) === 0;
  for (const [a, b] of [['ASUS A7V333', 'ASUS A7V333-X REV 1.02'], ['INTEL 82430VX (TRITON II)', 'INTEL 82430TX (MOBILE TRITON II)'], ['PROMISE PDC20775 SATAII150 TX2PLUS', 'PROMISE PDC20775 SATAII150 TX2PLUS / VIA VT82XXXX EIDE'], ['ATI RADEON 7000/ RADEON VE GUI+3D ACCELERATOR', 'ATI RADEON 7000'], ['PCI 197B:2368', 'JMICRON 197B:2368'], ['VIA KT266/A,KT333', 'VIA KT333']]) ok(`alike: ${a} | ${b}`, same(a, b), alike(a, b));
  for (const [a, b] of [['NVIDIA 10DE:036E', 'NVIDIA 10DE:00FE'], ['NVIDIA 10DE:036E', 'NVIDIA 10DE:036F'], ['ASUS A7V333', 'ASUS P5A-B'], ['ATI RADEON 7000', 'NVIDIA GEFORCE 7000'], ['INTEL 82430VX', 'INTEL 82371SB PIIX3 DUAL EIDE'], ['S3 TRIO64 PCI GUI ACCELERATOR', 'CIRRUS LOGIC CL-GD5446 GUI ACCELERATOR'], ['ATI', 'ATI RADEON 7000'], ['', '']]) ok(`not alike: ${a} | ${b}`, other2(a, b), alike(a, b));
  const near = []; for (const [i, chipset] of ['OPTI 82C895', 'OPTI 82C895A', 'OPTI 82C895B', 'OPTI 82C895C', 'OPTI 82C899', 'UMC 82C881'].entries()) { const id = (await go('/api/results', machine({ index: 20 + i, chipset }), bob)).id; near.push(id); if (i) await set(id, 'chipset', 'https://theretroweb.com/chipsets/' + (100 + i), bob); }
  p = (await of(near[0], bob)).chipset.offers; ok('similar ones: at most three, the nearest first, with the reason', p.length === 3 && p.every(x => /^linked for OPTI 82C895[ABC]$/.test(x.why)), JSON.stringify(p));
  t = (await go('/r/' + near[0], undefined, bob)).text; ok('similar ones on the simple page', t.includes('Is it one of these?') && t.includes('(linked for OPTI 82C895A)') && t.includes('None of these'), t.slice(900, 3500));
  for (const id of near) await env.DB.prepare('UPDATE results SET hidden = 1 WHERE id = ?').bind(id).run(); ok('not from hidden ones', (await of(await save(30, bob, 'OPTI 82C895'), bob)).chipset.offers.length === 0);

  const at = q => ids(new URLSearchParams(q).toString()), both = [one, two].sort().join();
  ok('search by an address', await at({ q: C }) === both && await at({ q: 'www.theretroweb.com/chipsets/55/?x=1' }) === both && await at({ chipset: C }) === both && await at({ q: A }) === one && await at({ q: C, board: A }) === one, await at({ q: C }));
  ok('search by an address: not in another field, not the start of one, not a no', await at({ video: C }) === '' && await at({ q: 'https://theretroweb.com/chipsets/5' }) === '' && await at({ q: 'https://theretroweb.com/' }) === '');
  t = (await go('/r/' + one)).text; ok('a link to the results with the same part', t.includes('href="/search?q=https%3A%2F%2Ftheretroweb.com%2Fchipsets%2F55"'), t.slice(900, 3500));

  const { views } = await import('../public/view.js'), { default: D } = await import('../../web/speedsys-code.js'), kit = { el: (tag, props, ...k) => k.flat(9).filter(Boolean).join(''), card: (...k) => k.flat(9).join(), list: rows => rows.map(x => x.flat(9).filter(Boolean).join('|')).join('\n'), lineChart: () => '', bar: () => '' };
  const shown = (board, parts) => views(kit).result(Object.assign(D.decode(machine({})), { board, parts })).left.join('\n'), mine = [{ part: 'board', path: '/motherboards/s/asus-x' }];
  ok('an unknown board gets its name', shown('', mine).includes('Mainboard|ASUS X|says the submitter') && shown('REAL', mine).includes('Mainboard|REAL\n') && shown('', []).includes('Mainboard|Unknown'), shown('', mine).slice(0, 900));

  const admin = f => go('/admin', f && form(f), '', { Authorization: 'Basic ' + btoa('x:test-only') }); t = (await admin()).text;
  ok('admin: shown', t.includes(`<a href="${A}">/motherboards/s/asus-vl-i486sv2gx4</a>`) && t.split('Remove the links').length === 9, t.split('Remove the links').length);
  await admin({ id: one, do: 'unlink' }); ok('admin: removed', Object.keys(await of(one)).length === 0 && Object.keys(await of(two)).length === 1);
  await set(two, 'chipset', '', bob, { do: 'remove' }); ok('the owner removes one', Object.keys(await of(two)).length === 0 && !(await of(one, ann)).chipset.offers.length);
  await admin({ id: other, do: 'hide' }); ok('not for a hidden one', (await set(other, 'chipset', C, bob)).status === 403); await admin({ id: other, do: 'delete' });
  ok('deleted with the result', (await env.DB.prepare('SELECT COUNT(*) AS n FROM links WHERE id = ?').bind(other).first()).n === 0);
}),
group('similar ones', async () => {
  const { factsOf, compare, keep } = await import('../src/search.js'), { decode } = (await import('../../web/speedsys-code.js')).default, env = environment(':memory:', 'x'), f = (name, cpuid, mhz) => { const r = decode(machine({})); Object.assign(r.cpu, { name, cpuid, mhz }); return factsOf(r); };
  for (const [name, id, want] of [['AMD AM5X86', '04E4', 4], ['CYRIX CX486DLC', null, 4], ['INTEL 386DX', null, 3], ['INTEL PENTIUM', '052C', 5], ['AMD K6-2', '058C', 5], ['CYRIX M II', '0601', 5], ['INTEL PENTIUM II', '0651', 6], ['AMD ATHLON XP', '06A0', 6], ['INTEL PENTIUM 4', '0F29', 15], ['INTEL PENTIUM III', null, 6], ['WHO KNOWS', null, null], [null, null, null]]) ok(`class: ${name} ${id}`, f(name, id, 100).cpu_class === want, f(name, id, 100).cpu_class);
  const add = async (id, change) => { const r = decode(machine({})); change(r); await env.DB.prepare('INSERT INTO results (id, code, created, source, cpu, drive) VALUES (?, ?, 1, ?, ?, ?)').bind(id, id, 'web', '', '').run(); await keep(env, id, r); };
  const cpu = (name, mhz, benchmark) => r => { Object.assign(r.cpu, { name, mhz, benchmark }); }, disk = (sizeMB, randomAccessMs, average) => r => { r.disk.sizeMB = sizeMB; r.disk.randomAccessMs = randomAccessMs; r.disk.read.average = average; };
  await add('a1', r => { cpu('INTEL 486DX2', 66, 25)(r); disk(500, 20, 2000)(r); }); await add('a2', r => { cpu('AMD AM5X86', 133, 48)(r); disk(16000, .5, 9000)(r); }); await add('a3', r => { cpu('INTEL PENTIUM', 100, 80)(r); disk(4000, .8, 4000)(r); }); await add('a4', r => { cpu('INTEL 486SX', 25, 10)(r); disk(160000, 14, 50000)(r); });
  const of = async change => { const r = decode(machine({})); change(r); const { all } = await compare(env, 'own', r, decode); return name => { const x = all.find(y => y.name === name); return [x.values.join(), x.like]; }; };
  let g = await of(r => { cpu('AMD AM486DX4', 100, 37)(r); disk(8000, 1, 5000)(r); });
  ok('similar: processors', JSON.stringify(g('Processor benchmark')) === '["25,48","486 class, 50 to 200 MHz"]', JSON.stringify(g('Processor benchmark'))); ok('similar: flash with flash', JSON.stringify(g('Linear read')) === '["4000,9000","SSDs and memory cards, 1.95 GB to 31.25 GB"]', JSON.stringify(g('Linear read')));
  g = await of(r => { cpu('INTEL 486DX', 33, 15)(r); disk(1000, 18, 3000)(r); }); ok('similar: half and double count', g('Processor benchmark')[0] === '10,25', JSON.stringify(g('Processor benchmark'))); ok('similar: disks of about the same size', g('Linear read')[0] === '2000' && g('Linear read')[1] === 'hard disks, 250 MB to 3.91 GB', JSON.stringify(g('Linear read')));
  g = await of(r => { cpu('AMD ATHLON XP', 1800, 1300)(r); disk(8000, null, 5000)(r); r.disk.averageSeekMs = null; }); ok('similar: none yet', g('Processor benchmark')[0] === '' && /^Pentium Pro, II, III or Athlon class/.test(g('Processor benchmark')[1])); ok('similar: not known, then all', g('Linear read')[0] === '2000,4000,9000,50000' && g('Linear read')[1] === null, JSON.stringify(g('Linear read')));
  g = await of(cpu('INTEL 486', null, 20)); ok('similar: no clock, then all of the class', g('Processor benchmark')[0] === '10,25,48' && g('Processor benchmark')[1] === '486 class');
}),
group('deleting, and a corrected clock', async () => {
  const env = environment(':memory:', 'test-only', {}); let ip = 0;
  const go = async (path, body, cookie = '', more = {}, host = 'https://dbcc.net') => { const r = await worker.fetch(new Request(host + path, { method: body === undefined ? 'GET' : 'POST', body, headers: { 'CF-Connecting-IP': '10.4.0.' + ip++, Cookie: cookie, ...(body !== undefined && { Origin: host }), ...more } }), env);
    const text = await r.text(); let a = {}; try { a = JSON.parse(text); } catch { /* a page */ } return { status: r.status, text, to: r.headers.get('Location'), cookie: r.headers.getSetCookie()[0]?.split(';')[0], ...a }; };
  const login = async (name, k) => (await go('/login/password', JSON.stringify({ do: 'new', name, fresh: k.repeat(43) }))).cookie, ann = await login('Ann', 'a'), bob = await login('Bob', 'b');
  const save = async (o, who) => (await go('/api/results', machine(o), who)).id, one = await save({ index: 1 }, ann), two = await save({ index: 2 }, ann), free = await save({ index: 3 });
  const del = (id, who, more, sure = '1', host) => go('/delete', new URLSearchParams({ id, sure }), who, more, host), there = async id => (await go('/r/' + id)).status === 200;
  ok('delete: the owner has the button, others not', (await go('/r/' + one, undefined, ann)).text.includes('action="/delete"') && !(await go('/r/' + one, undefined, bob)).text.includes('/delete') && !(await go('/r/' + one)).text.includes('/delete') && !(await go('/r/' + free, undefined, ann)).text.includes('/delete') && (await go('/me', undefined, ann)).text.split('action="/delete"').length === 3);
  for (const [what, r, want] of [['not logged in', await del(one, ''), 302], ['another login', await del(one, bob), 403], ['nobody owns it', await del(free, ann), 403], ['from another site', await del(one, ann, { Origin: 'https://example.org' }), 403], ['not confirmed', await del(one, ann, {}, ''), 400], ['over HTTP', await del(one, ann, {}, '1', 'http://dbcc.net'), 403], ['by an address', await go('/delete?id=' + one + '&sure=1', undefined, ann), 404]]) ok(`delete, ${what}: refused`, r.status === want && await there(one) && await there(free), r.status);
  let r = await del(one, ann); ok('delete: gone', r.status === 302 && r.to === '/me' && !(await there(one)) && await there(two) && (await go('/api/results/' + one)).status === 404 && (await go('/r/' + one + '.png')).status === 404, [r.status, r.to]);
  ok('delete: not in any list', !(await Promise.all(['/search', '/u/ann', '/me', '/charts'].map(p => go(p, undefined, ann)))).some(p => p.text.includes(one)) && (await go('/search')).text.includes('2 results'));
  ok('delete: twice', (await del(one, ann)).status === 403);
  ok('delete: kept, and the code alone does not bring it back', (await env.DB.prepare('SELECT hidden, code FROM results WHERE id = ?').bind(one).first()).hidden === 2 && (await save({ index: 1 })) === one && !(await there(one)));
  const admin = { Authorization: 'Basic ' + btoa('admin:test-only') }; ok('delete: the admin page knows', (await go('/admin', undefined, '', admin)).text.includes('deleted by its owner'));
  await go('/admin', new URLSearchParams({ id: one, do: 'show' }), '', admin); ok('delete: and can show it again', await there(one));

  /* SPEEDSYS said 700 MHz to a processor of 3000 */
  const fast = await save({ cpu: 'INTEL CORE2 DUO E8400', mhz: 700, index: 5000 }); await go('/search');
  for (const s of ["results SET mhz = 3000, cpu = 'INTEL CORE2 DUO E8400 3000 MHz'", 'facts SET version = 0']) await env.DB.prepare(`UPDATE ${s} WHERE id = ?`).bind(fast).run();
  const page = (await go('/r/' + fast)).text, list = (await go('/search?cpu=e8400')).text, f = await env.DB.prepare('SELECT cpu, cpu_mhz FROM facts WHERE id = ?').bind(fast).first();
  ok('clock: the page', page.includes('E8400 3000 MHz') && page.includes('corrected') && !/700 ?MHz|700&nbsp;MHz/.test(page), page); ok('clock: the search', list.includes('E8400</a></td><td align="right">3000</td>') && f.cpu === 'INTEL CORE2 DUO E8400 3000 MHZ' && f.cpu_mhz === 3000, [list, f]);
  const like = (await go('/api/compare', machine({ cpu: 'INTEL CORE2 DUO E8400', mhz: 700, index: 5000 }))).all[0].like; ok('clock: compared as 3000', like === null || /1500 to 6000/.test(like), like);
  ok('clock: others as they were', !(await go('/r/' + two)).text.includes('corrected') && (await go('/api/results/' + fast)).mhz === 3000);
}),
group('the newest 100', async () => {
  const { keep } = await import('../src/search.js'), { decode } = (await import('../../web/speedsys-code.js')).default, env = environment(':memory:', 'x');
  const add = async i => { const id = 'n' + String(i).padStart(7, '0'), r = decode(machine({})); r.cpu.benchmark = 1000 - i; r.disk.randomAccessMs = i; await env.DB.prepare('INSERT INTO results (id, code, created, source, cpu, drive) VALUES (?, ?, ?, ?, ?, ?)').bind(id, id, i, 'web', 'X', '').run(); await keep(env, id, r); };
  const get = async q => { const t = await (await worker.fetch(new Request('https://dbcc.net/search' + q, { headers: { 'CF-Connecting-IP': '10.3.0.1' } }), env)).text(), ids = t.match(/\/r\/n\d{7}/g).map(x => +x.slice(4)); return [ids.length, ids[0], ids.at(-1), (t.match(/The 100 \w+ of \d+ results|\d+ results/) || [])[0], /page=|>Next/.test(t)].join(); };
  for (let i = 1; i <= 100; i++) await add(i);
  ok('100 are all shown', await get('') === '100,100,1,100 results,false', await get('')); for (let i = 101; i <= 103; i++) await add(i);
  for (const [q, want] of [['', '100,103,4,The 100 newest of 103 results,false'], ['?page=1', '100,103,4,The 100 newest of 103 results,false'], ['?sort=cpu_index', '100,1,100,The 100 fastest of 103 results,false'], ['?sort=disk_access', '100,1,100,The 100 shortest of 103 results,false']]) ok(`more than 100: ${q}`, await get(q) === want, await get(q));
}),
group('an older database', async () => {
  /* What the live one goes through: the tables as they were, then src/emulator.sql, src/similar.sql, src/bus.sql, src/clock.sql and src/vga.sql */
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(':memory:'), now = readFileSync(at('../src/schema.sql'), 'utf8'), old = now.replace(/^  (said|mhz|ruling|emulator|cpu_class|cpu_mhz|disk_flash|disk_mb|bus|transfer|vga_\w+|video_id|storage_id|fsb) .*\n/gm, '').replace(/^CREATE INDEX .*\((version|video_id|storage_id|part|expires|created)\);\n/gm, l => / results /.test(l) ? l : '').replace(/^CREATE TABLE IF NOT EXISTS pci_\w+ [^;]*;\n/gm, '').replace(/,( *--.*\n\);)/, '$1');
  const columns = t => db.prepare(`PRAGMA table_info(${t})`).all().map(x => x.name).sort().join();
  db.exec(old); const before = columns('results'); for (const f of ['emulator', 'similar', 'bus', 'clock', 'vga', 'pci-names', 'fsb', 'pci-storage']) db.exec(readFileSync(at(`../src/${f}.sql`), 'utf8')); const got = columns('results') + columns('facts');
  { const all = () => JSON.stringify(db.prepare("SELECT name FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name").all()), changed = all(), p = columns('pci_names'); db.exec('DROP TABLE results; DROP TABLE facts; DROP TABLE pci_names; DROP TABLE pci_storage'); db.exec(now); ok('the same tables and indexes after the change', changed === all() && p && p === columns('pci_names'), changed + all()); }
  const links = columns('links'); db.exec('DROP TABLE links'); db.exec(readFileSync(at('../src/links.sql'), 'utf8')); ok('the same table for links', links && links === columns('links'), links);
  ok('the same columns after the change', got === columns('results') + columns('facts') && before !== columns('results'), got);
}),
group('limit', async ({ dos }) => {
  /* 45: a new minute can start in between, and then one of the two still gets more than 20 */
  let seen = 0; for (let i = 0; i < 45; i++) if (/ 429 /.test(await dos(c))) seen++; ok('too many: 429', seen > 0);
})]);

/* The graduations: no label outside or over another, no line through a label */
{ const { DRIVES, NARROW, PROCESSORS, WIDE, labels, says, scale } = await import('../public/marks.js');
  for (const [name, sets] of [['processors', PROCESSORS], ['drives', DRIVES]]) for (const [end] of sets) for (const size of [WIDE, NARROW]) {
    const all = labels(scale(sets, end * .9), size), last = m => m.x + m.name.length, up = m => m.row < size.lanes, out = m => up(m) ? -m.row : m.row;
    const bad = all.flatMap(a => [(a.x < 0 || last(a) > size.columns || a.at > last(a)) && a.name,
      ...all.map(b => a !== b && up(a) === up(b) && ((a.row === b.row && a.x <= b.x && last(a) + .5 > b.x) || (out(a) > out(b) && a.at > b.x - .1 && a.at < last(b))) && `${a.name} / ${b.name}`)]).filter(Boolean);
    ok(`graduations, ${name} to ${end}, ${size.columns} columns`, !bad.length, bad.join('; '));
  }
  ok('the scales', [1, 300, 334, 336, 1339, 1341, 2679, 2681, 2767, 10719, 10721, 52865, 107199, 107201, 999999.99].map(v => scale(DRIVES, v).end).join() === '350,350,350,1400,1400,2800,2800,11200,11200,11200,112000,112000,112000,1000000,1000000');
  ok('the scales of processors', [669, 671, 2679, 2681, 10719, 10721, 90000].map(v => scale(PROCESSORS, v).end).join() === '700,2800,2800,11200,11200,22400,22400');
  ok('the fastest marks', [PROCESSORS, DRIVES].map(s => s.at(-1)[1].at(-1).slice(0, 2)).join() === 'i7-4790K,11000,SATA300 Limit,620000');
  ok('the estimates are on the two largest scales only, and said to be that', DRIVES.filter(([, m]) => m.some(x => / \(an estimate\)$/.test(says({ name: x[0], value: x[1] })))).map(([e]) => e).join() === '112000,1000000' && says({ name: 'UDMA33 Limit', value: 20000 }) === 'UDMA33 Limit: 20000 (an estimate)' && says({ name: 'SATA150 Limit', value: 105000 }) === 'SATA150 Limit: 105000 (an estimate)' && says({ name: 'QFB lct10', value: 440 }) === 'QFB lct10: 440');
  /* The same drives everywhere: wide, narrow, the simple page and the picture */
  { const { screen } = await import('../public/screen.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js');
    for (const [index, names] of [[2767.43, ['QFB lct10', 'Maxtor D740X']], [48602.38, ['QFB lct10', 'Maxtor D740X', ...['UDMA33 Limit', 'UDMA66 Limit', '33MHz PCI Limit', 'SATA150 Limit']]], [999999.99, ['UDMA33 Limit', 'UDMA66 Limit', '33MHz PCI Limit', 'SATA150 Limit', 'SATA300 Limit']]]) {
      const r = decode(codes['f_ok.txt']); r.cpu.benchmark = null; r.disk.index = index; const said = [];
      screen(r, '', (tag, a, ...k) => { if (tag === 'text') said.push(...k); return { append() {} }; });
      const wide = said.filter(t => /\(\d.* GB\)$| Limit$/.test(t)).map(t => t.replace(/\(.*/, '')).sort().join(), narrow = labels(scale(DRIVES, index), NARROW).map(m => m.name).sort().join(), want = [...names].sort().join();
      ok(`the drives at ${index}`, wide === want && narrow === want && said.includes(index.toFixed(2)), wide + ' / ' + narrow);
    } }
}

/* The controller of the boot drive */
{ const { controller } = await import('../public/text.js'), { factsOf } = await import('../src/search.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js');
  for (const [f, want] of [['s_vlbide.txt', 'VLB IDE'], ['s_opti.txt', 'OPTi 82C611'], ['s_piix.txt', 'Intel 82371SB PIIX3 Dual EIDE'], ['s_scsi.txt', 'NCR/LSI 53C810/A/AE PCI-SCSI I/O Processor'], ['s_nodrive.txt', '']]) {
    const r = decode(codes[f]); ok(`controller, ${f}`, controller(r) === want && (!want || factsOf(r).storage === want.toUpperCase()), controller(r)); }
  ok('a controller without a name', controller({ storagePci: 0, pci: [{ vendor: 'ABCD', device: '1234' }] }) === 'PCI ABCD:1234');
}
/* The report display */
{ const { report: shown } = await import('../public/text.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js');
  for (const [f, code] of Object.entries(codes)) { const t = shown(decode(code)), l = t.split('\n'); ok(`report display, ${f}`, l.every(x => x.length <= 80) && !/undefined|null|NaN|\[object/.test(t) && /^Processor {9}: \S/m.test(t) && l.at(-1) === 'End of report.', l.find(x => x.length > 80 || /undefined|null|NaN/.test(x))); }
  const t = shown(decode(full())); ok('report display, everything', !/undefined|null|NaN|\[object/.test(t) && /Memory Modules/.test(t) && /Memory Type  *: SDRAM/.test(t), t.match(/.*(undefined|null|NaN).*/)?.[0]);
  const old = parse(clean(report())), u = shown(old); ok('report display, a report without a code', !/undefined|null|NaN|SECRET/.test(u) && /Cache Level 1/.test(u), u.match(/.*(undefined|null|NaN).*/)?.[0]);
}
/* The memory graph: 11 points in older codes, 41 in newer ones, always with the same marks below */
{ const { views } = await import('../public/view.js');
  for (const [f, n, graphs] of [['f_ok.txt', 11, 0], ['n_41.txt', 41, 1], ['n_41mmx.txt', 41, 2], ['n_81.txt', 81, 1], ['n_81mmx.txt', 81, 2]]) {
    const r = createRequire(import.meta.url)('../../web/speedsys-code.js').decode(codes[f]), charts = [], none = () => null;
    views({ el: none, card: none, list: none, bar: none, lineChart: c => { charts.push(c); } }).result(r);
    const mem = charts.filter(c => /^Memory/.test(c.label));
    ok(`memory graph, ${f}`, mem.length === (graphs || (r.memory?.readMMX ? 2 : 1)) && mem.every(c => c.x.length === n && c.places.length === n && c.places[0] === 0 && c.places.at(-1) === 1 && c.places.every((p, i) => !i || p > c.places[i - 1]) && c.series.every(s => s.points.length === n) && new Set(c.x).size === n
      && c.ticks.map(([i, x]) => x).join() === '4 KB,16 KB,64 KB,256 KB,1 MB,4 MB'), JSON.stringify(mem[0]?.ticks));
  }
}
/* The memory graph to 64 MB, for a processor with more than 2 MB of cache */
{ const { views } = await import('../public/view.js'), { screen } = await import('../public/screen.js'), { fromPicture, texts, unpack } = await import('../public/pcx.js'), { FONT } = await import('../public/font.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js');
  const none = () => null, drawn = r => { const t = [], lines = [], marks = []; screen(r, '', (tag, a, s) => { if (tag === 'text') t.push([s, a]); if (tag === 'polyline') lines.push(a.points.split(' ').map(p => p.split(',').map(Number))); if (tag === 'path' && a.class === 'dots' && /^M\d+\.5 281V463$/.test(a.d)) marks.push(parseInt(a.d.slice(1), 10)); return { append() {} }; }); return { t, lines: lines.filter(l => l[0][0] === 373), marks }; };
  for (const big of [0, 1]) {
    const r = decode(format2({ big })), n = big ? 57 : 15, charts = []; r.cacheKB = [32, 256, 12288];
    for (const k of ['read', 'write', 'move']) r.memory[k].points = r.memory.blockKB.map((_, i) => 40000 - i * 500);
    ok(`64 MB, ${n} sizes: decoded`, r.memory.blockKB.length === n && r.memory.blockKB.at(-1) === 65536 && r.memory.cacheBlocksKB.join() === '32,8192' && r.memory.read.cache.length === 2 && r.disk.model === 'TEST DRIVE', JSON.stringify(r.memory));
    views({ el: none, card: none, list: none, bar: none, lineChart: c => { charts.push(c); } }).result(r); const c = charts.find(c => /^Memory/.test(c.label));
    ok(`64 MB, ${n} sizes: the chart`, c.places[0] === 0 && c.places.at(-1) === 1 && c.places.every((p, i) => !i || p > c.places[i - 1]) && new Set(c.x).size === n && c.ticks.map(x => x[1]).join() === '4 KB,16 KB,64 KB,256 KB,1 MB,4 MB,16 MB,64 MB', JSON.stringify(c.ticks));
    const d = drawn(r), below = d.t.filter(([, a]) => a.x > 372 && a.y > 462).map(x => x[0]);
    ok(`64 MB, ${n} sizes: the screen`, d.lines.length === 3 && d.lines.every(l => l.length === n && l.at(-1)[0] === 622 && l.every(p => p[0] >= 373 && p[0] <= 622)) && d.marks.join() === '409,444,480,516,552,587' && below.join() === '4,16,64,256,1M,4M,16M,64M' && d.t.some(x => x[0] === 'Cache level 3(12288 KB)') === false, JSON.stringify([below, d.marks, d.lines[0]]));
    r.memory.cacheBlocksKB = [32, 256, 8192]; for (const k of ['read', 'write', 'move']) r.memory[k].cache = [3, 2, 1];
    ok(`64 MB, ${n} sizes: a cache of five digits`, drawn(r).t.some(x => x[0] === 'Cache level 3(12288 KB)') && drawn(r).t.some(x => x[0] === 'Cache level 2 (256 KB)'));
  }
  { const d = drawn(decode(codes['n_41.txt'])); ok('4 MB: the screen as before', d.marks.join() === '423,473,523,573' && d.lines.every(l => l.at(-1)[0] === 622) && d.t.some(x => x[0] === '4 KB') && d.t.some(x => x[0] === '4096'), JSON.stringify(d.marks)); }
  /* A picture with the new marks: made from an old one, its curves replaced by one that falls by a dot each four */
  const image = unpack(new Uint8Array(readFileSync(at('pictures/memory480b1.pcx')))), px = image.px.slice(), old = parse(clean(fromPicture(image))), at2 = (x, y, c) => { px[y * 640 + x] = c; };
  const write = (x, y, s) => [...s].forEach((l, i) => { for (let j = 0; j < 8; j++) { const bits = parseInt(FONT[l].slice(j * 2, j * 2 + 2), 16); for (let k = 0; k < 6; k++) at2(x + i * 6 + k, y + j, bits & 128 >> k ? 15 : 0); } });
  const kind = texts(image).find(t => /^Writing$/.test(t.text) && t.x > 530); let color = 0; for (let y = kind.y; y < kind.y + 8; y++) { const c = px[y * 640 + 528]; if (c && c !== 3 && c !== 11) color = c; }
  for (let y = kind.y + 8; y < 463; y++) for (let x = 373; x < 622; x++) if (px[y * 640 + x] === color) at2(x, y, 0);
  for (let x = 373; x <= 622; x++) at2(x, 380 + (x - 373 >> 2), color);
  for (let y = 464; y < 472; y++) for (let x = 373; x < 622; x++) at2(x, y, 0);
  for (const [t, x] of [['4', 378], ['16', 390], ['64', 426], ['256', 456], ['1M', 498], ['4M', 534], ['16M', 564], ['64M', 600]]) write(x, 464, t);
  const t = clean(fromPicture({ ...image, px })), m = parse(t).memory;
  ok('64 MB: a picture', m.write.points.length === 57 && m.blockKB.at(-1) === 65536 && m.blockKB[0] === 4 && m.write.points.every((v, i, a) => !i || v <= a[i - 1]) && m.write.points[0] > m.write.points[56] * 2 && clean(t) === t, JSON.stringify(m)); ok('4 MB: a picture as before', old.memory.blockKB.length === 41);
  /* Real runs with a made-up L3, only on the PC they were made on */
  for (const n of ['nextbm12', 'nextbm32']) if (existsSync(at(`pictures/${n}.pcx`))) {
    const raw = textOf(readFileSync(at(`pictures/${n}.txt`))), code = decode(codeIn(raw)), said = parse(clean(raw)), seen = parse(clean(fromPicture(unpack(new Uint8Array(readFileSync(at(`pictures/${n}.pcx`))))))), { factsOf } = await import('../src/search.js');
    ok(`${n}: code, report and picture agree`, code.memory.blockKB.length === 57 && seen.memory.blockKB.length === 57 && code.cacheKB[2] === said.cacheKB[2] && said.cacheKB[2] === seen.cacheKB[2] && factsOf(code).memory === factsOf(said).memory && ['write', 'readMMX', 'writeMMX', 'moveMMX'].every(k => seen.memory[k].points.every((v, i) => Math.abs(v - code.memory[k].points[i]) < code.memory[k].max * .03)), JSON.stringify(seen.memory)); }
  /* More than 4 GB of memory */
  for (const mb of [8192, 127040]) { const { report: shown } = await import('../public/text.js'), x = parse(clean(report().replace('256 MB (SDRAM PC133)', mb + ' MB')));
    ok(`${mb} MB of memory`, x.memoryMB === mb && shown(x).includes(`: ${mb} MB`) && drawn(x).t.some(t => t[0] === `: ${mb} MB`), [x.memoryMB, drawn(x).t.filter(t => / MB$/.test(t[0])).map(t => t[0])]); }
}
/* The clock of the time stamp counter: from codes, reports and pictures, or not at all */
{ const { report: shown } = await import('../public/text.js'), { screen } = await import('../public/screen.js'), { views } = await import('../public/view.js'), { fromPicture, unpack } = await import('../public/pcx.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js');
  const page = r => { let v; const el = (tag, p, ...k) => k.flat(9).join(''); views({ el, card: (t, o, ...k) => k, bar: () => '', lineChart: () => '', list: l => { for (const x of l) if (x && x[0] === 'Speed via TSC') v = x[1]; } }).result(r); return v; };
  const box = r => { const t = []; screen(r, '', (tag, a, s) => { if (s && a.x < 300) t.push(s); return { append() {} }; }); const i = t.indexOf('Speed via TSC'); return i < 0 ? undefined : [t[i + 1].slice(2), t[i - 2], t[i + 2]]; };
  const is = (what, r, mhz, more = '') => { const b = box(r), line = /^Frequency via TSC : (.*)$/m.exec(shown(r));
    ok(`TSC, ${what}`, mhz === null ? !b && !line && page(r) === undefined : b && b[0] === `${mhz} MHz${more && '  ' + more}` && line?.[1] === `${mhz} MHz` && page(r) === `${mhz} MHz`, JSON.stringify([b, line && line[0], page(r)])); return b; };
  const amd = (name, sign, mhz = 1830) => decode(format2({ tsc: mhz, name, id: [sign, 0x0383FBFF] }));
  is('an older code', decode(format2()), null); is('a processor without one', decode(format2({ tsc: null })), null); is('no CPUID', decode(format2({ tsc: 350 })), '350.00');
  { const b = is('Intel', decode(format2({ tsc: 350, name: 'INTEL PENTIUM(R) II', id: [0x651, 0x0183F9FB] })), '350.00', 'MMX:Yes IA SSE:No'); ok('TSC: its place', b && b[1] === 'CPU cache(s)' && b[2] !== 'CPU cache(s)', b); }
  is('Intel with SSE', decode(format2({ tsc: 2999.66, name: 'INTEL CORE2', id: [0x10676, 0xBFEBFBFF] })), '2999.66', 'MMX:Yes IA SSE:Yes'); is('Intel without MMX', decode(format2({ tsc: 132.95, name: 'INTEL PENTIUM(R)', id: [0x52C, 0x1BF] })), '132.95', 'MMX:No IA SSE:No');
  is('Athlon', amd('AMD ATHLON(TM)XP', 0x6A0), '1830.00', 'MMX:Yes 3DNow!:Yes'); is('K6-2', amd('AMD K6(TM)-2', 0x58C), '1830.00', 'MMX:Yes 3DNow!:Yes'); is('K6', amd('AMD K6(TM)', 0x562), '1830.00', 'MMX:Yes 3DNow!:No'); is('not known', amd('CYRIX M II', 0x601), '1830.00', 'MMX:Yes');
  const of = v => parse(clean(report().replace('External clock', () => `Frequency via TSC : ${v}\nExternal clock`)));
  is('a report', of('1102.48 MHz'), '1102.48', 'MMX:Yes'); is('a report with more behind it', of('2999.66 MHz (Overclocking: +328.52%)'), '2999.66', 'MMX:Yes'); is('a report without one', parse(clean(report())), null); is('a report, damaged', of('MHz'), null);
  for (const [f, mhz, more] of [['drive480', '120.00', 'MMX:No IA SSE:No'], ['hdd478', '1837.50', 'MMX:Yes 3DNow!:Yes'], ['format2', null]]) is(`the picture ${f}`, parse(clean(fromPicture(unpack(new Uint8Array(readFileSync(at(`pictures/${f}.pcx`))))))), mhz, more);
}
/* Bus clocks and video memory, from format 2 codes and from reports */
{ const { notes, report: shown } = await import('../public/text.js'), { screen } = await import('../public/screen.js'), { views } = await import('../public/view.js'), { factsOf } = await import('../src/search.js'), { split } = await import('../public/pcx.js');
  const { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js');
  const page = r => { const rows = {}, el = (tag, p, ...k) => k.flat(9).join(''); views({ el, card: (t, o, ...k) => k, bar: () => '', lineChart: () => '', list: l => { for (const [k, ...v] of l) rows[k] = v.flat(9).filter(Boolean).join(' '); } }).result(r); return rows; };
  const drawn = r => { const all = []; screen(r, '', (tag, a, text) => { if (text) all.push([a.y - 7, text]); return { append() {} }; }); return k => { const l = all.findIndex(x => x[1] === k); return l < 0 ? null : all[l + 1][1]; }; };
  const line = (r, k) => shown(r).split('\n').find(l => l.startsWith(k.padEnd(18) + ':'))?.slice(20);
  const want = (what, r, o) => {
    for (const [k, v] of Object.entries(o.page || {})) ok(`${what}, page: ${k}`, page(r)[k] === v, page(r)[k]);
    for (const [k, v] of Object.entries(o.text || {})) ok(`${what}, report: ${k}`, line(r, k) === v, line(r, k));
    for (const [k, v] of Object.entries(o.screen || {})) ok(`${what}, screen: ${k}`, drawn(r)(k) === (v && ': ' + v), drawn(r)(k));
    ok(`${what}: nothing odd`, !/undefined|null|NaN|\[object|not found, read|not measured|[~<]PIO|slower than/.test(shown(r) + JSON.stringify(page(r))) && shown(r).split('\n').every(l => l.length <= 80), shown(r)); };
  const no = undefined;
  want('format 2', decode(format2()), { page: { 'ISA clock': '8.33 MHz', '8-bit ISA read': '825 ns', 'PCI clock': '33.33 MHz', 'AGP clock': '~66.67 MHz', 'VGA 13h write': '7608 KB/s', 'VGA X write': '7600 KB/s', 'VGA 101h write': '14.0 MB/s', 'Register speed': undefined, '16-bit data speed': undefined, 'Register access': '2,000 ns' },
    text: { 'ISA bus clock': '8.33 MHz (120 ns)', 'PCI bus clock': '33.33 MHz', 'AGP bus clock': '~66.67 MHz', 'VGA mode 13h': '7608 KB/s, 32 bits', 'VGA mode 101h': '14.0 MB/s, 32 bits', 'ATA registers': '2000 ns' },
    screen: { 'ISA/PCI/AGP': '8.33 / 33.33 / ~66.67 MHz', 'VGA mode 13h': '7608 KB/s', 'VGA mode X': '7600 KB/s', 'VGA mode 101h': '14.0 MB/s', 'ISA bus clock': null, 'PCI bus clock': null } });
  want('an LPC board', decode(format2({ isa: 0, isaRead: 0, agp: 0, agpGuess: 0, video: [120000, 0, 0] })), { page: { 'ISA clock': no, '8-bit ISA read': no, 'PCI clock': '33.33 MHz', 'AGP clock': no, 'VGA 13h write': '117.2 MB/s', 'VGA X write': no },
    text: { 'ISA bus clock': no, 'ISA 8-bit read': no, 'PCI bus clock': '33.33 MHz', 'AGP bus clock': no, 'VGA mode X': no }, screen: { 'PCI bus clock': '33.33 MHz', 'VGA mode 13h': '117.2 MB/s', 'VGA mode X': null, 'ISA bus clock': null } });
  want('no bus found', decode(format2({ isa: 0, pci: 0, agp: 0, agpGuess: 0, video: [0, 0, 0] })), { page: { 'ISA clock': no, '8-bit ISA read': no, 'PCI clock': no, 'VGA 13h write': no }, text: { 'ISA bus clock': no, 'ISA 8-bit read': no, 'PCI bus clock': no }, screen: { 'ISA bus clock': null, 'VGA mode 13h': null } });
  { const r = decode(codes['n_81.txt']); ok('format 1: no new values', r.pciBus === null && r.video === null && !/VGA mode|PCI bus/.test(shown(r))); }

  const with_ = l => parse(clean(report().replace('End of report', () => `Additional Tests\n\n${l}\n\nEnd of report`)));
  const fresh = with_('ISA bus clock     : 8.33 MHz (120 ns)\nPCI bus clock     : 33.33 MHz\nAGP bus clock     : ~66.67 MHz\nISA 8-bit read    : 825 ns\nVGA mode 13h      : 6.33 / 7.03 / 7.43 MB/s, 8/16/32 bits\nVGA mode X        : 6.30 / 7.00 / 7.42 MB/s, 8/16/32 bits\nVGA mode 101h     : 12.00 / 13.00 / 14.00 MB/s, 8/16/32 bits');
  ok('a report: values', JSON.stringify([fresh.isa.mhz, fresh.pciBus, fresh.agpBus, fresh.video]) === '[8.33,{"mhz":33.33,"estimated":false},{"mhz":66.67,"estimated":true},{"mode13h":7608,"modeX":7598,"mode101h":14336}]', JSON.stringify([fresh.pciBus, fresh.agpBus, fresh.video]));
  want('a report', fresh, { page: { 'PCI clock': '33.33 MHz', 'AGP clock': '~66.67 MHz', 'VGA 13h write': '7608 KB/s', Video: 'Video M6' }, text: { 'PCI bus clock': '33.33 MHz', 'VGA mode 13h': '6.33 / 7.03 / 7.43 MB/s, 8/16/32 bits', Video: 'Video M6' }, screen: { 'ISA/PCI/AGP': '8.33 / 33.33 / ~66.67 MHz', Video: 'Video M6', 'VGA mode 13h': '7608 KB/s', 'VGA mode 101h': '14.0 MB/s' } });
  const both = with_('VGA mode 13h      : 6477 / 7194 / 7609 KB/s, 8/16/32 bits\nVGA mode X        : 960 / 970 / 9999 KB/s, 8/16/32 bits\nVGA mode 101h     : 6.3 / 12.6 / 14.0 MB/s, 8/16/32 bits');
  ok('a report: both units', JSON.stringify(both.video) === '{"mode13h":7609,"modeX":9999,"mode101h":14336}', JSON.stringify(both.video));
  want('a report with both units', both, { page: { 'VGA 13h write': '7609 KB/s', 'VGA 101h write': '14.0 MB/s' }, text: { 'VGA mode 13h': '6477 / 7194 / 7609 KB/s, 8/16/32 bits', 'VGA mode 101h': '6.3 / 12.6 / 14.0 MB/s, 8/16/32 bits' }, screen: { 'VGA mode 13h': '7609 KB/s', 'VGA mode X': '9999 KB/s', 'VGA mode 101h': '14.0 MB/s' } });
  want('the limit of KB/s', decode(format2({ video: [9999, 10000, 153600] })), { screen: { 'VGA mode 13h': '9999 KB/s', 'VGA mode X': '9.8 MB/s', 'VGA mode 101h': '150.0 MB/s' } });
  for (const how of ['not measured', 'not found']) want(`ISA ${how}`, with_(`ISA bus clock     : ${how}, read 825 ns\nMB Cache          : 256KB`), { page: { 'ISA clock': no, '8-bit ISA read': no }, text: { 'ISA bus clock': no, 'MB Cache': '256KB' }, screen: { 'ISA bus clock': null, 'MB Cache': '256KB' } });
  /* PIO modes worked out from a time are never shown, what the drive says it can do is. The saved text stays as it was */
  for (const [a, b, mode] of [['ATA 16-bit data', 'ATA 32-bit data', '<PIO 0'], ['ATA 16-bit raw', 'ATA 32-bit raw', '~PIO 2'], ['ATA 16-bit raw', 'ATA 32-bit raw', null], ['Raw 16-bit PIO', 'Raw 32-bit PIO', null]]) {
    const pio = mode ? `, ${mode}` : '', r = with_(`ATA registers     : 1200 ns${pio}\n${a.padEnd(18)}: 216 ns${pio}, 9042 KB/s\n${b.padEnd(18)}: 240 ns, 15.9 MB/s`), what = `${a}, ${mode || 'no estimate'}`;
    want(what, r, { text: { 'ATA registers': '1200 ns', 'Raw 16-bit PIO': '216 ns, 9042 KB/s', 'Raw 32-bit PIO': '240 ns, 15.9 MB/s', 'ATA 16-bit raw': no, 'ATA 16-bit data': no } });
    let window = ''; screen(r, '', (tag, a, x) => { if (x) window += x; return { append() {} }; });
    ok(`${what}: the window`, window.includes('ATA registers:1200nsRaw 16-bit PIO:9042KB/sRaw 32-bit PIO:15.9MB/s') && !/[~<]PIO/.test(window + JSON.stringify(r)), window); }
  { const old = clean(report().replace('End of report', () => 'Additional Tests\n\nATA registers     : 1200 ns, <PIO 0\n\nEnd of report')); ok('an estimate: the saved text stays', old.includes('ATA registers : 1200 ns, <PIO 0') && clean(old) === old); }
  ok('what the drive says it can do stays', /Maximum Transfer Mode *: PIO 4, DMA 2, UDMA 5/.test(shown(parse(clean(report())))) && /PIO 4/.test(shown(decode(format2()))) && /^up to PIO \d$/.test(page(decode(format2())).PIO), [shown(parse(clean(report()))), page(decode(format2())).PIO]);
  ok('the video card is found, speeds are not', factsOf(fresh).video === 'VIDEO M6' && factsOf(decode(format2())).video === '');

  const pic = (k, v) => split(k, v).map(l => l.join(' : ')).join(' | ');
  ok('picture: bus clocks', pic('ISA/PCI/AGP', '8.33 / 33.33 / ~66.67 MHz') === 'ISA bus clock : 8.33 MHz | PCI bus clock : 33.33 MHz | AGP bus clock : ~66.67 MHz' && pic('PCI/AGP bus', '33.33 / 66.66 MHz') === 'PCI bus clock : 33.33 MHz | AGP bus clock : 66.66 MHz' && pic('ISA/PCI bus', '8.33 / ?3.33 MHz') === '' && pic('MB Cache', '256KB') === 'MB Cache : 256KB');
  ok('picture: video writes', pic('VGA write', '13h 7.4, X 7.4, 101h 123 MB/s') === 'VGA mode 13h : 7.4 MB/s, 32 bits | VGA mode X : 7.4 MB/s, 32 bits | VGA mode 101h : 123 MB/s, 32 bits');
}
/* The same run of the first build with format 2 (in 86Box), as code, report and picture. They must agree */
{ const { ataLines, fromPicture, unpack } = await import('../public/pcx.js'), { textOf } = await import('../public/report.js'), { notes, report: shown } = await import('../public/text.js'), { screen } = await import('../public/screen.js');
  const { decode, emulator } = createRequire(import.meta.url)('../../web/speedsys-code.js'), raw = textOf(readFileSync(at('pictures/format2.txt')));
  const code = decode(codeIn(raw)), text = parse(clean(raw), emulator), kept = fromPicture(unpack(new Uint8Array(readFileSync(at('pictures/format2.pcx'))))), pic = parse(clean(kept), emulator);
  ok('format 2 run: the format', code.format === 2 && pic.picture && text.unverified);
  const get = (r, p) => p.split('.').reduce((o, k) => o?.[k], r), same = (a, b) => typeof a === 'string' ? a.toUpperCase() === String(b).toUpperCase() : a === b;
  const all = ['version', 'cpu.mhz', 'cpu.cpuid', 'cpu.multiplier', 'cpu.l1Mode', 'cpu.benchmark', 'memoryMB', 'cacheKB.0', 'memoryBandwidth', 'biosDate', 'chipset', 'os', 'storage', 'emulator.name', 'isa.mhz', 'pciBus', 'agpBus', 'mbCache.kb', 'mbCache.mode', 'video.mode101h',
    'disk.model', 'disk.sizeMB', 'disk.test', 'disk.randomAccessMs', 'disk.bufferedRead', 'disk.verify.average', 'disk.read.average', 'disk.index'];
  for (const p of all) ok(`format 2 run: ${p}`, get(code, p) !== undefined && same(get(code, p), get(text, p)) && same(get(code, p), get(pic, p)), [get(code, p), get(text, p), get(pic, p)]);
  for (const p of ['disk.read.min', 'disk.verify.max', 'disk.firmware', 'disk.random4KPerSecond', 'disk.sequential.2.kbs', 'memory.read.memory', 'memory.move.memory', 'isa.readNs']) ok(`format 2 run, code and report: ${p}`, same(get(code, p), get(text, p)), [get(code, p), get(text, p)]);
  ok('format 2 run: video writes, as exact as printed', Math.abs(code.video.mode13h - text.video.mode13h) <= 6 && Math.abs(code.video.modeX - pic.video.modeX) <= 52, [code.video, text.video, pic.video]);
  ok('format 2 run: the drive lines of code and report', JSON.stringify(notes(code).drive) === JSON.stringify(notes(text).drive), [notes(code).drive, notes(text).drive]);

  const window_ = r => { const l = []; screen(r, '', (tag, a, t) => { if (t && a.x >= 318 && /c-cyan/.test(a.class)) l.push(t); return { append() {} }; }); return l.join(''); };
  const four = 'ATA registers:104nsATA commands:11.9usRaw 16-bit PIO:5486KB/sRaw 32-bit PIO:6565KB/s';
  for (const [what, r] of Object.entries({ code, text, pic })) ok(`format 2 run, the drive's window: ${what}`, window_(r) === four, window_(r));
  { const r = decode(codeIn(raw)); r.disk.ata.data32Ns = null; ok('the window: no 32-bit access', /32-bit PIO:NA$/.test(window_(r)), window_(r)); r.disk.ata = null; ok('the window: no ATA drive', window_(r) === '', window_(r)); }
  /* The values moved to the columns of the speeds above them, as later builds draw them: numbers end at 507, units start at 510 */
  { const image = unpack(new Uint8Array(readFileSync(at('pictures/format2.pcx')))), { px, w } = image;
    const move = (y, from, letters, to) => { for (let j = y; j < y + 8; j++) for (let x = letters * 6 - 1; x >= 0; x--) if (px[j * w + from + x] === 11) { px[j * w + from + x] = 0; px[j * w + to + x] = 11; } };
    for (const [y, digits, unit] of [[67, 3, 2], [75, 4, 2], [83, 4, 4], [91, 4, 4]]) { move(y, 468 + digits * 6 + 3, unit, 510); move(y, 468, digits, 507 - digits * 6); }
    const r = parse(clean(fromPicture(image)), emulator); ok('picture: ATA values in columns', window_(r) === four, window_(r)); }

  const read = (...l) => ataLines(l).map(x => x.join(' : ')).join(' | ');
  ok('picture: four ATA lines', read('?ATA register access : 104 ns', '?ATA command time : 11.9 us', '?ATA 16-bit data : 17.7 MB/s', '?ATA 32-bit data : NA') === 'ATA registers : 104 ns | ATA 16-bit data : 17.7 MB/s | ATA 32-bit data : not supported | ATA command : 11.9 us');
  ok('picture: the newer names', read('?ATA registers : 104 ns', '?ATA commands : 11.9 us', '?ATA 16-bit raw : 5486 KB/s', '?ATA 32-bit raw : 6565 KB/s') === read('?ATA register access : 104 ns', '?ATA command time : 11.9 us', '?ATA 16-bit data : 5486 KB/s', '?ATA 32-bit data : 6565 KB/s') && read('ATA registers : 104 ns', 'ATA 16-bit raw : NA') === 'ATA registers : 104 ns | ATA 16-bit data : not readable');
  ok('picture: the newest names', read('?ATA registers : 104 ns', '?ATA commands : 11.9 us', '?Raw 16-bit PIO : 5486 KB/s', '?Raw 32-bit PIO : 6565 KB/s') === read('?ATA registers : 104 ns', '?ATA commands : 11.9 us', '?ATA 16-bit raw : 5486 KB/s', '?ATA 32-bit raw : 6565 KB/s') && read('Raw 16-bit PIO : NA', 'Raw 32-bit PIO : NA') === 'ATA 16-bit data : not readable | ATA 32-bit data : not supported');
  /* The report with the newer names gives the same result, and each keeps its own text */
  for (const name of ['ATA # raw  ', 'Raw # PIO  ']) { const swap = [...['16-bit', '32-bit'].map(k => [`ATA ${k} data `, name.replace('#', k)]), ['ATA command ', 'ATA commands']], newer = swap.reduce((t, [a, b]) => t.replace(a, b), raw), is = r => JSON.stringify(notes(r).drive);
    ok('newer names: in the report', swap.every(([a, b]) => raw.includes(a) && newer.includes(b) && !newer.includes(a)));
    ok('newer names: the same result', JSON.stringify(parse(clean(newer), emulator)) === JSON.stringify(text) && is(text) === is(code), [is(text), is(code)]);
    ok('newer names: shown', notes(text).drive.slice(0, 4).map(l => l[0]).join() === 'ATA registers,Raw 16-bit PIO,Raw 32-bit PIO,ATA commands', is(text));
    ok('older names: the kept text stays as it was', /^ATA command : 11\.9 us$/m.test(clean(raw)) && /^ATA commands : 11\.9 us$/m.test(clean(newer)) && clean(clean(raw)) === clean(raw) && clean(clean(newer)) === clean(newer));
    ok('newer names: the drive\'s window', window_(parse(clean(newer), emulator)) === four); }
  ok('picture: not readable', read('ATA register access : 104 ns', 'ATA 16-bit data : NA') === 'ATA registers : 104 ns | ATA 16-bit data : not readable');
  ok('picture: the older two', read('?ATA register/command : 104 ns / 11.9 us', '?ATA 16-bit/32-bit : 5486 / 6565 KB/s') === 'ATA registers : 104 ns | ATA 16-bit data : 5486 KB/s | ATA 32-bit data : 6565 KB/s | ATA command : 11.9 us');
  ok('picture: the older two, fast', read('ATA register : 104 ns', 'ATA 16-bit/32-bit : 9481 KB/s / 17.7 MB/s') === 'ATA registers : 104 ns | ATA 16-bit data : 9481 KB/s | ATA 32-bit data : 17.7 MB/s' && read('ATA 16-bit/32-bit : 9481 KB/s / NA') === 'ATA 16-bit data : 9481 KB/s | ATA 32-bit data : not supported');
  ok('picture: a covered ATA value is left out', read('ATA register access : 1?4 ns', 'ATA 16-bit data : 54?6 KB/s', 'ATA 32-bit data : 6565 KB/s') === 'ATA 32-bit data : 6565 KB/s');
}
/* The boxes on the left, and the names newer versions have on the screen */
{ const { fromPicture, split, texts, unpack } = await import('../public/pcx.js'), { textOf } = await import('../public/report.js'), { notes } = await import('../public/text.js'), { screen } = await import('../public/screen.js');
  const { decode, emulator } = createRequire(import.meta.url)('../../web/speedsys-code.js');
  const drawn = r => { const texts = [], frames = []; screen(r, '', (tag, a, t) => { if (t && a.x < 310 && a.y < 290) texts.push({ x: a.x, y: a.y - 7, end: a.x + a.textLength, t, color: a.class }); if (tag === 'rect' && a.class === 'f' && a.x === 8.5 && a.y < 290) frames.push([a.y - .5, a.y - .5 + a.height]); return { append() {} }; }); return { texts, frames }; };
  const text = r => { const by = new Map(); for (const t of drawn(r).texts) by.set(t.y, (by.get(t.y) || '') + (by.has(t.y) && t.t.startsWith(':') ? ' ' : '') + t.t); return [...by.values()]; };
  const whole = (what, r) => { const { texts, frames } = drawn(r);
    ok(`boxes: ${what}`, frames.length > 1 && frames[0][0] === 10 && frames.at(-1)[1] <= 286 && frames.every(([a, b], i) => b > a + 8 && (!i || a >= frames[i - 1][1])) && texts.every(t => t.end <= 303 && t.t !== '' && frames.some(([a, b]) => t.y === a + 6 + Math.round((t.y - a - 6) / 8) * 8 && t.y > a && t.y + 8 <= b)) && texts.every(t => texts.every(o => o === t || o.y !== t.y || o.end <= t.x || t.end <= o.x)) && !texts.some(t => /undefined|null|NaN/.test(t.t)), JSON.stringify([frames, texts])); };
  for (const f of Object.keys(codes)) { let r; try { r = decode(codes[f]); } catch { continue; } whole(f, r); }
  whole('a report', parse(clean(report()), emulator));

  const r = decode(format2()), rom = (segment, ns, video = false) => ({ segment, kb: 16, ns, video });
  Object.assign(r, { board: 'A board with a name that is much longer than its box', bios: 'Award Software International, Inc.', biosDate: '04/28/99', v86: true, optionRoms: [rom('C000', 1175, true), rom('C800', 190), rom('D000', null)], systemBios: { segment: 'F000', kb: 64, ns: 150 } });
  whole('long names', r); const l = text(r), orange = drawn(r).texts.filter(t => /c-brown/.test(t.color)).map(t => t.t).join();
  ok('boxes: the ROMs', l.join('|').includes('VGA BIOS : C000, 16KB, 1175ns|Opt ROM1 : C800, 16KB, 190ns|Opt ROM2 : D000, 16KB|SYS BIOS : F000, 64KB, 150ns') && orange === '1175ns', l.join('|') + orange);
  ok('boxes: the BIOS and its date', l.some(t => /^BIOS : Award.*… \(04\/28\/99\)$/.test(t)) && drawn(r).texts.some(t => t.t === ' (04/28/99)' && /c-green/.test(t.color)), l.join('|'));
  ok('boxes: V86 mode', l.includes('Memory manage : V86 mode, may slow the tests'), l.join('|'));
  { const apart = b => b.every(([a], i) => !i || a - b[i - 1][1] === 8), joined = b => b.every(([a], i) => !i || a === b[i - 1][1]); ok('boxes: 8 lines apart if they fit', apart(drawn(decode(format2())).frames));
    Object.assign(r, { cacheKB: [16, 256, null], cpu: { ...r.cpu, cpuid: '0494' }, chipset: 'A chipset', videoCard: 'A card', emulator: { name: '86Box', certain: true }, mbCache: { kb: 256, mode: 'write-back', ns: 20, ramNs: 60 } }); r.cpu.bugs = ['F00F']; r.cpu.multiplier = 2;
    r.optionRoms = Array.from({ length: 11 }, (_, i) => rom(`D${i.toString(16).toUpperCase()}00`, 100)); whole('many ROMs', r); ok('boxes: joined if not', joined(drawn(r).frames), JSON.stringify(drawn(r).frames)); }

  const pic = (k, v) => split(k, v).map(l => l.join(' : ')).join(' | ');
  ok('picture: a video mode', pic('VGA mode 13h', '24.9 MB/s') === 'VGA mode 13h : 24.9 MB/s, 32 bits' && pic('VGA mode X', '117 MB/s') === 'VGA mode X : 117 MB/s, 32 bits');
  ok('picture: a video mode in KB/s', pic('VGA mode 13h', '7609 KB/s') === 'VGA mode 13h : 7609 KB/s, 32 bits' && pic('VGA mode 101h', '117.2 MB/s') === 'VGA mode 101h : 117.2 MB/s, 32 bits');
  ok('picture: the first controller', pic('Storage Ctl1', 'VLB IDE') === 'Storage Ctrl : VLB IDE' && pic('Storage Ctl1', 'Unknown') === '' && pic('SCSI HBA1', 'BusLogic') === 'SCSI HBA1 : BusLogic');
  ok('picture: ROMs', pic('VGA BIOS', 'C000,32KB, 1175ns') === 'VGA BIOS : C000,32KB,1175ns' && pic('Opt ROM2', 'D000,16KB, 2046ns Adaptec BIOS:AHA1540') === 'Option ROM : D000,16KB,2046ns, Adaptec BIOS:AHA1540' && pic('SYS BIOS', 'F000,64KB') === 'SYS BIOS : F000,64KB' && pic('Opt ROM1', 'C800,8KB BusLogic Inc.') === 'Option ROM : C800,8KB, BusLogic Inc.');
  ok('picture: ROMs with spaces', [['VGA BIOS', 'C000,32KB, 1175ns', 'C000, 32KB, 1175ns'], ['Opt ROM1', 'C800,10KB,10ns Symbios Logic', 'C800, 10KB, 10ns Symbios Logic'], ['SYS BIOS', 'F000,64KB', 'F000, 64KB'], ['Opt ROM2', 'C800,8KB BusLogic Inc.', 'C800, 8KB BusLogic Inc.']].every(([k, a, b]) => pic(k, a) === pic(k, b) && !/\dKB, \d|, \d+KB/.test(pic(k, b))), pic('Opt ROM1', 'C800, 10KB, 10ns Symbios Logic'));
  { const { report: shown } = await import('../public/text.js'), of = s => parse(clean(report().replace('End of report', () => `Additional Tests\n\nVGA BIOS : C000,${s}32KB,${s}1175ns\nSYS BIOS : F000,${s}64KB,${s}129ns\nUserROM : C800,${s}10KB,${s}10ns, Symbios Logic\nOptionROM : D000,${s}8KB\n\nEnd of report`)));
    for (const s of ['', ' ']) { const r = of(s), l = text(r).join('|'); ok(`a report: ROMs ${s ? 'with' : 'without'} spaces`, l.includes('VGA BIOS : C000, 32KB, 1175ns|Opt ROM1 : C800, 10KB, 10ns Symbios Logic|Opt ROM2 : D000, 8KB|SYS BIOS : F000, 64KB, 129ns') && /: C800, 10KB, 10ns, Symbios Logic$/m.test(shown(r)) && drawn(r).texts.filter(t => /c-brown/.test(t.color)).map(t => t.t).join() === '1175ns,129ns', l + JSON.stringify(drawn(r).texts.filter(t => /brown/.test(t.color)))); } }
  { const all = []; screen(decode(codes['f_ok.txt']), '', (tag, a) => { if (a.class === 'f') all.push([tag, a.x, a.d].join()); return { append() {} }; });
    ok('graphs: only a left and a bottom line', all.includes('path,,M312.5 16V272.5H622') && all.includes('path,,M372.5 280V472.5H622') && !all.some(x => /^rect,(312|372)/.test(x)) && all.includes('rect,0.5,'), all.join(' ')); }
  { const t = parse(clean(report().replace('End of report', () => 'Additional Tests\n\nUserROM           : C800,16KB,190ns, BusLogic Inc.\nOptionROM         : D000,16KB,39ns\n\nEnd of report')));
    ok('a report: option ROMs', notes(t).system.filter(l => l[0] === 'Option ROM').map(l => l[1]).join('|') === 'C800, 16KB, 190ns, BusLogic Inc.|D000, 16KB, 39ns' && text(t).join('|').includes('Opt ROM1 : C800, 16KB, ') && text(t).some(l => l.endsWith(' BusLogic Inc.')), text(t).join('|')); }

  /* All controllers and drives, the video card and the track-to-track graph of newer codes, put into an older one's result */
  { const { factsOf } = await import('../src/search.js'), { controller, report: shown, storage, videoCard, videoMemory } = await import('../public/text.js'), { views } = await import('../public/view.js'), { CARDS } = await import('../public/cards.js'), { large } = await import('../src/picture.js');
    const page = r => { const charts = [], el = (tag, p, ...k) => k.flat(9).filter(x => x || x === 0).join(' '); const v = views({ el, card: (t, o, ...k) => [t, k].flat(9).filter(Boolean).join(' '), bar: () => '', lineChart: c => { charts.push(c); return ''; }, list: l => l.filter(x => x && x[1]).map(x => x.flat(9).join(' ')).join(' ; ') }).result(r); return { charts, all: [...v.left, ...v.right].join('\n') }; };
    const pci = (vendor, device) => ({ vendor, device, revision: '00', subVendor: null, subDevice: null }), drive = (bios, port, kind, text, tested = false) => ({ bios, port, kind, text, tested });
    const make = () => { const r = decode(format2()); return Object.assign(r, { pci: [pci('8086', '7010'), pci('104B', '1040'), pci('1013', '00B8'), pci('FFF1', '0001')], storagePci: 0, videoPci: 2, videoName: null, videoMemory: { kb: 4096, kbs: 9089 }, controllers: [
      { pci: 0, name: null, drives: [drive(0, null, 'Hard drive', '98 MB FIRST'), drive(null, 'P:S', 'ATAdevice', 'SECOND'), drive(null, 'S:S', 'CD-ROM', 'A CD (24X)')] }, { pci: 1, name: null, drives: [drive(1, null, 'Hard drive', '', true)] }, { pci: null, name: null, drives: [drive(2, null, 'Hard drive', '73 MB 73C 64H 32S')] }, { pci: null, name: 'VLB IDE', drives: [drive(null, 'T:M', 'ATAPI', '')] }] }); };
    const r = make(); r.disk.model = 'THE TESTED ONE'; r.disk.sizeMB = 500; r.disk.trackToTrackGraph = Array.from({ length: 50 }, (_, i) => 1.5 + i / 50);
    whole('several controllers', r); const l = text(r).join('|');
    ok('drives: the storage box', /IDE HBA1 : Intel 82371SB PIIX3 Dual EIDE\|Hard drive 0 : 98 MB {6}FIRST\|P:S ATAdevice :SECOND\|S:S CD-ROM : A CD \(24X\)\|SCSI HBA1 : BusLogic .*\|Hard drive 1 : 500 MB {5}THE TESTED ONE\|Other HBA1 : Unknown\|Hard drive 2 : 73 MB {6}73C 64H 32S\|IDE HBA2 : VLB IDE\|T:M ATAPI : Unknown/.test(l), l);
    ok('drives: the tested drive\'s controller', /^BusLogic/.test(controller(r)) && factsOf(r).storage.startsWith('BUSLOGIC') && controller(decode(format2())) !== undefined);
    ok('video: from the PCI list', videoCard(r) === 'Cirrus Logic CL-GD5446 GUI Accelerator' && l.includes('VESA memory : 4096 KB (9089 KB/s)') && factsOf(r).video === 'CIRRUS LOGIC CL-GD5446 GUI ACCELERATOR' && Object.keys(CARDS).length > 400, l);
    ok('controllers: one that was added', controller({ ...r, controllers: [], pci: [pci('105A', '3D75')], storagePci: 0 }) === 'Promise PDC20775 SATAII150 TX2plus');
    ok('video: not in the list of names', videoCard({ ...r, videoPci: 3 }) === 'PCI FFF1:0001' && videoCard({ ...r, videoPci: null, videoName: 'TSENG LABS ET4000' }) === 'TSENG LABS ET4000' && videoCard(decode(format2())) === '');
    ok('video: only its BIOS\'s name', text({ ...r, videoPci: null, videoName: 'TSENG LABS ET4000' }).includes('VESA OEM : TSENG LABS ET4000'));
    ok('video memory', [[4096, 9089], [16384, 45678], [512, null], [null, 700], [null, null]].map(([kb, kbs]) => videoMemory({ videoMemory: { kb, kbs } })).join('|') === '4096 KB (9089 KB/s)|16 MB (44.6 MB/s)|512 KB|700 KB/s|' && videoMemory({}) === '');
    const p = page(r); ok('drives: on the page', /Controllers and drives/.test(p.all) && /Hard drive 1 500 MB, THE TESTED ONE/.test(p.all) && /Other HBA1: Unknown/.test(p.all) && /Video memory 4096 KB/.test(p.all), p.all.slice(0, 1500));
    const seek = p.charts.filter(c => c.unit === 'ms'); ok('seek graph: on the page', seek.length === 1 && seek[0].x.length === 50 && seek[0].x.at(-1) === '100 % of the drive' && seek[0].max > 2.4 && !page(decode(format2())).charts.some(c => c.unit === 'ms'));
    const seen = []; screen(r, '', (tag, a, t) => { if (/c-dgreen/.test(a.class) && (tag === 'polyline' || a.x > 590 || a.x + (a.textLength || 0) > 600)) seen.push(t || a.points); return { append() {} }; });
    ok('seek graph: on the screen', seen[0].split(' ').length === 50 && seen.includes('(ms)') && seen.filter(t => /^[\d.]+$/.test(t)).length >= 6 && seen[0].split(' ').every(q => { const [x, y] = q.split(',').map(Number); return x >= 313 && x <= 622 && y >= 24 && y <= 259; }), JSON.stringify(seen));
    ok('the text display', /^SCSI HBA1 +: BusLogic/m.test(shown(r)) && /^VESA video memory : 4096 KB \(9089 KB\/s\)$/m.test(shown(r)) && /^T:M ATAPI +: Unknown$/m.test(shown(r)) && !/undefined|null|NaN/.test(shown(r)));
    ok('names of ROMs from a code', notes(Object.assign(make(), { optionRoms: [{ ...rom('C800', 7), name: 'BUSLOGIC INC.' }, { ...rom('D000', 7), name: '' }] })).system.filter(x => x[0] === 'Option ROM').map(x => x[1]).join('|') === 'C800, 16KB, 7ns, BUSLOGIC INC.|D000, 16KB, 7ns');
    ok('older codes: no list of drives', storage(decode(codes['n_81.txt'])) === null && text(decode(codes['n_81.txt'])).some(t => t.startsWith('Hard drive : ')));
    const evil = '<img src=x onerror=alert(1)>', plain = await import('../src/plain.js'), bad_ = make(); bad_.videoPci = null; bad_.videoName = evil; bad_.controllers[0].drives[0].text = evil; bad_.controllers[3].name = evil; bad_.optionRoms = [{ ...rom('C800', 7), name: evil }];
    const made = plain.unsaved('CODE', bad_), html = made instanceof Response ? await made.text() : String(made); ok('names stay text', html.includes('&#60;img') && !html.includes('<img src=x'), html.length);
    ok('the picture', (await large(r, 'x')).byteLength > 4000); }

  /* The labels "IDE HBA1", counted for each kind, in codes, reports and pictures */
  { const { factsOf } = await import('../src/search.js'), { controller, hbas, report: shown, storage } = await import('../public/text.js'), { FONT } = await import('../public/font.js');
    const pci = (vendor, device) => ({ vendor, device, revision: '00', subVendor: null, subDevice: null }), on = (pci, name, port = null) => ({ pci, name, drives: [{ bios: port ? null : 0, port, kind: port ? 'ATAPI' : 'Hard drive', text: '', tested: false }] });
    const r = Object.assign(decode(format2()), { vlbIde: 'OPTi 82C611', pci: [pci('8086', '7010'), pci('104B', '1040'), pci('105A', '3D75'), pci('FFF1', '0001'), pci('1000', '0001')] });
    for (const [what, list, want] of [['one of each', [on(0), on(1), on(2), on(3)], 'IDE HBA1,SCSI HBA1,SATA HBA1,Other HBA1'], ['two of a kind', [on(1), on(0), on(4), on(null, 'Legacy IDE')], 'SCSI HBA1,IDE HBA1,SCSI HBA2,IDE HBA2'],
      ['a drive on an IDE port', [on(3, null, 'P:M'), on(2, null, 'S:M'), on(null, null, 'T:M')], 'IDE HBA1,SATA HBA1,IDE HBA2'], ['a VL-bus chip and none', [on(null, 'OPTi 82C611'), on(null, null)], 'IDE HBA1,Other HBA1']]) {
      const x = { ...r, controllers: list.map(c => ({ ...c, pci: c.pci ?? null, name: c.name ?? null })) }, got = storage(x).map(c => c.label).join(); ok(`labels: ${what}`, got === want, got);
      ok(`labels: ${what}, on the screen and in the text`, want.split(',').every(l => text(x).some(s => s.startsWith(l + ' : ')) && shown(x).includes('\n' + l.padEnd(18) + ': ')) && /^VLB IDE  /m.test(shown(x)) === !list.some(c => c.name === 'OPTi 82C611'), text(x).join('|')); }
    for (const [f, want] of [['s_vlbide.txt', 'IDE'], ['s_opti.txt', 'IDE'], ['s_piix.txt', 'IDE'], ['s_scsi.txt', 'SCSI'], ['s_nodrive.txt', '']]) { const got = hbas(decode(codes[f])).map(c => c.label).join(); ok(`labels: ${f}`, got === (want && want + ' HBA1'), got); }

    const of = (l, drive = 'Hard drive 0') => parse(clean(report().replace('Hard drive 0', () => drive).replace('End of report', () => `Additional Tests\n\n${l.map(([k, v]) => `${k.padEnd(18)}: ${v}`).join('\n')}\nEnd of report`)));
    const two = [['IDE HBA1', 'Intel 82371SB PIIX3 Dual EIDE'], ['SCSI HBA1', 'LSI Logic LSI53C810/A/AE']], pair = of(two), other = of([...two, ['VLB IDE', 'QDI QD6500']], 'Hard drive 1');
    ok('labels: a report with two', controller(pair) === two[0][1] && text(pair).join('|').includes(`IDE HBA1 : ${two[0][1]}|Hard drive : `) && text(pair).includes(`SCSI HBA1 : ${two[1][1]}`) && two.every(([k, v]) => shown(pair).includes(`${k.padEnd(18)}: ${v}`)), text(pair).join('|'));
    ok('labels: both can be found', ['PIIX3', 'LSI53C810'].every(w => factsOf(pair).words.includes(w)));
    ok('labels: which one was tested is not known', controller(other) === '' && other.storage === '' && text(other).includes(`IDE HBA1 : ${two[0][1]}`) && /^VLB IDE +: QDI/m.test(shown(other)), text(other).join('|'));
    ok('labels: only one, and unknown', controller(of([two[1]], 'Hard drive 2')) === two[1][1] && controller(of([['Other HBA1', 'Unknown']])) === '' && text(of([['Other HBA1', 'Unknown']])).includes('Other HBA1 : Unknown'));
    ok('labels: an older report', ['QDI QD6500', 'NCR/LSI 53C810', 'PCI RAID', 'Promise PDC20775 SATAII150'].map(v => hbas(of([['Storage Ctrl', v]]))[0].label).join() === 'IDE HBA1,SCSI HBA1,Other HBA1,SATA HBA1' && /^Storage Ctrl +: QDI/m.test(shown(of([['Storage Ctrl', 'QDI QD6500']]))));

    /* EISA boards tell what they are */
    const eisa = (board, v = 'ADP1740') => { const r = of([['EISA board ID', v]]); if (!board) r.board = ''; return r; }, with_ = eisa(true), alone = eisa(false);
    whole('an EISA board', with_); ok('EISA: below the mainboard, above the BIOS', /Mainboard : [^|]+\|EISA board ID : ADP1740\|BIOS : /.test(text(with_).join('|')) && /(^|\|)EISA board ID : ADP1740\|BIOS : /.test(text(alone).join('|')) && !text(alone).some(l => l.startsWith('Mainboard')), text(alone).join('|'));
    ok('EISA: in the text, and to be found', /^EISA board ID     : ADP1740$/m.test(shown(with_)) && factsOf(with_).words.includes('| ADP1740 |') && !/EISA/.test(shown(of([['MB Cache', 'not found']]))));

    /* An old picture with the new label drawn over the old one */
    const image = unpack(new Uint8Array(readFileSync(at('pictures/format2.pcx')))), label = texts(image).find(t => t.text.startsWith('Storage Ctrl'));
    const relabel = to => { const px = image.px.slice(), c = label.color; [...to.padEnd(12)].forEach((l, i) => { for (let y = 0; y < 8; y++) { const bits = l === ' ' ? 0 : parseInt(FONT[l].slice(y * 2, y * 2 + 2), 16); for (let x = 0; x < 6; x++) { const p = (label.y + y) * image.w + label.x + i * 6 + x; if (bits & 128 >> x) px[p] = c; else if (px[p] === c) px[p] = 0; } } }); return parse(clean(fromPicture({ ...image, px }))); };
    const was = parse(clean(fromPicture(image))); for (const l of ['IDE HBA1', 'SATA HBA1', 'SCSI HBA1', 'Other HBA1']) { const now = relabel(l); ok(`labels: a picture, ${l}`, now.hbas.length === 1 && now.hbas[0].label === l && now.storage === was.storage && was.storage !== '', JSON.stringify([now.hbas, was.storage])); }
    for (const l of ['PCI bus', 'PCI/AGP']) ok(`a picture: ${l} is no video card`, relabel(l).videoCard === was.videoCard, relabel(l).videoCard); ok('a picture: a PCI video card', relabel('PCI Video').videoCard === 'VLB IDE' || was.videoCard !== '', relabel('PCI Video').videoCard);
    { const l = relabel('EISA board ID: ADP1740'); ok('EISA: a picture', l.eisaId === 'ADP1740' && l.board === was.board && l.bios === was.bios, l.eisaId); } }

  /* Real runs of a version that is not out yet, only on the PC they were made on */
  if (existsSync(at('pictures/nextfull.txt'))) {
    const raw = textOf(readFileSync(at('pictures/nextfull.txt'))), code = decode(codeIn(raw)), said = parse(clean(raw), emulator), seen = parse(clean(fromPicture(unpack(new Uint8Array(readFileSync(at('pictures/nextfull.pcx')))))), emulator), { videoCard } = await import('../public/text.js');
    whole('nextfull, code', code); whole('nextfull, report', said); whole('nextfull, picture', seen);
    ok('nextfull: the video card', videoCard(code) === videoCard(said) && videoCard(code).startsWith(videoCard(seen)), [videoCard(code), videoCard(said), videoCard(seen)]);
    ok('nextfull: the storage box', text(code).join('|').includes('SCSI HBA1 : BusLogic BA80C30 PCI to SCSI') && text(code).includes('Hard drive 1 : 98 MB      86B_HD01'), text(code)); }
  for (const n of ['next17', 'next24']) if (existsSync(at(`pictures/${n}.pcx`))) {
    const raw = textOf(readFileSync(at(`pictures/${n}.txt`))), code = decode(codeIn(raw)), said = parse(clean(raw), emulator), seen = parse(clean(fromPicture(unpack(new Uint8Array(readFileSync(at(`pictures/${n}.pcx`)))))), emulator);
    whole(`${n}, code`, code); whole(`${n}, report`, said); whole(`${n}, picture`, seen);
    const same = t => t.filter(l => !/^(Video|Opt ROM)/.test(l)).join('|').replace('(tm)', '').replace(/(VGA mode \w+ : )(\d+) KB/g, (_, k, v) => `${k}${Math.round(v / 10)}`).toUpperCase();   /* a code has no (tm), these files have MB/s with one or two decimals */
    ok(`${n}: code, report and picture look the same`, same(text(code)) === same(text(said)) && same(text(code)) === same(text(seen)), [text(code), text(said), text(seen)].map(t => t.join('|')).join('\n'));
    const roms = r => text(r).filter(l => /^Opt ROM/.test(l)).join('|'); ok(`${n}: names of ROMs`, roms(said) === roms(seen) && /BusLogic Inc\.\|.* Adaptec BIOS:AHA1(540|…)$/.test(roms(seen)), roms(said) + roms(seen));
  }
}
/* The simple memory graph of a text report: a step for each cache level */
{ const { steps } = await import('../public/text.js'), { screen } = await import('../public/screen.js'), { views } = await import('../public/view.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js');
  const r = parse(clean(report())), s = steps(r), charts = [], none = () => null; ok('steps: names and speeds', s && s.names.at(-1) === 'Memory' && s.names.length === r.memory.levels.length + 1 && s.kinds.read.join() === [...r.memory.read.cache, r.memory.read.memory].join(), JSON.stringify(s));
  views({ el: none, card: none, list: none, bar: none, lineChart: c => { charts.push(c); } }).result(r); const c = charts.filter(c => /cache level/.test(c.label));
  ok('steps: the chart', c.length === (r.memory.readMMX ? 2 : 1) && c.every(c => c.places[0] === 0 && c.places.at(-1) === 1 && c.series.length === 3 && c.series.every(p => p.points.length === c.x.length) && c.table === false), JSON.stringify(c[0]));
  let t = ''; const make = (tag, a, ...k) => { t += JSON.stringify(a) + k.filter(x => typeof x === 'string').join(); return { append() {} }; }; screen(r, '', make); ok('steps: the screen', /Speed of each cache level/.test(t) && !/NaN|undefined/.test(t) && !/4096/.test(t), t.match(/.*(NaN|undefined).{40}/)?.[0]);
  ok('steps: not with measured block sizes', steps(decode(codes['n_41.txt'])) === null && steps(parse(clean(report().replace(/.*Cache Level.*\n/g, '')))) === null);
  { const a = parse(clean(report())); a.cacheKB = [16, null, null]; a.mbCache = { kb: 256 }; a.memory = { levels: [1, 2], average: { cache: [74, 42], memory: 18 } }; ok('steps: sizes', steps(a).names.join() === 'L1 16 KB,L2 256 KB,Memory', steps(a).names.join()); }
}
/* Pictures of the screen */
{ const { fromColors, fromPicture, isPcx, texts, unpack } = await import('../public/pcx.js'), file = n => new Uint8Array(readFileSync(at('pictures/' + n + '.pcx')));
  const read = im => { const t = clean(fromPicture(im)); return { t, r: parse(t) }; }, near = (a, b, d) => Math.abs(a - b) <= d, sum = g => g.reduce((a, b) => a + b) / g.length;
  const drive = read(unpack(file('drive480'))), hdd = read(unpack(file('hdd478'))), flash = read(unpack(file('flash478'))), memory = read(unpack(file('memory480b1')));
  for (const [n, p] of Object.entries({ drive, hdd, flash, memory })) ok(`picture ${n}: the kept text stays`, isPcx(file({ drive: 'drive480', hdd: 'hdd478', flash: 'flash478', memory: 'memory480b1' }[n])) && clean(p.t) === p.t && p.r.unverified && p.r.picture, p.t);
  { const { cpu: c, disk: d } = drive.r; ok('picture: drive', c.name === 'Intel Pentium(r)' && c.mhz === 120 && d.model === '86B_HD00' && d.averageSeekMs === 10.76 && d.maxSeekMs === 20.5 && d.randomAccessMs === 15.01 && d.verify.average === 7117 && d.read.average === 6306 && d.bufferedRead === 8304 && d.index === 164.38, JSON.stringify(d));
    ok('picture: the drive\'s curves', d.read.graph.length === 60 && near(sum(d.read.graph), 6306, 130) && d.read.graph[0] > d.read.graph[50], JSON.stringify(d.read.graph)); }
  { const d = hdd.r.disk; ok('picture: a covered value is left out', hdd.r.version === '4.78' && d.averageSeekMs === null && d.read.average === 52075 && d.randomAccessMs > 0, JSON.stringify(d)); }
  ok('picture: flash without seek times', flash.r.disk.randomAccessMs > 0 && flash.r.disk.averageSeekMs === null && flash.r.disk.read.average > 0, JSON.stringify(flash.r.disk));
  { const m = memory.r.memory; ok('picture: memory', m.write.points.length === 41 && m.write.points.every(v => near(v, 126.5, 4)) && near(m.blockKB[40], 4096, 1), JSON.stringify(m)); }
  { const im = unpack(file('drive480')), px = im.px.slice(), l = texts(im).find(t => t.text.startsWith('Linear read')); for (let x = 0; x < 640; x++) px[(l.y + 3) * 640 + x] = 12; ok('picture: a line through a value', read({ ...im, px }).r.disk.read.average === null);
    const VGA = [0, 0xAA, 0xAA00, 0xAAAA, 0xAA0000, 0xAA00AA, 0xAA5500, 0xAAAAAA, 0x555555, 0x5555FF, 0x55FF55, 0x55FFFF, 0xFF5555, 0xFF55FF, 0xFFFF55, 0xFFFFFF], rgba = new Uint8ClampedArray(640 * 480 * 4); im.px.forEach((c, i) => rgba.set([VGA[c] >> 16, VGA[c] >> 8 & 255, VGA[c] & 255, 255], i * 4));
    ok('picture: the same as PNG', read(fromColors(rgba, 640, 480)).t === drive.t);
    const no = f => { try { f(); return ''; } catch (e) { return e.message; } }, empty = im.px.slice(); for (let y = 12; y < 480; y++) for (let x = 0; x < 640; x++) if (x > 306 || y > 244) empty[y * 640 + x] = 0;
    ok('picture: before the tests', /before the tests/.test(no(() => fromPicture({ ...im, px: empty })))); ok('picture: cut off', /cut off/.test(no(() => unpack(file('drive480').slice(0, 9000))))); ok('picture: another size', /whole picture/.test(no(() => fromColors(rgba, 320, 240)))); }
  const env = environment(':memory:', 'x', {}), go = (p, o) => worker.fetch(new Request('https://dbcc.net' + p, o), env), headers = { Origin: 'https://dbcc.net' };
  for (const [n, p] of Object.entries({ drive, hdd, flash, memory })) {
    const res = await go('/api/results', { method: 'POST', body: p.t, headers }), a = await res.json(), one = await (await go('/api/results/' + a.id)).json(), page = await (await go('/r/' + a.id)).text(), png = await go('/r/' + a.id + '.png');
    ok(`picture ${n}: saved`, res.status === 200 && one.source === 'picture' && one.code === p.t && /picture/.test(page) && !/NaN|undefined|null/.test(page) && png.status === 200, JSON.stringify(a) + page.slice(0, 300)); await png.arrayBuffer();
  }
  { const f = new FormData(); f.append('report', new Blob([file('drive480')]), 'A.PCX'); const res = await go('/show', { method: 'POST', body: f, headers }); ok('picture: the simple form says why not', res.status === 400 && /newer browser/.test(await res.text()), res.status); }
  { const list = await (await go('/search?q=pentium')).text(); ok('picture: in the search, without a tag', /\/r\/\w{8}/.test(list) && !/not verified/i.test(list)); }
}
/* Video cards that only have PCI numbers */
{ const { keep } = await import('../src/search.js'), { listed } = await import('../src/names.js'), { cardId, videoCard } = await import('../public/text.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js'), { format2 } = await import('./encode.mjs');
  const env = environment(':memory:', 'x', {}), auth = { Authorization: 'Basic ' + btoa('x:x'), Origin: 'https://dbcc.net' }, go = (p, o = {}) => worker.fetch(new Request('https://dbcc.net' + p, { redirect: 'manual', ...o }), env), text = async (p, o) => (await go(p, o)).text();
  const line = id => env.DB.prepare('SELECT * FROM pci_names WHERE id = ?').bind(id).first();
  ok('names: from the list', listed('10DE:00FE') === 'NVIDIA Quadro FX 1300' && listed('1002:4A49') === 'ATI Radeon X800 PRO/GTO AGP' && listed('8086:2E22') === 'Intel 4 Series Chipset Integrated Graphics Controller' && listed('1A03:2000') === 'ASPEED Graphics Family' && listed('FFFF:0001') === null && listed('constructor:name') === null);
  const id = o => cardId({ pci: [], ...o }); ok('names: which cards have only numbers', id({ videoPci: 0, pci: [{ vendor: '10DE', device: '00FE' }] }) === '10DE:00FE' && id({ videoPci: 0, pci: [{ vendor: '1013', device: '00B8' }] }) === '' && id({ videoCard: 'PCI abcd:1234' }) === 'ABCD:1234' && id({ videoCard: 'ATI Radeon' }) === '' && id({}) === '', id({ videoPci: 0, pci: [{ vendor: '1013', device: '00B8' }] }));
  /* One that arrives the way everybody sends it */
  const base = codes['e_86box.txt'];
  const add = async (key, vendor, device) => { const r = decode(format2()); r.videoPci = 0; r.pci = [{ ...r.pci[0], vendor, device }]; await keep(env, key, r); await env.DB.prepare('INSERT INTO results (id, code, created, source, cpu, drive) VALUES (?, ?, 1, ?, ?, ?)').bind(key, base, 'web', 'X', '').run(); return r; };
  const r = await add('cardaaaa', '10DE', '00FE'); await add('cardbbbb', 'FFFF', '0001');
  ok('names: a new number gets a line', (await line('10DE:00FE')).name === 'NVIDIA Quadro FX 1300' && (await line('10DE:00FE')).source === 'list' && (await line('FFFF:0001')).name === null, [await line('10DE:00FE'), await line('FFFF:0001')]);
  ok('names: shown', videoCard(r) === 'NVIDIA Quadro FX 1300' && (await import('../public/text.js')).report(r).includes('NVIDIA Quadro FX 1300'));
  const list = await text('/search?view=vga'); ok('names: in the search', list.includes('<td>NVIDIA QUADRO FX 1300</td>') && list.includes('<td>PCI FFFF:0001</td>'), list);
  ok('names: found by name and by number', (await Promise.all(['video=quadro', 'q=quadro+1300', 'q=10de:00fe'].map(q => text('/search?' + q)))).every(p => p.includes('cardaaaa') && !p.includes('cardbbbb')));
  ok('names: sent with the result', (await (await go('/api/results/cardaaaa')).json()).card === 'NVIDIA Quadro FX 1300' && (await (await go('/api/results/cardbbbb')).json()).card === null);
  /* The admin page */
  const page = await text('/admin', { headers: auth }); ok('names: on the admin page, first those without one', page.indexOf('FFFF:0001') > 0 && page.indexOf('FFFF:0001') < page.indexOf('<td>10DE:00FE') && page.includes('no name found'), page);
  const set = (id, name) => go('/admin', { method: 'POST', headers: auth, body: new URLSearchParams({ do: 'card', id, name }) });
  ok('names: only with the password', (await go('/admin', { method: 'POST', headers: { Origin: 'https://dbcc.net' }, body: new URLSearchParams({ do: 'card', id: 'FFFF:0001', name: 'X' }) })).status === 401);
  ok('names: typed', (await set('10DE:00FE', '  My   <b>card ')).status === 303 && (await line('10DE:00FE')).name === 'My <b>card' && (await line('10DE:00FE')).source === 'admin');
  ok('names: its results are read again', (await env.DB.prepare('SELECT id FROM facts WHERE version = 0').all()).results.map(x => x.id).join() === 'cardaaaa');
  await add('cardcccc', '10DE', '00FE'); ok('names: a typed one stays', (await line('10DE:00FE')).name === 'My <b>card' && (await text('/admin', { headers: auth })).includes('My &#60;b&#62;card'));
  await set('10DE:00FE', ''); ok('names: an empty one brings back the list', (await line('10DE:00FE')).name === 'NVIDIA Quadro FX 1300');
  await set('0000:0000', 'X'); ok('names: no lines for other numbers', await line('0000:0000') === null);
  const plan = async sql => (await env.DB.prepare('EXPLAIN QUERY PLAN ' + sql).all()).results.map(x => x.detail).join();
  ok('names: with indexes', /SEARCH facts USING (COVERING )?INDEX facts_video_id/.test(await plan("UPDATE facts SET version = 0 WHERE video_id = 'x'")) && !/SCAN/.test(await plan('SELECT r.id FROM facts f JOIN results r ON r.id = f.id WHERE f.version < 8 LIMIT 40')) && !/SCAN/.test(await plan("SELECT name FROM pci_names WHERE id = 'x'")));
}
/* The same for disk controllers */
{ const { keep, compare } = await import('../src/search.js'), { listed } = await import('../src/names.js'), T = await import('../public/text.js'), { judged } = await import('../public/emulator.js'), { decode } = createRequire(import.meta.url)('../../web/speedsys-code.js'), { format2 } = await import('./encode.mjs');
  const env = environment(':memory:', 'x', {}), auth = { Authorization: 'Basic ' + btoa('x:x'), Origin: 'https://dbcc.net' }, go = (p, o = {}) => worker.fetch(new Request('https://dbcc.net' + p, { redirect: 'manual', ...o }), env), text = async (p, o) => (await go(p, o)).text(), base = codes['e_86box.txt'];
  const line = id => env.DB.prepare('SELECT * FROM pci_storage WHERE id = ?').bind(id).first(), name = '82801JI (ICH10 Family) 4 port SATA IDE Controller #1';
  ok('controllers: from the list', listed('8086:3A20', 'controller') === 'Intel ' + name && listed('10DE:036E', 'controller') === 'NVIDIA MCP55 IDE' && listed('105A:3D17', 'controller') === 'Promise PDC40718 (SATA 300 TX4)' && listed('197B:2368', 'controller') === 'JMicron JMB368 IDE controller' && listed('8086:2E22', 'controller') === null && listed('8086:3A20') === null);
  const make = (...ids) => { const r = decode(format2()); r.pci = ids.map(x => ({ ...r.pci[0], vendor: x.slice(0, 4), device: x.slice(5) })); return Object.assign(r, { storagePci: 0, videoPci: null, controllers: ids.map((_, i) => ({ pci: i, name: null, drives: i ? [] : [{ tested: true, kind: 'Hard drive', bios: 0, port: null, text: '' }] })) }); };
  const add = async (key, r) => { await keep(env, key, r); await env.DB.prepare('INSERT INTO results (id, code, created, source, cpu, drive) VALUES (?, ?, 1, ?, ?, ?)').bind(key, base, 'web', 'X', '').run(); return r; };
  ok('controllers: which have only numbers', T.controllerIds(make('8086:3A20', '8086:7010', '197B:2368')).join() === '8086:3A20,197B:2368' && T.controllerId(make('8086:3A20')) === '8086:3A20' && T.controllerId(make('8086:7010')) === '' && T.controllerIds({ pci: [] }).length === 0);
  const r = await add('ctrlaaaa', make('8086:3A20', '197B:2368')); await add('ctrlbbbb', make('FFFF:0001'));
  ok('controllers: new numbers get a line', (await line('8086:3A20')).name === 'Intel ' + name && (await line('197B:2368')).source === 'list' && (await line('FFFF:0001')).name === null);
  ok('controllers: shown', T.controller(r) === 'Intel ' + name && T.storage(r).map(c => c.name).join() === 'Intel ' + name + ',JMicron JMB368 IDE controller' && T.report(r).includes(name), T.storage(r));
  const list = await text('/search'); ok('controllers: in the search', list.includes('title="INTEL ' + name.toUpperCase() + '"') && list.includes('<td>PCI FFFF:0001</td>'), list);
  ok('controllers: found by name and by number', (await Promise.all(['storage=ich10', 'q=8086:3a20', 'q=jmb368', 'q=197b:2368'].map(q => text('/search?' + q)))).every(p => p.includes('ctrlaaaa') && !p.includes('ctrlbbbb')));
  /* A text report has the number in its lines */
  { const names = { '8086:3A20': 'Intel ' + name }, s = judged({ pci: [], controllers: [], storage: 'Intel 8086:3A20', hbas: [{ label: 'IDE HBA1', name: 'Intel 8086:3A20' }, { label: 'SCSI HBA1', name: 'A card' }], more: [['IDE HBA1', 'Intel 8086:3A20']], emulator: null, cpu: {} }, { names });
    ok('controllers: in a text report', T.controller(s) === names['8086:3A20'] && T.hbas(s)[0].name === T.controller(s) && T.hbas(s)[1].name === 'A card' && T.notes(s).system[0][1] === T.controller(s) && T.controllerId(s) === '8086:3A20', T.notes(s)); }
  const set = (id, name) => go('/admin', { method: 'POST', headers: auth, body: new URLSearchParams({ do: 'controller', id, name }) }), again = async () => (await env.DB.prepare('SELECT id FROM facts WHERE version = 0').all()).results.map(x => x.id).join();
  const page = await text('/admin', { headers: auth }); ok('controllers: on the admin page', page.includes('Storage controllers by PCI number') && page.indexOf('FFFF:0001') > 0 && page.indexOf('FFFF:0001') < page.indexOf('<td>8086:3A20'), page);
  await set('197B:2368', 'My <b>one'); ok('controllers: typed, also for one without the tested drive', (await line('197B:2368')).name === 'My <b>one' && await again() === 'ctrlaaaa', await again());
  await set('0000:0000', 'X'); await set('197B:2368', ''); ok('controllers: the list\'s is back', (await line('197B:2368')).name === 'JMicron JMB368 IDE controller' && await line('0000:0000') === null);
  const mine = make('8086:3A20'); Object.assign(mine.disk, { index: 500, model: '' }); const c = await compare(env, 'ctrlcccc', mine, () => make('8086:3A20'), true); ok('controllers: compared by name', JSON.stringify(c).includes('INTEL ' + name.toUpperCase()), c);
  ok('controllers: with an index', /INDEX facts_storage_id/.test((await env.DB.prepare("EXPLAIN QUERY PLAN SELECT COUNT(*) FROM facts WHERE storage_id = 'x'").all()).results.map(x => x.detail).join()));
}
/* Results from before there was a search are found too */
{ const env = environment(':memory:', 'x', {}), go = p => worker.fetch(new Request('https://dbcc.net' + p), env).then(r => r.text()); const codesIn = Object.values(codes);
  for (const c of codesIn) await worker.fetch(new Request('https://dbcc.net/api/results', { method: 'POST', body: c, headers: { Origin: 'https://dbcc.net' } }), env);
  await env.DB.prepare('UPDATE facts SET version = 0, words = NULL').run(); await env.DB.prepare("INSERT INTO results (id, code, created, source, cpu, drive) VALUES ('damaged0', 'ABC', 1, 'web', 'X', 'Y')").run(); await env.DB.prepare("INSERT INTO facts (id, version) VALUES ('damaged0', 0)").run();
  const t = await go('/search'); ok('older results are found', codesIn.length + 1 === new Set(t.match(/\/r\/\w{8}/g)).size, t.length); await go('/search?q=pentium');
}
console.log(failed ? `${failed} of ${done} FAILED` : `all ${done} passed`);
process.exitCode = failed ? 1 : 0;
