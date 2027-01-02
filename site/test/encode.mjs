/* Makes codes for the tests, from nasm/README.md, formats 1 and 2. */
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
/* A text report as 4.78 writes it, made up. Everything with SECRET must not be kept. The frames are characters of code page 437. */
export function report(cpu = 'Test Pentium(r) III-X') {
  const h = '\xc4', line = ' ' + h.repeat(75), v = '\xb3', row = (name, ...n) => `${v} ${name.padEnd(13)} ${v}${n.map(x => `${x.toFixed(2).padStart(9)} MB/s${v}`).join('')} `;
  return `
${line}
System Speed Test  Ver 4.78      Report file - created on 14-11-2007 16:00:50
${line}

Comments to report: SECRET, Processor : SECRET

CPU is in V86 mode: No
Processor         : ${cpu} 1063 MHz
External clock    : 99.79 MHz x 5.5
CPUID (TFMS)      : 06B1  Codename: Testing (0.13um)
Serial Number     : 0000-06B1-SECRET
Feature           : 0383F9FFh  MMX(tm):Yes, IA SSE:Yes, IA SSE2:No
L1 Cache size     : 32 KB
L2 Cache size     : 512 KB
CPU speed index   : 1233.63

Total memory size : 256 MB (SDRAM PC133)
Memory Bandwidth  : 996.63 MB/s

AGP Video         : Video M6

Hard drive 0      : 2432C 255H 63S  18.63 GB
           \xc0${h.repeat(5)} Model (PM): DISK MK-2
                  Tested in FULL mode
                  Average/Max seek time  : 14.32 ms / 22.07 ms
                  Random seek time       : 12.76 ms
                  Track-to-track seek    : 3.61 ms
                  Random access time     : 21.88 ms
                  Linear verify speed    : 9932 KB/s
                  Min/Max verify speed   : 7757 KB/s / 11.6 MB/s
                  Linear read speed      : 9299 KB/s
                  Min/Max read speed     : 9203 KB/s / 9318 KB/s
                  Linear write speed     : 8000 KB/s
                  Min/Max write speed    : 7900 KB/s / 8100 KB/s
                  Buffered read speed    : 9313 KB/s
                  Hard Drive speed index : 288.92

Mainboard chipset : Chip 830
Mainboard model   : Board 0744
BIOS vendor       : Test BIOS v1 (12/31/03)
Computer name     : SECRET
Current user name : SECRET
OS version        : PC-DOS 6.00
${line}

                ATA/ATAPI Device Information

IDE0${h}\xc2${h}Master${h}<ATA-5>${h} DISK MK-2
     ${v}     Cylinders: 38760, Heads: 16, Sectors: 63 (18.63 GB)
     ${v}     Serial Number                 : SECRET
     ${v}     Firmware Revision             : M1.42 A
     ${v}     Maximum Transfer Mode         : PIO 4, DMA 2, UDMA 5 (ATA-100)
     ${v}     Selected DMA Transfer Mode    : UDMA 5
     ${v}
     \xc0${h}Slave${h}<ATAPI>${h} CD-ROM
           Firmware Revision             : 9.99
${line}

                Cache/Memory Benchmark
${row('Cache Level 1', 1020.19, 5801.27, 5175.79, 3999.08)}
${row('Cache Level 2', 937.6, 4649.44, 1610.38, 2399.14)}
${row('Memory', 699.89, 386.82, 195.31, 427.34)}

                MMX(tm) Cache/Memory Benchmark
${row('Cache Level 1', 3039.28, 3039.28, 1635.9, 2571.49)}
${row('Cache Level 2', 2145.01, 3032.56, 1201.03, 2126.2)}
${row('Memory', 933.77, 199, 195.54, 442.77)}
${line}

                Memory Modules Information

           SMBus/i2c Host Controller     : Test, I/O: 1200h

<Slot 0>
    \xc0${h.repeat(5)} SPD-EEPROM Checksum           : OK
           Memory Module Size            : 256 MB
           Memory Type                   : SDRAM PC133
           SDRAM Cycle time       (tCYC) : 7.5ns (133 MHz)
           Manufacturer                  : Maker
           Manufacturer's Part Number    : KVR-1 
           Serial Number                 : SECRET
${line}

                PCI/AGP Device Information  [PCI 2.10, AGP 2.0 (4x)]

[00-00-0]
    \xc0${h.repeat(5)} VEN_8086, DEV_3575, REV_04, SUBSYS_00300E11
           Test bridge
[00-31-0]
    \xc0${h.repeat(5)} VEN_8086, DEV_248C, REV_02, SUBSYS_00000000
${line}

                ISA PnP Device Information

      1    CTL0051   SECRET  Sound
${line}

End of report.
`;
}
/* A made-up machine with the values that can be searched and compared. windows: 1 for a test under Windows */
export function machine({ cpu = 'TEST 486', mhz = 66, index = 30, chipset = 'TEST CHIPSET', board = 'TEST BOARD', ram = 20, drive = 'TEST DRIVE', read = 2000, score = 100, access = 20, vlb = 0, pci = [], windows = 0 }) {
  const b = new Bits(), n = v => Math.round(v * 100);
  b.put(1, 4).num(480).put(windows, 1).put(0, 1).text(cpu).num(mhz).put(0, 2).num(0).put(0, 5).nums(16, 8, 0, 0, n(index), n(ram * 1.5));
  b.text('TEST BIOS').put(0, 1).text('01/01/95').text(board).text(chipset).text('MS-DOS 6.22').nums(12000, 700).put(0, 1);
  b.put(1, 1).put(0, 1).put(0, 10);
  for (let k = 0; k < 3; k++) b.nums(n(ram)).nums(n(ram), n(ram));
  b.put(1, 2).put(0, 1).text(drive).num(500).nums(0, 0, 0, 0, n(access)).nums(0, 0, 0).nums(read, read, read).nums(0, 0, 0).nums(read * 1.2 | 0, n(score)).put(0, 1).put(0, 1).nums(0, 0, 0);
  b.num(pci.length);
  let last = 0x8086;
  for (const [vendor, device] of pci) { b.put(vendor === last ? 0 : 1, 1); if (vendor !== last) b.put(vendor, 16); last = vendor; b.put(device, 16).put(0, 8).put(0, 1); }
  b.put(0, 4).put(0, 4).put(vlb, 5).num(0);
  return b.code();
}
/* A format 2 code. Clocks are periods in 0.01 ns, 0: no such bus; video: 32-bit writes in modes 13h, X and 101h, KB/s;
 * reg and data: ns of an ATA register and of a data word; tsc: MHz of the time stamp counter, null: none, undefined: an older code;
 * id: the processor's signature and features; big: the memory graph goes to 64 MB, 0: 15 sizes, 1: 57 */
