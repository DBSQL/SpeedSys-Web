/* What several parts of the server need */
import { cleanName } from '../public/name.js';
export { cleanName };

export class Refused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* HTTPS, or a browser on this PC. Cloudflare sets X-Forwarded-Proto. */
export const secure = (request, url) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
  url.protocol === 'https:' && request.headers.get('X-Forwarded-Proto') !== 'http';

/* 302 and not 303, which old browsers don't know */
export const go = (to, ...cookies) => {
  const h = new Headers({ Location: to, 'Cache-Control': 'no-store' });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers: h });
};

/* Who the limits count. An IPv6 user has a whole /64 network. */
export function visitor(request) {
  const ip = request.headers.get('CF-Connecting-IP') || '?';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
}

export function goodName(text) {
  const n = cleanName(text);
  if (!n) throw new Refused(400, 'Use 1 to 30 letters, digits, spaces, dots, hyphens or underscores, with a letter or digit first.');
  return n;
}
