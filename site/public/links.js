/* Links from the parts of a result to their pages on The Retro Web. Only the owner of a result sets them,
 * so they say what the submitter says. Only the path is kept, never a whole address from outside. */
const SITE = 'https://theretroweb.com';
export const PARTS = {
  board: { name: 'Mainboard', kinds: ['motherboards'] },
  chipset: { name: 'Chipset', kinds: ['chipsets', 'chips'] },
  storage: { name: 'Storage Controller', kinds: ['expansioncards', 'chips', 'chipsets'] },
  video: { name: 'Video card', kinds: ['expansioncards', 'chips'] },
};
export const HOW = 'Find the page of each part on The Retro Web, then paste its address here. Everybody sees these links.';
export const BAD = { empty: 'Paste the address of a page first.', site: 'This is not the address of a page on theretroweb.com.' };

/* The path in an address as it is pasted, or an error: /motherboards/s/some-name or /chips/250 */
export function pathOf(text, part) {
  text = text.trim();
  if (!text) throw new Error(BAD.empty);
  const m = /^(?:https?:\/\/)?(?:www\.)?theretroweb\.com\/([a-z]+)\/(s\/[a-z0-9][a-z0-9._-]{0,150}|\d{1,8})\/?(?:[?#].*)?$/i.exec(text);
  if (!m) throw new Error(BAD.site);
  const kind = m[1].toLowerCase(), { name, kinds } = PARTS[part];
  if (!kinds.includes(kind)) throw new Error(`For the ${name.toLowerCase()} the address has to start with ${kinds.map(k => `theretroweb.com/${k}/`).join(' or ')}`);
  return `/${kind}/${m[2].toLowerCase()}`;
}
export const address = path => SITE + path;
/* The name in the address, or '' if there is only a number */
export const nameOf = path => { const m = /\/s\/(.+)$/.exec(path); return m ? m[1].replace(/[-_]+/g, ' ').trim().toUpperCase() : ''; };
const ONE = { motherboards: 'mainboard', chipsets: 'chipset', chips: 'chip', expansioncards: 'card' };
export const textFor = path => nameOf(path) || `${ONE[path.split('/')[1]] || 'page'} ${path.split('/').pop()} on The Retro Web`;

/* A web search for the part. The Retro Web's own search can't be filled in from outside. */
export function search(p) {
  const words = p.find.replace(/\[[^\]]*\]|\bGUI(\+3D)? ACCELERATOR\b|["]/gi, ' ').replace(/[()/]/g, ' ').replace(/\s+/g, ' ').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(`site:theretroweb.com${PARTS[p.part].kinds.length === 1 ? `/${PARTS[p.part].kinds[0]}` : ''} ${words}`.trim())}`;
}
