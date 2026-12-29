/* What a result page says, for both kinds of page: result.js builds it in the
 * browser, ../src/plain.js as simple HTML for old browsers. The kit makes the
 * parts: el(tag, props, ...kids), list(rows), card(title, order, ...kids),
 * lineChart(...) and bar(name, value, end). It must treat every text as text. */
export const fmt = (v, digits = 0) => v.toLocaleString('en-US', { maximumFractionDigits: digits });
export const NOT_CHECKED = 'This comes from a text report without a code. Nobody can tell if its values were changed.';
export const NOTICE = 'Only you can see these results. Submit them to make them public and get a short link. Your IP address and browser are saved too, but not shown to others.';
export const ASK_NAME = 'Is it yours? Give a name, and find all your results under it. The name is public and can not be changed.';
export const ASK_PRIVATE = 'Is it yours? Give a name. This connection is not secure, so the name stays private until you log in over HTTPS and claim the result with it.';
export const WAITING = 'The sender gave a name. It is not public until they log in over HTTPS and claim the result.';
export const ASK_OLD = 'Is it yours? Type the name you gave then.';
export const UNCHECKED = 'This name belongs to no login, so anybody can use it.';
export const OWNED = 'This name belongs to a login. Only its owner can use it.';
export const savedOn = a => `Saved ${new Date(a.created).toLocaleDateString('en-US', { dateStyle: 'long' })}${a.source === 'dos' ? ', sent from DOS' : a.source === 'report' ? ', from a text report' : ''}`;
export const sentWith = r => r.source === 'dos' ? 'W' : r.source === 'report' ? 'Report, not verified' : 'Submit';
export const day = t => new Date(t).toLocaleDateString('en-US', { dateStyle: 'medium' });

