/* Links from the parts of a result to their pages on The Retro Web. Only the owner of a result sets them,
 * so they say what the submitter says. Only the path is kept, never a whole address from outside. */
const SITE = 'https://theretroweb.com';
export const PARTS = {
  board: { name: 'Mainboard', kinds: ['motherboards'] },
  chipset: { name: 'Chipset', kinds: ['chipsets', 'chips'] },
  storage: { name: 'Storage Controller', kinds: ['expansioncards', 'chips', 'chipsets'], onBoard: true },
  drive: { name: 'Storage', kinds: ['harddrives'] },
  video: { name: 'Video card', kinds: ['expansioncards', 'chips'], onBoard: true },
};
/* In place of a path, for a part that is on the mainboard and has no page of its own */
export const INTEGRATED = '/integrated';
export const HOW = 'Find the page of each part on The Retro Web, then paste its address here. Everybody sees these links.';
export const BAD = { empty: 'Paste the address of a page first.', site: 'This is not the address of a page on theretroweb.com.' };

/* The path in an address as it is pasted, of any kind of page, or '': /motherboards/s/some-name or /chips/250 */
export function anyPath(text) {
  const m = /^(?:https?:\/\/)?(?:www\.)?theretroweb\.com\/([a-z]+)\/(s\/[a-z0-9][a-z0-9._-]{0,150}|\d{1,8})\/?(?:[?#].*)?$/i.exec(text.trim());
  return m ? `/${m[1]}/${m[2]}`.toLowerCase() : '';
}
/* The same for a part, or an error */
export function pathOf(text, part) {
  if (!text.trim()) throw new Error(BAD.empty);
  const path = anyPath(text);
  if (!path) throw new Error(BAD.site);
  const kind = path.split('/')[1], { name, kinds } = PARTS[part];
  if (!kinds.includes(kind)) throw new Error(`For the ${name.toLowerCase()} the address has to start with ${kinds.map(k => `theretroweb.com/${k}/`).join(' or ')}`);
  return path;
}
export const address = path => SITE + path;
/* All results with a link to this page */
export const WITH = 'Results with it', withIt = path => `/search?q=${encodeURIComponent(address(path))}`;
/* The name in the address, or '' if there is only a number */
export const nameOf = path => { if (path === INTEGRATED) return 'INTEGRATED'; const m = /\/s\/(.+)$/.exec(path); return m ? m[1].replace(/[-_]+/g, ' ').trim().toUpperCase() : ''; };
const ONE = { motherboards: 'mainboard', chipsets: 'chipset', chips: 'chip', expansioncards: 'card', harddrives: 'drive' };
export const textFor = path => path === INTEGRATED ? 'Integrated on the mainboard' : nameOf(path) || `${ONE[path.split('/')[1]] || 'page'} ${path.split('/').pop()} on The Retro Web`;

/* How much two names have in common, from 0. It needs a model: a word with digits that is the same, or nearly the
 * same and then of the same maker (82430VX and 82430TX, A7V333 and A7V333-X). PCI IDs are the same or not. */
const NOISE = /^(GUI|3D|ACCELERATOR|CONTROLLER|ADAPTER|CARD|CHIPSET|PCI|AGP|ISA|VLB|IDE|EIDE|SATA|SCSI|DUAL|REV|VER|INC|CORP|WITH|AND|FOR|THE)$/;
const wordsOf = s => [...new Set(s.toUpperCase().replace(/\b([0-9A-F]{4}):([0-9A-F]{4})\b/g, '#$1$2').split(/[^A-Z0-9#]+/).filter(w => w.length > 1 && !NOISE.test(w) && !/^\d+(MHZ|MB|GB|KB|X|BIT)$/.test(w)))];
const model = w => w.length > 2 && /\d/.test(w) && w[0] !== '#';
export function alike(a, b) {
  const x = wordsOf(a), y = wordsOf(b), both = x.filter(w => y.includes(w)), maker = both.some(w => !/\d/.test(w));
  let best = both.some(w => w[0] === '#' || /[A-Z]/.test(w) && model(w)) ? 1 : 0;
  if (maker && !best) for (const v of x.filter(model)) for (const w of y.filter(model)) {
    let n = 0; while (n < v.length && v[n] === w[n]) n++;
    const part = n / Math.max(v.length, w.length);
    if (n >= 4 && part >= .6 || part === 1) best = Math.max(best, part);
  }
  return best && best + both.length / (x.length + y.length - both.length);
}

/* A web search for the part. The Retro Web's own search can't be filled in from outside. */
export function search(p) {
  const words = p.find.replace(/\[[^\]]*\]|\bGUI(\+3D)? ACCELERATOR\b|["]/gi, ' ').replace(/[()/]/g, ' ').replace(/\s+/g, ' ').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(`site:theretroweb.com${PARTS[p.part].kinds.length === 1 ? `/${PARTS[p.part].kinds[0]}` : ''} ${words}`.trim())}`;
}