export function format2({ isa = 12000, isaRead = 825, pci = 3000, pciGuess = 0, agp = 1500, agpGuess = 1, video = [7608, 7600, 14336], reg = 2000, data = 2000, tsc, name = 'TEST FORMAT 2', id, big } = {}) {
  const b = new Bits();
  b.put(2, 4).num(480).put(0, 2).text(name).num(450).put(id ? 1 : 0, 1); if (id) b.put(id[0], 28).put(id[1], 32);
  b.put(0, 1).num(0).put(0, 5).nums(128, 32, 512, 0, 12345, 50000);
  b.text('TEST BIOS').put(0, 1).text('01/01/99').text('TEST BOARD').text('TEST CHIPSET').text('MS-DOS 6.22');
  b.nums(isa, isaRead).num(pci).put(pciGuess, 1).num(agp).put(agpGuess, 1).put(0, 1).nums(...video);
  if (big === undefined) b.put(1, 1).put(0, 1).put(0, 10).put(0, 2); else b.put(1, 1).put(0, 1).put(0b0001000000, 10).put(3, 2).put(big, 1).put(0b0100, 4);
  for (let k = 0; k < 3; k++) { if (big !== undefined) b.nums(4000000, 2000000); b.nums(10000).nums(10000, 10000); }
  b.put(1, 2).put(0, 1).text('TEST DRIVE').num(500).nums(...Array(16).fill(0)).put(1, 1).text('1.0').nums(512, 512, 2, 7, 3, 120, 0, 0, 0, reg, data, 0, 0).put(0, 1).nums(0, 0, 0);
  b.num(0).put(0, 4).put(0, 4).put(0, 5).num(0).put(0, 2).put(0, 5);
  /* The newer part: no video memory, card, drives or seek graph, only the clock */
  if (tsc !== undefined) { b.put(1, 1).nums(0, 0, 0).text('').put(0, 3).put(0, 3).num(0).put(tsc ? 1 : 0, 1); if (tsc) b.num(Math.round(tsc * 100)); }
  return b.code();
}
