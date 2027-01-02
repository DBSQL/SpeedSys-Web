/* The releases of SPEEDSYS 5.00, newest first, one for each day with a new bin/SPEEDSYS.EXE; from the public change list
 * and its history. With a new copy of the program, add it at the top */
export const RELEASES = [
  ['2027-01-02', [
    'ISA and VL-bus video cards are named from their video BIOS',
    'The video memory size is rounded up to a power of 2, because some BIOSes say 768 KB for a card with 1 MB',
    'The raw data speeds of a drive are labelled Raw 16-bit PIO and Raw 32-bit PIO']],
  ['2027-01-01', [
    'New option DEBUG: shows a code before each step, on the screen and on port 80h, to find out where a system hangs']],
  ['2026-12-31', [
    'Controllers are labelled by kind: IDE, SATA, SCSI or Other HBA. ISA Plug and Play cards get the name they give themselves',
    'EISA boards: shows the mainboard\'s ID, and leaves out the chipset and VL-bus checks that could write to a card\'s registers',
    'Core 2: no longer taken for a Pentium III, which gave an E8400 700 MHz, and its L2 cache size is right',
    'Memory and cache speeds from 42 GB/s on no longer wrap round to a wrong small number',
    'The processor bar goes up to 22,400, with marks from a Pentium 4 2800 to a Core i7-4790K',
    'The drive bar goes up to 1,000,000, with the estimated limits of UDMA33, UDMA66, 33 MHz PCI, SATA150 and SATA300',
    'Long processor names stay in their box']],
  ['2026-12-30', [
    'First release of 5.00. The changes are those since 4.80 beta 1',
    'The left side of the screen is five boxes: processor, mainboard, video, storage and ROMs. Each drive is listed under its controller, and option ROMs have names',
    'The memory test is optional and comes after the memory graph. It has a live map and lists memory that is slow or not cached',
    'Estimated PCI and AGP bus clocks beside ISA, and the write speed of video memory in mode 13h, Mode X and VESA mode 101h',
    'AGP 3.0 cards show the right speeds (4x and 8x)',
    'Emulators and virtual machines are named',
    'No seek tests for a drive that says it doesn\'t spin. Its raw speed is timed with real sector reads',
    'No longer freezes at "Reading MSRs" on a Cyrix 6x86MX or M II',
    'New option NC: leaves out all checks of Cyrix processor and chipset registers, if a board hangs on them',
    'An Athlon\'s multiplier is no longer read 8 too high',
    'A drive behind a BIOS that stops at 504 MB is no longer listed twice']],
];
/* The program that the home page offers: SPEEDSYS.EXE beside this file, a copy of ../bin/SPEEDSYS.EXE. With a new copy,
 * change the version here, too; the tests compare the version and the size */
export const PROGRAM = { file: '/SPEEDSYS.EXE', version: '5.00', date: RELEASES[0][0], kb: 307 };
const AT = 'https://github.com/RetroStorage/speedsys/blob/main/';
export const ABOUT = [['What is new', `${AT}CHANGES.md`], ['Help', `${AT}download.md`], ['Source (GNU GPL)', 'https://github.com/RetroStorage/speedsys']];
export const CHANGES = ABOUT[0][1];
