/* Puts the pages and the decoder into dist/. The decoder stays in ../web, where
 * tools/tokens.pl updates it, so every build takes the current one. */
import { cpSync, copyFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = p => fileURLToPath(new URL(p, import.meta.url));
rmSync(at('dist'), { recursive: true, force: true });
cpSync(at('public'), at('dist'), { recursive: true });
copyFileSync(at('../web/speedsys-code.js'), at('dist/speedsys-code.js'));
