/* Was it an emulator or a virtual machine? Three may say so: the decoder (r.emulator, from what
 * the machine shows), the sender (said), and the admin page (ruling: 1 yes, 0 no, null nothing), which
 * overrules both. When nobody says so there is no tag, and no page may call that a real PC. */
export const ASK_EMULATED = 'This ran in an emulator or virtual machine';
/* Before submitting, only the sender of a possibly emulated result is asked: otherwise the answer is known, or not in doubt */
export const suspected = r => Boolean(r.emulator) && !r.emulator.certain;

/* The result as it is shown: with r.emulator null or { name, certain, by }, by: 'sender', 'admin' or nothing */
export function judged(r, { said, ruling, mhz, card, names } = {}) {
  if (card) r.card = card;   /* the name for a video card with only PCI numbers */
  if (names) r.names = names;   /* the same for disk controllers, by number */
  /* A clock that was corrected by hand. The multiplier came from the wrong one */
  if (mhz) { r.cpu.mhz = mhz; r.cpu.multiplier = null; r.cpu.corrected = true; }
  const found = r.emulator || null, sure = found && found.certain;
  r.emulator = ruling === 0 ? null : sure ? found : ruling === 1 ? { name: null, certain: true, by: 'admin' } : said ? { name: null, certain: true, by: 'sender' } : found;
  return r;
}
export const tag = e => !e ? '' : !e.certain ? 'Possibly emulated' : e.name ? `Emulated (${e.name})` : e.by === 'sender' ? 'Emulated, says the submitter' : 'Emulated';
/* The value of the line "Emulator", as SPEEDSYS writes it where it knows */
export const line = e => !e ? '' : !e.certain ? 'possible (timing)' : e.name || (e.by === 'sender' ? 'yes, says the submitter' : 'yes');

/* What a text report says itself, "86Box" or "possible ...", or else what find() makes of its values */
export const inReport = (r, says, find) => says ? /^possib/i.test(says) ? { name: null, certain: false } : { name: says.slice(0, 40), certain: true } : find ? find(r) : null;
