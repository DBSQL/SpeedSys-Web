/* The forms for a name and a password, on /login and /me. They are made here and not by
 * the server, so that a password can't be sent without this script. */
import { el } from './chart.js';
import { SHORTEST, cleanName, keyOf } from './name.js';

const place = document.getElementById('password'), to = place.dataset.to || '/me', mine = place.dataset.name;
const RULE = `At least ${SHORTEST} characters. Several words are fine.`;
const KINDS = {
  in: { title: 'Log in', fields: ['name', 'password'], text: '' },
  new: { title: 'Create a login', fields: ['name', 'fresh'], text: 'Your name is public and shown with your results. It can not be changed.' },
  reset: { title: 'Set a new password', fields: ['name', 'code', 'fresh'], text: 'You need the recovery code you got when you created the login. Without it nobody can bring the login back.' },
  change: { title: 'Change the password', fields: ['password', 'fresh'], text: 'This logs you out everywhere else and gives you a new recovery code.' },
};
const FIELDS = {
  name: ['Name', { type: 'text', autocomplete: 'username', maxLength: 30, spellcheck: false, autocapitalize: 'none' }],
  password: [mine ? 'Password now' : 'Password', { type: 'password', autocomplete: 'current-password' }],
  code: ['Recovery code', { type: 'text', autocomplete: 'off', spellcheck: false }],
  fresh: [`New password. ${RULE}`, { type: 'password', autocomplete: 'new-password', minLength: SHORTEST }],
};

function show(kind, name = '') {
  const k = KINDS[kind], box = {}, bad = el('p', { role: 'alert', className: 't-yellow' }), button = el('button', { type: 'submit' }, k.title);
  const rows = k.fields.map(f => {
    const [label, props] = FIELDS[f];
    box[f] = el('input', { id: `p-${f}`, required: true, ...props });
    return el('p', { className: 'field' }, el('label', { htmlFor: `p-${f}` }, label), box[f]);
  });
  if (box.name) box.name.value = name;
  const other = Object.keys(KINDS).filter(o => !mine && o !== kind && o !== 'change').map(o => {
    const b = el('button', { type: 'button', className: 'quiet' }, { in: 'I have a login', new: 'Create a login', reset: 'I lost my password' }[o]);
    b.onclick = () => show(o, box.name.value);
    return b;
  });
  const form = el('form', { method: 'post' }, k.text && el('p', {}, k.text), rows, bad, el('div', { className: 'ask' }, button, other));
  form.onsubmit = async e => {
    e.preventDefault(); bad.textContent = '';
    const n = cleanName(mine || box.name.value);
    if (!n) { bad.textContent = 'This name does not work. Use letters, digits, spaces, dots, hyphens or underscores.'; return; }
    button.disabled = true; button.textContent = 'Please wait...';
    try {
      const [key, fresh] = await Promise.all([box.password, box.fresh].map(b => b && keyOf(n.name, b.value)));
      const res = await fetch('/login/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ do: kind, name: n.name, key, fresh, code: box.code && box.code.value }) }), a = await res.json();
      if (!res.ok) throw new Error(a.error);
      if (a.code) keep(a.code); else location.href = to;
    } catch (x) { bad.textContent = x instanceof TypeError ? 'The server can not be reached.' : x.message; button.disabled = false; button.textContent = k.title; }
  };
  place.replaceChildren(form);
}

/* The only time the recovery code can be seen */
function keep(code) {
  const copy = el('button', { type: 'button' }, 'Copy it');
  copy.onclick = async () => { try { await navigator.clipboard.writeText(code); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select it and copy it'; } };
  place.replaceChildren(el('h3', {}, 'Keep this recovery code'), el('p', {}, 'If you lose your password, only this code gets you back in. It is shown only now.'),
    el('p', { className: 'code' }, code), el('div', { className: 'ask' }, copy, el('a', { className: 'button', href: to }, 'I have saved it')));
}
show(mine ? 'change' : 'in');
