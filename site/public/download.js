/* The program that the home page offers: SPEEDSYS.EXE beside this file, a copy of ../bin/SPEEDSYS.EXE. With a new copy,
 * change the version and the date here, too; the tests compare the version and the size */
export const PROGRAM = { file: '/SPEEDSYS.EXE', version: '5.00', date: 'January 2, 2027', kb: 307 };
export const NEEDS = 'For a 386 or later with VGA and DOS, started without EMM386 or Windows. It is one file and fits on a floppy.';
const AT = 'https://github.com/RetroStorage/speedsys/blob/main/';
export const ABOUT = [['What is new', `${AT}CHANGES.md`], ['Help', `${AT}download.md`], ['Source (GNU GPL)', 'https://github.com/RetroStorage/speedsys']];
