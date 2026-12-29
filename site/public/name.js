/* A name as it is shown and as it is looked up, for the pages and the server. No @, so
 * that nobody publishes an e-mail address by mistake. null: not a name. */
export function cleanName(text) {
  const name = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]*$/u.test(name) && [...name].length <= 30 ? { name, key: name.toLowerCase() } : null;
}

/* What the server gets instead of a password. The browser does the slow part, which
 * makes guessing expensive for whoever steals the database: a Worker has too little
 * time for it. The name makes it different for everybody. Never change this: nobody
 * could log in any more. */
export async function keyOf(name, password) {
  const bytes = s => new TextEncoder().encode(s);
  const k = await crypto.subtle.importKey('raw', bytes(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(`dbcc.net:${cleanName(name).key}`), iterations: 600000 }, k, 256);
  return btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const SHORTEST = 10;   /* characters of a password */
