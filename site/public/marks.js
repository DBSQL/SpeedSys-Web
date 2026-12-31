/* The graduations at the bars: the processors and drives that SPEEDSYS compares with, with its
 * values (PrintSravnenieCPU and PrintSravnenieHDD in nasm/avvlib.asm; QFB is Quantum Fireball).
 * For each length of the scale: name, value, column and row of the label on wide screens, the same on narrow ones.
 * Rows count from the top: two above the bar and two below, or three on narrow screens, where drives have
 * no capacity. The places are SPEEDSYS's, except where its lines ran through labels.
 * The values of a "Limit" are estimates, not measurements: nasm/README.md, "Drive bar". */
export const WIDE = { columns: 60, lanes: 2 }, NARROW = { columns: 46, lanes: 3 };
export const PROCESSORS = [
  [700, [
    ['386DX-40', 3, 2, 3, 2, 1],
    ['i486DX2-50', 20, 4, 2, 3, 5],
    ['Am5x86-133', 44, 6, 0, 4, 4],
    ['Pentium-133', 100, 6, 1, 5, 3],
    ['Cx6x86-233', 169, 16, 3, 5, 0],
    ['P55C-233', 178, 17, 2, 13, 1],
    ['P6-200', 206, 17, 0, 15, 2],
    ['PentiumII-233', 273, 25, 0, 19, 5],
    ['K6-2-266', 307, 28, 1, 21, 3],
    ['PentiumII-300', 351, 31, 3, 24, 1],
    ['Celeron-333', 383, 34, 2, 26, 2],
    ['PentiumII-400', 464, 41, 0, 29, 4],
    ['K6-III-500', 563, 49, 3, 31, 3],
    ['Celeron-500', 582, 45, 1, 31, 0],
    ['Athlon-600', 676, 49, 2, 35, 5],
  ]],
  [2800, [
    ['Pentium-133', 100, 4, 0, 3, 1],
    ['P55C-233', 178, 5, 1, 4, 2],
    ['PentiumII-300', 351, 9, 3, 7, 5],
    ['PentiumII-450', 518, 13, 2, 10, 4],
    ['Athlon-800', 966, 22, 0, 17, 3],
    ['PentiumIII-933', 1084, 24, 1, 19, 0],
    ['Celeron-1200', 1377, 31, 3, 24, 1],
    ['Athlon-1400', 1669, 37, 2, 28, 5],
    ['Pentium4-2400', 1884, 41, 0, 32, 4],
    ['Pentium4-2800', 2000, 44, 1, 33, 2],
    ['Athlon64-3200+', 2500, 46, 3, 32, 3],
  ]],
  [11200, [
    ['K6-2-266', 307, 3, 0, 3, 2],
    ['Celeron-1200', 1377, 9, 3, 7, 5],
    ['Pentium4-2800', 2000, 11, 2, 10, 4],
    ['Athlon64-3200+', 2500, 15, 0, 12, 3],
    ['Athlon64-FX57', 3900, 22, 1, 17, 0],
    ['Core 2 Duo E6600', 4600, 26, 3, 20, 1],
    ['Core 2 Duo E8400', 5150, 29, 2, 22, 2],
    ['Core i7-2600K', 8500, 46, 0, 33, 3],
    ['Core i7-4790K', 11000, 47, 1, 33, 0],
  ]],
  [22400, [
    ['Pentium4-2800', 2000, 7, 0, 6, 0],
    ['Athlon64-3200+', 2500, 8, 1, 7, 1],
    ['Athlon64-FX57', 3900, 12, 3, 9, 2],
    ['Core 2 Duo E6600', 4600, 14, 2, 11, 4],
    ['Core i7-2600K', 8500, 24, 0, 19, 3],
    ['Core i7-4790K', 11000, 30, 1, 24, 2],
  ]],
];
export const DRIVES = [
  [350, [
    ['SHD3062(115 MB)', 3, 1, 0, 2, 2],
    ['ST3491(407 MB)', 16, 3, 1, 4, 5],
    ['PLS31274A(1.18 GB)', 56, 11, 3, 9, 3],
    ['ST32122A(1.96 GB)', 92, 15, 2, 13, 1],
    ['WDCAC31600H(1.51 GB)', 100, 18, 0, 14, 2],
    ['MPA3026ATU(2.43 GB)', 141, 23, 1, 20, 5],
    ['QFB SE3.2A(3.00 GB)', 200, 35, 3, 27, 2],
    ['QFB EL5.1A(4.76 GB)', 214, 37, 2, 28, 4],
    ['QFB EX3.2A(3 GB)', 256, 42, 0, 35, 3],
    ['QFB lct15 07', 308, 47, 1, 30, 1],
  ]],
  [1400, [
    ['WDCAC31600H(1.51 GB)', 100, 2, 0, 5, 4],
    ['QFB EL5.1A(4.76 GB)', 214, 11, 1, 1, 1],
    ['MPE3064AT(6.04 GB)', 360, 0, 2, 13, 3],
    ['QFB lct10(13.99 GB)', 440, 3, 3, 10, 0],
    ['Maxtor 90651U2(6.00 GB)', 547, 24, 3, 18, 2],
    ['QFB LM(9.57 GB)', 692, 30, 2, 24, 5],
    ['IBM DTLA 307030(28.63 GB)', 788, 34, 0, 27, 4],
    ['Maxtor D740X(37.28 GB)', 950, 36, 1, 32, 3],
  ]],
  [2800, [
    ['QFB SE3.2A', 200, 1, 0, 5, 2],
    ['MPE3064AT', 360, 10, 3, 7, 5],
    ['QFB lct10', 440, 11, 1, 9, 4],
    ['IBM DTLA 307030', 788, 18, 2, 11, 3],
    ['Maxtor D740X', 950, 21, 0, 17, 2],
  ]],
  [11200, [
    ['QFB lct10(13.99 GB)', 440, 4, 2, 3, 3],
    ['Maxtor D740X(37.28 GB)', 950, 7, 1, 5, 2],
  ]],
  [112000, [
    ['QFB lct10(13.99 GB)', 440, 2, 3, 2, 1],
    ['Maxtor D740X(37.28 GB)', 950, 2, 0, 2, 2],
    ['UDMA33 Limit', 20000, 12, 2, 10, 3],
    ['UDMA66 Limit', 37000, 21, 1, 17, 2],
    ['33MHz PCI Limit', 85000, 41, 1, 31, 2],
    ['SATA150 Limit', 105000, 44, 2, 33, 3],
  ]],
  [1000000, [
    ['UDMA33 Limit', 20000, 3, 0, 3, 1],
    ['UDMA66 Limit', 37000, 4, 3, 4, 2],
    ['33MHz PCI Limit', 85000, 7, 1, 6, 4],
    ['SATA150 Limit', 105000, 8, 2, 7, 3],
    ['SATA300 Limit', 620000, 38, 1, 30, 2],
  ]],
];

/* Where a value is on the bar, in columns. The bar has a little room at both ends. */
export const place = (v, end, columns) => (4 + Math.min(v / end, 1) * 350) / 358 * columns;
/* The scale for a value: SPEEDSYS changes at 335 of its 350 dots. Beyond the last one the bar is full. */
export function scale(sets, v) {
  const [end, marks] = sets.find(([e]) => v < e * 335 / 350) || sets.at(-1);
  return { end, marks };
}
/* A label and its value in words */
export const says = m => `${m.name}: ${m.value}${/ Limit$/.test(m.name) ? ' (an estimate)' : ''}`;
/* The labels for one of the two sizes: text, value, place of the line, column, row */
export const labels = ({ end, marks }, { columns, lanes }) => marks.map(([name, value, x, row, nx, nrow]) => lanes === 2
  ? { name, value, at: place(value, end, columns), x, row } : { name: name.replace(/\(.*/, ''), value, at: place(value, end, columns), x: nx, row: nrow });