export function views(kit) {
  const { el, card, lineChart } = kit;
  const flag = text => el('span', { className: 'flag' }, text);
  const unit = (v, u, digits = 0) => v === null || v === undefined ? null : `${fmt(v, digits)} ${u}`;
  const list = rows => kit.list(rows.filter(r => r && r[1] !== null && r[1] !== undefined && r[1] !== ''));
  const size = kb => kb >= 1024 && kb % 1024 === 0 ? `${kb / 1024} MB` : `${fmt(kb)} KB`;
  const mb = v => v >= 10000 ? `${fmt(v / 1000, 1)} GB` : `${fmt(v)} MB`;
  const range = s => s.average === null ? null : `${fmt(s.average)} KB/s` + (s.min !== null && s.max !== null ? ` (${fmt(s.min)}-${fmt(s.max)})` : '');

  function mbCache(c) {
    if (!c) return ['Not tested'];
    if (!c.kb) return ['None found'];
    return [size(c.kb) + (c.mode ? `, ${c.mode}` : '')];
  }

  function processor(r) {
    const c = r.cpu, [l1, l2, l3] = r.cacheKB;
    return card('Processor', 1, list([
      ['Name', c.name || 'Unknown'],
      ['Clock', unit(c.mhz, 'MHz')],
      c.multiplier !== null && ['Multiplier', `${fmt(c.multiplier, 2)}x`, c.multiplierAssumed && flag('assumed')],
      (l1 !== null || c.l1Mode) && ['L1 cache', [l1 !== null ? size(l1) : '', c.l1Mode || ''].filter(Boolean).join(', ')],
      l2 !== null && ['L2 cache (CPU)', size(l2)],
      l3 !== null && ['L3 cache (CPU)', size(l3)],
      ['CPUID signature', c.cpuid && `${c.cpuid}h`], ['CPUID features', c.features && `${c.features}h`],
      c.cyrixDir && ['Cyrix ID registers', c.cyrixDir.map(x => `${x}h`).join(', ')],
      c.bugs.length > 0 && ['Known bugs', c.bugs.join(', ')],
    ]));
  }

  function system(r) {
    const c = r.mbCache, found = c && c.kb;
    return card('Mainboard', 2, list([
      ['Mainboard', r.board || 'Unknown'],
      ['Chipset', r.chipset || 'Unknown'],
      ['MB Cache', ...mbCache(c)],
      ['Memory', unit(r.memoryMB, 'MB')],
      found && ['L1 access time', unit(c.l1Ns, 'ns', 1)],
      found && ['MB Cache access', unit(c.ns, 'ns', 1)],
      c && ['Memory access', unit(c.ramNs, 'ns', 1)],
      ['BIOS', r.bios], ['BIOS date', r.biosDate && el('span', { className: 't-green' }, r.biosDate)],
      ['ISA clock', unit(r.isa.mhz, 'MHz', 2)], ['8-bit ISA read', unit(r.isa.readNs, 'ns')],
      ['Storage controller', r.storage], ['Video', r.video],
      ['DOS', r.os], ['Tested with', `SPEEDSYS ${r.version}`],
    ]));
  }

  function memory(r) {
    const m = r.memory;
    if (!m) return null;
    /* A text report has no graphs, and the caches by their level */
    const x = (m.blockKB || []).map(size), sets = [['', 'Without MMX'], ['MMX', 'With MMX']].filter(([k]) => m['read' + k]);
    const kinds = [['read', 'Reading', 'yellow'], ['write', 'Writing', 'blue'], ['move', 'Moving', 'green']];
    const max = m.blockKB && Math.max(1, ...sets.flatMap(([k]) => kinds.map(([n]) => m[n + k].max)));  /* the same scale in both */
    return card(m.blockKB ? 'Memory speed by block size' : 'Memory speed', 5,
      m.blockKB && el('div', { className: 'stack' }, sets.map(([k, title]) => el('div', {},
        sets.length > 1 && el('h3', {}, title),
        lineChart({ x, ticks: x.map((t, i) => [i, t]).filter(([i]) => i % 2 === 0), unit: 'MB/s', max, label: 'Memory speed by block size', series: kinds.map(([n, name, key]) => ({ name, key, points: m[n + k].points })) })))),
      el('div', { className: 'scroll' }, el('table', {},
        el('thead', {}, el('tr', {}, el('th', {}, 'MB/s'), m.levels ? m.levels.map(n => el('th', {}, `Cache level ${n}`)) : m.cacheBlocksKB.map(kb => el('th', {}, `Cached, ${size(kb)}`)), el('th', {}, 'Memory'))),
        el('tbody', {}, sets.flatMap(([k]) => kinds.map(([n, name]) => el('tr', {}, el('td', {}, k ? `MMX ${name}` : name),
          m[n + k].cache.map(v => el('td', {}, v === null ? '-' : fmt(v, 2))), el('td', {}, fmt(m[n + k].memory, 2)))))))),
      r.memoryBandwidth !== null && el('p', { className: 'soft' }, `Memory bandwidth: ${fmt(r.memoryBandwidth, 2)} MB/s`));
  }

  /* Values from one end of the drive to the other; graphs can differ in points.
   * A verify that means nothing can be 30 times faster and would flatten the rest */
  function diskGraph(d) {
    const all = [['read', 'Read', 'yellow'], ['write', 'Write', 'gray'], ['verify', 'Verify', 'brown']]
      .filter(([k]) => d[k].graph && d[k].graph.length > 1 && !(k === 'verify' && d.verifyMeaningless));
    if (!all.length) return [];
    const n = Math.max(...all.map(([k]) => d[k].graph.length));
    const fit = g => Array.from({ length: n }, (_, i) => g[Math.round(i * (g.length - 1) / (n - 1))]);
    const x = Array.from({ length: n }, (_, i) => `${Math.round(i * 100 / (n - 1))} % of the drive`);
    return [lineChart({ x, ticks: [0, 25, 50, 75, 100].map(p => [p / 100 * (n - 1), `${p} %`]), unit: 'KB/s', label: 'Drive speed from the start to the end of the drive',
      max: Math.max(1, ...all.flatMap(([k]) => d[k].graph)),
      series: all.map(([k, name, key]) => ({ name, key, points: fit(d[k].graph) })) }),
    d.verifyMeaningless && el('p', { className: 'soft' }, 'The verify speed is not meaningful for this drive, so it is left out.')];
  }

  /* In the colours of SPEEDSYS's own list above its graph */
  function drive(d) {
    const no = d.verifyMeaningless && flag('not meaningful'), pair = (a, b) => a === null && b === null ? null : `${a === null ? '-' : fmt(a, 2)} / ${b === null ? '-' : fmt(b, 2)} ms`;
    const row = (color, k, v, ...more) => v !== null && [k, el('span', { className: `t-${color}` }, v), ...more];
    return card(`Drive: ${d.model || 'unknown'}`, 3, list([
      ['Size', d.sizeMB ? mb(d.sizeMB) : null], ['Firmware', d.firmware], ['Transfer modes', d.modes && `up to ${d.modes}`], ['DMA mode set', d.dma], ['Test', d.test === 'full' ? 'Full' : 'Fast'],
      row('red', 'Avg/Max seek', pair(d.averageSeekMs, d.maxSeekMs)),
      row('magenta', 'Random seek', unit(d.randomSeekMs, 'ms', 2)),
      row('dgreen', 'Track to track', unit(d.trackToTrackMs, 'ms', 2)),
      row('blue', 'Random access', unit(d.randomAccessMs, 'ms', 2)),
      row('magenta', 'Buffered read', unit(d.bufferedRead, 'KB/s')),
      d.verify.average !== null ? row('brown', 'Linear verify', range(d.verify), no) : d.verifyMeaningless && ['Linear verify', no],
      row('yellow', 'Linear read', range(d.read)), row('gray', 'Linear write', range(d.write)),
      d.sequential && [`Read ${d.sequential.map(s => s.sectors).join('/')} sect.`, `${d.sequential.map(s => s.kbs === null ? '-' : fmt(s.kbs)).join(' / ')} KB/s`],
      ['Random 4 KB reads', d.random4KPerSecond && `${fmt(d.random4KPerSecond, 1)} per s`],
    ]), diskGraph(d));
  }

  /* The bars at the bottom of SPEEDSYS's screen. Their scale grows with the value. */
  function bars(r) {
    const all = [['Processor benchmark', r.cpu.benchmark], ['Hard drive speed', r.disk && r.disk.index]].filter(([, v]) => v);
    return all.length ? card('Index', 4, el('div', { className: 'stack' }, all.map(([name, v]) => {
      let end = 350;
      while (v > end) end *= 2;
      return kit.bar(name, v, end);
    }))) : null;
  }

  function ata(d) {
    const a = d.ata;
    if (!a) return null;
    const w = a.identify, top = bits => bits ? 31 - Math.clz32(bits) : -1;
    const estimate = p => p === null ? null : [p < 0 ? 'slower than PIO 0' : `PIO ${p}`, flag('estimate')];
    const pioMax = w[53] & 2 && w[64] & 3 ? (w[64] & 2 ? 4 : 3) : Math.min(w[51] >> 8, 2);
    const dma = (v, name) => v & 255 ? `${name} ${top(v & 255)}` + (v >> 8 & 255 ? ` (${top(v >> 8 & 255)} selected)` : '') : 'No';
    const pio = (k, p) => { const e = estimate(p); return e && [k, ...e]; };
    return card('IDE interface', 6, list([
      ['Register access', unit(a.registerNs, 'ns')], pio('Register speed', a.registerPio),
      ['16-bit data word', a.data16Ns && `${fmt(a.data16Ns)} ns, ${fmt(a.data16KBs)} KB/s`], pio('16-bit data speed', a.dataPio),
      ['32-bit data access', a.data32Ns && `${fmt(a.data32Ns)} ns, ${fmt(a.data32KBs)} KB/s`],
      ['Time for a command', unit(a.commandUs, 'µs', 1)],
    ]), el('h3', { className: 'sep' }, 'What the drive says it can do'), list([
      ['PIO', `up to PIO ${pioMax}`],
      ['Multiword DMA', dma(w[63], 'up to mode')],
      ['Ultra DMA', w[53] & 4 ? dma(w[88], 'up to mode') : 'No'],
      ['LBA', w[49] & 512 ? 'Yes' : 'No'],
      w[80] > 0 && w[80] < 0xFFFF && ['ATA version', `up to ATA-${top(w[80])}`],
      w[217] === 1 ? ['Rotation', 'None (solid state)'] : w[217] > 0x400 && w[217] < 0xFFFF && ['Rotation', `${fmt(w[217])} rpm`],
    ]));
  }

  const VENDORS = { '8086': 'Intel', '1106': 'VIA', '1039': 'SiS', '10B9': 'ALi', '1045': 'OPTi', '1022': 'AMD', '1002': 'ATI', '5333': 'S3', '102B': 'Matrox',
    '10DE': 'NVIDIA', '121A': '3dfx', '9004': 'Adaptec', '1013': 'Cirrus Logic', '10EC': 'Realtek', '10B7': '3Com', '1060': 'UMC', '105A': 'Promise',
    '1095': 'CMD / Silicon Image', '1103': 'HighPoint', '1102': 'Creative', '100B': 'National Semiconductor', '1078': 'Cyrix' };
  function pci(r) {
    return r.pci.length ? card('PCI devices', 7, el('div', { className: 'scroll left' }, el('table', {},
      el('thead', {}, el('tr', {}, ['Vendor', 'Vendor ID', 'Device', 'Revision', 'Subsystem'].map(t => el('th', {}, t)))),
      el('tbody', {}, r.pci.map(p => el('tr', {}, [Object.hasOwn(VENDORS, p.vendor) ? VENDORS[p.vendor] : '-', p.vendor, p.device, p.revision, p.subVendor ? `${p.subVendor}:${p.subDevice}` : '-'].map(t => el('td', {}, t)))))))) : null;
  }

  function modules(r) {
    const TYPE = { 1: 'FPM', 2: 'EDO', 4: 'SDRAM', 7: 'DDR SDRAM', 8: 'DDR2 SDRAM' };
    return r.modules.length ? card('Memory modules', 6, el('div', { className: 'scroll left' }, el('table', {},
      el('thead', {}, el('tr', {}, ['Type', 'Size', 'Shortest cycle', 'Part number', 'Maker (JEDEC)'].map(t => el('th', {}, t)))),
      el('tbody', {}, r.modules.map(m => {
        if (!m.spd) return el('tr', {}, [m.type || '-', m.sizeMB ? mb(m.sizeMB) : '-', m.cycleNs ? `${fmt(m.cycleNs, 1)} ns` : '-', m.part || '-', m.by || '-'].map(t => el('td', {}, t)));
        const s = m.spd, bank = s[31], one = bank && !(bank & bank - 1);   /* two bits: banks of different size */
        const mbs = one && (s[2] === 4 || s[2] === 7 && bank >= 8) ? bank * 4 * s[5] : null;
        const sync = s[2] === 4 || s[2] === 7, ns = (s[9] >> 4) + (s[9] & 15) / 10;
        return el('tr', {}, [TYPE[s[2]] || `type ${s[2]}`, mbs ? mb(mbs) : '-', sync && (s[9] & 15) < 10 && ns ? `${fmt(ns, 1)} ns` : '-', m.part || '-', `bank ${m.makerBank}, ${m.maker}h`].map(t => el('td', {}, t)));
      }))))) : null;
  }


  /* A result: its name, one line about it, a warning or '', and the parts for the left and the right column */
  return {
    result(r) {
      const c = r.mbCache;
      const odd = [r.windows && 'under Windows', r.v86 && 'in V86 mode (a memory manager was running)'].filter(Boolean).join(' and ');
      return {
        name: (r.cpu.name || 'Unknown processor') + (r.cpu.mhz ? ` ${r.cpu.mhz} MHz` : ''),
        line: [r.board, r.chipset, c && c.kb && `${size(c.kb)} MB Cache`, r.memoryMB && `${r.memoryMB} MB memory`, r.disk && r.disk.model].filter(Boolean).join(' · '),
        warning: [r.unverified && NOT_CHECKED, odd && `This was tested ${odd}. The speeds can be too low.`].filter(Boolean).join(' '),
        left: [processor(r), system(r), bars(r), r.disk && ata(r.disk), pci(r)].filter(Boolean),
        right: [r.disk && drive(r.disk), memory(r), modules(r)].filter(Boolean),
      };
    },
    /* The table of a name's results; more rows can be added with rows() */
    results: (rows) => el('table', {}, el('thead', {}, el('tr', {}, ['Processor', 'Drive', 'Saved', 'Sent with'].map(t => el('th', {}, t)))), el('tbody', {}, rows)),
    rows: a => a.map(r => el('tr', {}, el('td', {}, el('a', { href: `/r/${r.id}` }, r.cpu || 'Unknown processor')), el('td', {}, r.drive || '-'), el('td', {}, day(r.created)), el('td', {}, sentWith(r)))),
  };
}
