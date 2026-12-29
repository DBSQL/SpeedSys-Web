# The website for SPEEDSYS results (dbcc.net)

It takes results from SPEEDSYS in two ways and shows each one on a page that looks
like SPEEDSYS's screen.

| How | What happens |
|---|---|
| `Q`, the QR code | A phone opens `https://dbcc.net/#CODE`. The browser decodes it; the server never sees it. Submit saves it. |
| `W`, over the network | `GET /?CODE HTTP/1.0`, plain HTTP. The server checks and saves it, and answers 200. |

Opening `/?CODE` with a browser only shows the result, with the Submit button.
Each saved result has a page at `/r/ID`. The ID comes from the code, so the same
code sent twice is one result.

After saving, the page asks for a name. `/u/NAME` lists everything sent under it, and
the start page can look a name up. The first name stays; only the admin page can remove it.

## Names and logins

| Who gives a name | What happens |
|---|---|
| Logged in | New results get the login's name at once. Only this login can use the name. |
| Without a login, over HTTPS | The name is public, marked "not confirmed". A name that belongs to a login is refused. |
| Without a login, over plain HTTP | The name is private. Only the admin page shows it, and nobody else can name the result. |

People log in with Google or GitHub, only over HTTPS. The site keeps their number for the
account, the name chosen here (once), and a SHA-256 of the cookie. No e-mail address, no real name,
no password. A login lasts 90 days.

**Claiming** puts a saved result under one's login:

- A result without a name: whoever claims it first, as with names. Results sent with `W` start like this.
- One with a private name: the login must have the same name, or its owner types the name
  given then. That is all the proof there is, so a common name can be guessed.
- One with a public name: only a login with that name.

`/me` lists a login's results and offers those sent under the same name without one. Once
a login has a name, `/u/NAME` leaves out results that others sent under it.

On the admin page, "Remove the name" takes a result back from a login, and "Delete the login"
removes the account and frees its name. People can delete their own login on `/me`; their
results stay, without a name.

On this PC the login page offers a pretend login with three persons.

## Old browsers

The server sends every page as complete, simple HTML: tables, forms and colours as in HTML 3.2,
no script, only ASCII. That works over plain HTTP. Newer browsers load `result.js` as
a module, which old ones ignore, and it replaces the simple page with the
one that has graphs. Both take what they show from `public/view.js`.

Tested with requests like those of an old browser, and by looking at the pages without
script and style sheet; not with a real old browser. A QR code's address
(`#CODE`) needs the script; `/?CODE` and pasting the code don't.

## Running it on this PC

    site\start.cmd

Then open http://localhost:8080. It uses Node.js 24 or later, or without it the one
inside VS Code. The database is `site/data/results.db`. The admin page is `/admin`,
with any user name; the password is `ADMIN_PASSWORD` from the environment, or a
new one shown at each start.

To send from a real DOS PC in the same network, set `HOST=0.0.0.0` before
`start.cmd`, allow it in the Windows firewall, and on the DOS PC:

    SET SPEEDSYS=http://192.168.1.10:8080/?

The tests need nothing running and take about two seconds: `node test/test.mjs`,
or in PowerShell without Node.js:

    $env:ELECTRON_RUN_AS_NODE=1; & "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe" test\test.mjs | Out-Host

## Files

| File | Contents |
|---|---|
| `src/worker.js` | The server: both ways in, checks, limits |
| `src/plain.js` | The simple pages for old browsers |
| `src/login.js` | Logins: Google, GitHub, cookies, names of accounts |
| `src/common.js` | What the others share |
| `src/admin.js` | The page to hide and delete results, remove names, and see IP addresses and browsers |
| `src/schema.sql` | The database |
| `public/` | For newer browsers: `view.js` says what a result page contains (also for `plain.js`), `result.js` shows it, `chart.js` draws the graphs |
| `build.mjs` | Copies `public/` and `../web/speedsys-code.js` to `dist/` |
| `local.mjs`, `start.cmd` | Runs it all here, in place of Cloudflare |
| `wrangler.jsonc` | Cloudflare's settings |
| `test/codes/` | Real codes from emulated machines |
| `test/encode.mjs` | Makes codes with everything the real ones lack |

