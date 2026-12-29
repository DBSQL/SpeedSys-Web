/* Makes codes for the tests, from nasm/README.md, "Format 1". */
const SET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-$*.:';
const TEXT = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ.-/(),+:&\'#*_@=%[]<>!?"$;';
export class Bits {
  s = '';
  put(v, n) { this.s += (v >>> 0).toString(2).padStart(n, '0').slice(-n); return this; }
  num(v = 0) { const n = v ? 32 - Math.clz32(v) : 0; this.put(n, 5); if (n > 1) this.put(v - 2 ** (n - 1), n - 1); return this; }
  nums(...a) { a.forEach(v => this.num(v)); return this; }
  text(t) { for (const c of t) this.put(TEXT.indexOf(c) + 1, 6); return this.put(0, 6); }
  curve(lo, hi, points) { this.nums(lo, hi); if (lo !== hi) points.forEach(p => this.put(p, 8)); return this; }
  code() {
    const b = this.s.padEnd(Math.ceil(this.s.length / 8) * 8, '0').match(/.{8}/g).map(x => parseInt(x, 2));
    let c = ~0;
    for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; }
    c = ~c >>> 0; b.push(c >>> 24, c >>> 16 & 255, c >>> 8 & 255, c & 255);
    let out = '';
    for (let i = 0; i < b.length; i += 2) {
      const two = i + 1 < b.length; let w = two ? b[i] << 8 | b[i + 1] : b[i];
      for (let k = two ? 3 : 2; k--; w = Math.floor(w / 41)) out += SET[w % 41];
    }
    return out;
  }
}
/* A machine with everything the real test codes lack: caches in the memory test,
 * a processor with its own L2, all flags, a drive without a meaningful verify,
 * memory modules, and names that try to be HTML */
export function full(name = '<IMG SRC=X ONERROR="ALERT(1)">', tail = '', version = 480) {
  const b = new Bits(), ramp = n => Array.from({ length: n }, (_, i) => Math.round(255 - i * 255 / (n - 1)));
  b.put(1, 4).num(version).put(3, 2).text(name).num(450).put(1, 1).put(0x673, 28).put(0x0383FBFF, 32).put(0, 1);
  b.num(450).put(1, 1).put(2, 2).put(3, 2).nums(128, 32, 512, 0, 12345, 50000);
  b.text('</TITLE><SCRIPT>ALERT(2)</SCRIPT>').put(0, 1).text('<B>1999</B>').text('&LT;BOARD&GT;').text('"CHIPSET"').text('MS-DOS 7.10' + tail);
  b.nums(12000, 700).put(1, 1).num(0).put(0, 2).nums(20, 0, 900);
  b.put(1, 1).put(1, 1).put(0b0011000001, 10);
  for (let k = 0; k < 6; k++) b.nums(300000 - k * 9000, 120000, 60000, 30000).curve(30000, 300000 - k * 9000, [255, 254, 253, 180, 178, 176, 175, 60, 2, 0, 0]);
  b.put(2, 2).put(1, 1).text('<U>SSD</U>').num(120000).nums(0, 0, 0, 0, 8).nums(900000, 1, 999999).nums(33000, 31000, 34000).nums(30000, 20000, 32000).nums(66000, 412345);
  b.put(0, 1).put(0, 1);
  for (const [lo, hi] of [[31000, 34000], [1, 999999], [20000, 32000]]) b.num(50).curve(lo, hi, ramp(50));
  b.num(2).put(1, 1).put(0x1106, 16).put(0x0691, 16).put(0xC4, 8).put(1, 1).put(0x1234, 16).put(0x1043, 16);
  b.put(0, 1).put(0x8598, 16).put(6, 8).put(0, 1);
  b.put(1, 4);
  for (const v of [4, 12, 9, 2, 64, 0x75, 0x54, 8, 4, 6, 0xA0, 0, 20, 15, 20, 45, 0x20, 0x64, 0]) b.put(v, 8);
  b.put(0, 3).put(0xCE, 8).text('<I>PART</I>');
  return b.code();
}
/* A graph that claims 2^n points of the same speed, which take no room */
export function huge(n) {
  const b = new Bits();
  b.put(1, 4).num(480).put(0, 2).text('X').num(0).put(0, 2).num(0).put(0, 5).nums(0, 0, 0, 0, 0, 0);
  b.text('').put(0, 1).text('').text('').text('').text('').nums(0, 0).put(0, 1).put(0, 1);
  b.put(1, 2).put(0, 1).text('X').num(1).nums(...Array(16).fill(0)).put(0, 1).put(0, 1);
  b.num(2 ** n).nums(5, 5).nums(0, 0).num(0).put(0, 4);
  return b.code();
}