The decoder is not kept here. **Deploy the site again whenever `nasm/tokens.txt` or the
format changes, before the new SPEEDSYS is given out**; an older site refuses
codes with names it doesn't know.

## Putting it on Cloudflare

Not done yet. Tried in Cloudflare's local runtime (`npx wrangler dev`), over HTTP and HTTPS. It needs
a free Cloudflare account and Node.js. A portable Node.js is in `node/` (not in git); in
PowerShell, use it for this window, and get wrangler if `node_modules` is missing:

    $env:PATH = "$PWD\node;$env:PATH"
    npm install

1. Add dbcc.net to Cloudflare and set the name servers it gives you at the
   registrar. Delete the old A or CNAME records of the parking page.
2. In this folder:

       npx wrangler login
       npx wrangler d1 create speedsys
       (put the database_id it shows into wrangler.jsonc)
       npx wrangler d1 execute speedsys --remote --file src/schema.sql
       npx wrangler deploy
       npx wrangler secret put ADMIN_PASSWORD

   Use a long random password. The site works without logins, so those can come later.
3. In the Cloudflare settings of dbcc.net, for the `W` key:
   - **Always Use HTTPS: off**, and no HSTS. DOS can't use HTTPS or follow the redirect.
   - **Browser Integrity Check: off**, and Bot Fight Mode off. They can block
     programs that are not browsers.
4. Check what a DOS PC would get. This must say `200`, not `301` or `403`:

       curl.exe -i --http1.0 -A "SPEEDSYS/4.80" "http://dbcc.net/?CODE"

5. Open a saved result with `http://`: the text at the name box must say that the connection is not
   secure. If it doesn't, names sent over HTTP would become public: `secure()` in `src/admin.js` decides.

### Logins

Each provider is offered as soon as both its secrets are set. `ID` and `SECRET` are what
the provider shows after registering the site.

- **GitHub** (the simpler one): Settings, Developer settings, OAuth Apps, New OAuth App.
  Homepage `https://dbcc.net`, callback `https://dbcc.net/login/github/done`.

      npx wrangler secret put GITHUB_ID
      npx wrangler secret put GITHUB_SECRET

- **Google**: in the Google Cloud console, set up the consent screen for external users, then an OAuth client
  of the type Web application with the redirect URI `https://dbcc.net/login/google/done`. Publish the
  app, or else only listed test users can log in.

      npx wrangler secret put GOOGLE_ID
      npx wrangler secret put GOOGLE_SECRET

Not tested with the real Google and GitHub, only with stand-ins in the tests.

`run_worker_first` in `wrangler.jsonc` must stay on. Without it the Worker does not see
every request, and it makes all the pages and saves what `W` sends.

## Limits and safety

- A code must have a valid CRC and decode completely. The CRC only finds damage:
  anyone can make up results, so use the admin page to remove them. **Hide** keeps the code,
  and sending it again does not bring it back. Deleting is only possible after hiding.
- 2,500 characters a code, 20 results a minute from one address, 500 new ones a day
  from everybody.
- The IP address and browser of the first sender are saved with a result (the browser is
  `SPEEDSYS/4.80` for `W`). Only the admin page shows them, and the site says that they are saved.
  They stay until the result is deleted.
- Texts from a code are only ever set as text, and the pages allow no scripts from
  elsewhere.
- The admin page works only over HTTPS, or on this PC.

## For later

- A list with filters, and comparing two results. The codes hold everything, so
  results saved now will be in them.
- With `W`, SPEEDSYS could show a short code to claim the result with. That would be real proof
  of whose it is.
