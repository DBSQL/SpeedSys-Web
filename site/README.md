# The website for SPEEDSYS results (dbcc.net)

It takes results from SPEEDSYS in four ways and shows each one on a page that looks
like SPEEDSYS's screen.

| How | What happens |
|---|---|
| `Q`, the QR code | A phone opens `https://dbcc.net/#CODE`. The browser decodes it; the server never sees it. Submit saves it. |
| `W`, over the network | `GET /?CODE HTTP/1.0`, plain HTTP. The server checks and saves it, and answers 200. |
| `R`, the text report | From 4.78 or newer. The browser reads the .TXT file and shows it. Submit saves it. See below. |
| The picture of the screen | The .PCX file, or an exact copy as PNG. The browser reads the values from it. See below. |

Opening `/?CODE` with a browser only shows the result, with the Submit button.
Each saved result has a page at `/r/ID`. The ID comes from the code, so the same
code sent twice is one result.

After saving, the page asks for a name. `/u/NAME` lists everything sent under it, and
the start page can look a name up. The first name stays; only the admin page can remove it.

## Text reports

`public/report.js` reads them, in the browser and again on the server.

- With a line `Result code:` near the end, followed by the code in lines of at most 75 characters and
  an empty line: only the code counts, so the report is the same result as the QR code. If the code is damaged, the report is refused.
- Without it, nobody can tell if the values were changed. The result is marked so, and the lists say
  "Report, not verified". It has no drive graph, as a report has no values for it. The memory
  graph is a simple one: a step for each cache level and the memory, equally wide (`steps` in `public/text.js`).

Of a report without a code only the lines known to `report.js` are saved. Serial numbers (drive, memory, processor),
the computer's and the user's name, comments and the date never leave the browser. Old browsers send the whole
file, and the server drops the rest. The layout was checked with reports from 4.78 and 4.80.

A bus clock that was not found has no line, also in older reports that say so. `~` before the PCI or AGP clock means it was
worked out from the other one. The speeds of writing to video memory are `r.video`, as in a code; the video card's name is `r.videoCard`.

## Pictures of the screen

`public/pcx.js` reads them, only in newer browsers, and only the values are sent. SPEEDSYS draws every letter from the
same 6 x 8 dots, so letters are compared dot for dot. A value that a curve covers is left out, never guessed. What was read
becomes a text report with the line `Picture : screen`, and goes on like one. The lists say "Picture, not verified".

- A picture only shows the averages of the memory test. With MMX these are of the MMX test, so they are shown but not compared.
- The curves are followed by their colours. A drive's curve is only kept if its average is the printed one within 7%.
  Of 336 pictures 181 gave a curve for reading; in the others it is hidden behind another curve or the text.
- Pictures saved before the tests ran have no results and are refused, as are photos, JPEGs and other sizes than 640 x 480.
- A picture and a text report of the same test are two results.
- A picture shows Windows, but not V86 mode, so such a result has no mark for it.

Checked with 370 pictures from 4.78 to 4.80 beta 1 that have a text report beside them.

## The displays of a result

- **Screen**: SPEEDSYS's graphics screen, 640 x 480, drawn as SVG (`public/screen.js`).
- **Report**: the text report as DOS shows it (`public/text.js`), made from the code. What a code doesn't have,
  like the test's date or the names of PCI devices, is left out.
- **Compare**: where each number is among similar ones of the newest 2,000 results, and the averages of the same processor, chipset,
  drive and controller in them (`public/compare.js`). For the processor and the memory, similar is the same generation with half to
  twice the clock; for the drive, flash or a hard disk with a quarter to four times the size (`LIKE` in `src/search.js`). Works before submitting too, and saves nothing.
- **Phone**: the easy one with one column. Only offered on small screens, where it comes first.

Old browsers get the simple page.

## Pictures

`/r/ID.png` is the graphics screen, dot for dot with SPEEDSYS's own letters; `/r/ID-small.png` is a banner of 468 x 60. The result's
page has the codes to post them on message boards ("Post it on a message board"), and links to a result show the large
one in chats that make previews. `src/picture.js` draws them for each request; browsers keep them for an hour.

## Search and charts

`/search` finds results by processor, chipset, drive controller, drive, mainboard, video card or any words, and shows
the newest 100, or the 100 fastest when sorted by a number (`FOUND` in `src/search.js`);
`view=vga` is the second screen, with the video card, its memory and the speeds of writing to it in place of the storage;
the numbers have the decimal and thousands separators of the browser's language; `/charts` shows the averages. Neither page needs JavaScript. They use the table `facts`, which `src/search.js` fills from the
codes, also for results saved before; add 1 to its `VERSION` when `factsOf()` or a list of names changes. Tests under Windows or in V86 mode
are found, but not compared with. A code says which PCI device the boot drive is on, and `public/controllers.js` has its name. Codes of 4.80 beta 1 from before
2026-12-29 18:22 don't; for them the search has a controller only if the drive is IDE and the board has one IDE controller. The others
are still found by "Any words".

Where SPEEDSYS got a processor's clock wrong, `mhz` in `results` has the right one. It is set by hand, here for 3000 MHz, and the
result says "corrected"; its code stays as it was sent:

    UPDATE results SET mhz = 3000, cpu = 'INTEL CORE2 DUO E8400 3000 MHz' WHERE id = '...'; UPDATE facts SET version = 0 WHERE id = '...';

"Estimated Transfer" in the search is for IDE drives only (`transfer()` in `public/text.js`): `PIO` on an ISA or VL-bus controller, which
is assumed and not measured; on PCI the slowest UDMA mode that allows the fastest measured read. Up to 16.7 MB/s it can be PIO
or DMA, and it is left blank, as for SATA, SCSI and tests under Windows. It is not what the drive says it is set to.

## Links to The Retro Web

The owner of a result, who has to be logged in, can link its mainboard, chipset, storage controller, drive and video card to
their pages on theretroweb.com. "Find it" opens a web search for the part, as that site's own search can't be filled in
from outside. Links that other results have for a part of the same or a similar name are offered, at most three, with the reason
(`alike()` in `public/links.js`); a mainboard without a name gets those of the same chipset and BIOS date.
Only the path of an address is kept, in the table `links`; the site never reads anything from The Retro Web. The name
in the address of a mainboard is shown where the PC didn't tell it, as "says the submitter", and the search finds it.
The address of a page, pasted into the search, finds all results with a link to it.
A storage controller or video card can be set to "Integrated" in place of a link.
The admin page can remove the links of a result. The rules are in `public/links.js`, the database part in `src/links.js`.

## Emulators and virtual machines

A result can have a tag, on its page, in the lists, the search and the pictures:

| Tag | Why |
|---|---|
| Emulated (86Box) | The machine showed it: `r.emulator` of the decoder, or the line `Emulator` of a text report |
| Possibly emulated | Only a guess from the memory timing |
| Emulated, says the submitter | The box "This ran in an emulator or virtual machine" at submitting, which is only there for possibly emulated results. The owner of such a result can add it by submitting the same code again; only the admin page can remove it. For others with the same code the box does nothing |
| Emulated | Marked on the admin page |

What the machine showed goes before what the sender says, and the sender before a guess. The admin page overrules all: "Mark as emulated",
"No emulator tag" for a wrong guess, "Tag as found" to undo either. `public/emulator.js` has these rules, and `UNMARKED` in
`src/search.js` the same for the database.

Tagged results stay visible and can be found; the search can leave them out or show only them. Charts and comparisons leave them out
unless asked to include them. An emulated result is compared with the untagged ones. **No tag is no proof of a real PC**, so no page says so.

Saved results get their tags too, without being sent again, because the decoder works it out from old codes as well. A picture can show
an old tag for an hour.

## Names and logins

| Who gives a name | What happens |
|---|---|
| Logged in | New results get the login's name at once. Only this login can use the name. |
| Without a login, over HTTPS | The name is public, marked "not confirmed". A name that belongs to a login is refused. |
| Without a login, over plain HTTP | The name is private. Only the admin page shows it, and nobody else can name the result. |

The owner can delete a result on its page or under "My results". That only hides it (`hidden` is 2): the admin page says "deleted by
its owner", and can show it again or delete it for good.

People log in only over HTTPS: with a name and a password, or with Google, Microsoft, Apple or GitHub.
Of those the site keeps their number for the account, the name chosen here (once), and a SHA-256 of the
cookie. No e-mail address and no real name. A login lasts 90 days. A password and, say, a
Google account are two different logins, and can't be joined.

**Passwords.** The browser makes a key from the password with 600,000 rounds of PBKDF2 (`keyOf()` in `public/name.js`,
which must never change), because a Worker has too little time for that. The server saves a SHA-256 of it with a salt, never
the password. There is no e-mail address to send a new password to, so everybody gets a
**recovery code** once; it sets a new password and is replaced each time. Without both, the login is lost: the admin
page can only delete it, which frees the name. 10 tries a minute for each name and each address, 200 new logins a day.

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
| `src/login.js` | Logins: passwords, Google, Microsoft, Apple, GitHub, cookies, names of accounts |
| `src/common.js` | What the others share |
| `src/search.js` | Search, charts, comparing |
| `public/controllers.js` | Names of PCI disk controllers, made by `tools/controllers.mjs` |
| `public/cards.js` | Names of PCI video cards, made by `tools/cards.mjs` |
| `src/picture.js` | The PNG pictures |
| `public/font.js` | SPEEDSYS's letters, made by `tools/font.mjs` |
| `src/admin.js` | The page to hide and delete results, remove names, set emulator tags, and see IP addresses and browsers |
| `src/schema.sql` | The database |
| `src/emulator.sql` | The columns for emulators, for a database from before 2026-12-30; to run once |
| `src/similar.sql` | The columns that tell what is similar, for a database from before the comparison used them; to run once |
| `src/names.js`, `src/pci-names.js`, `src/pci-storage.js` | Names for video cards and disk controllers that SPEEDSYS only knows by PCI numbers; the lists are made by `tools/pci-names.mjs` from [pci.ids](https://pci-ids.ucw.cz/) |
| `src/pci-storage.sql` | The table for the names of disk controllers; to run once |
| `src/fsb.sql` | The column for the front side bus; to run once |
| `src/pci-names.sql` | The table for these names, and some indexes; to run once |
| `src/vga.sql` | The columns for the search with VGA; to run once |
| `src/clock.sql` | The column for a corrected clock; to run once |
| `src/bus.sql` | The columns with the bus clock and the estimated transfer that the search shows; to run once |
| `src/links.sql`, `src/links.js`, `public/links.js` | Links to The Retro Web: the table for a database from before them (to run once), the server part, the rules |
| `public/emulator.js` | The rules for the emulator tag |
| `public/` | For newer browsers: `view.js` says what a result page contains (also for `plain.js`), `result.js` shows it, `chart.js` draws the graphs and bars, `marks.js` has the processors and drives at the bars (those of a "Limit" are estimates, not measurements), `report.js` reads text reports, `pcx.js` pictures, `password.js` has the password forms, `name.js` checks names |
| `build.mjs` | Copies `public/` and `../web/speedsys-code.js` to `dist/` |
| `local.mjs`, `start.cmd` | Runs it all here, in place of Cloudflare |
| `wrangler.jsonc` | Cloudflare's settings |
| `test/codes/` | Real codes from emulated machines |
| `test/pictures/` | Pictures of the screen: a hard disk and a memory card with 4.78, an emulated drive and memory test with 4.80, and one run of 4.80 with code format 2 as picture and text report |
| `test/encode.mjs` | Makes codes with everything the real ones lack, and a text report |

The decoder is not kept here. **Deploy the site again whenever `nasm/tokens.txt` or the
format changes, before the new SPEEDSYS is given out**; an older site refuses
codes with names it doesn't know.

The home page offers `public/SPEEDSYS.EXE`, a copy of `bin/SPEEDSYS.EXE`. For a new build copy it again, and change the version and
the date in `public/download.js`. Its source must be public first (GNU GPL).

## Putting it on Cloudflare

Done on 2026-12-29. After a change: the tests, then `npx wrangler deploy`; if `src/schema.sql` got a new table, first the
`d1 execute` line below again, which leaves the existing tables alone. New columns need their own file, once and
**before** the deploy; the old Worker goes on working with them:

    npx wrangler d1 execute speedsys --remote --file src/emulator.sql
    npx wrangler d1 execute speedsys --remote --file src/similar.sql
    npx wrangler d1 execute speedsys --remote --file src/bus.sql
    npx wrangler d1 execute speedsys --remote --file src/clock.sql
    npx wrangler d1 execute speedsys --remote --file src/vga.sql
    npx wrangler d1 execute speedsys --remote --file src/pci-names.sql
    npx wrangler d1 execute speedsys --remote --file src/fsb.sql
    npx wrangler d1 execute speedsys --remote --file src/pci-storage.sql
    npx wrangler d1 execute speedsys --remote --file src/links.sql

It needs a free Cloudflare account and Node.js. A portable Node.js is in `node/` (not in git); in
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

Passwords need no settings. Each provider is offered as soon as all its secrets are set. `ID` and `SECRET` are what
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

- **Microsoft**: in the Entra admin center, App registrations, New registration. Accounts: any Entra ID tenant and
  personal Microsoft accounts. Platform Web, redirect URI `https://dbcc.net/login/microsoft/done`. Then make a client secret
  under Certificates & secrets and copy its value. It expires, and then logins stop until there is a new one.

      npx wrangler secret put MICROSOFT_ID
      npx wrangler secret put MICROSOFT_SECRET

- **Apple**: needs a paid Apple developer membership. Make an App ID with Sign in with Apple, a Services ID with
  the domain `dbcc.net` and the return URL `https://dbcc.net/login/apple/done`, and a key for Sign in with Apple. `APPLE_ID` is the
  Services ID, `APPLE_KEY` the whole contents of the .p8 file.

      npx wrangler secret put APPLE_ID
      npx wrangler secret put APPLE_TEAM
      npx wrangler secret put APPLE_KEY_ID
      npx wrangler secret put APPLE_KEY

None was tested with the real providers, only with stand-ins in the tests.

`run_worker_first` in `wrangler.jsonc` must stay on. Without it the Worker does not see
every request, and it makes all the pages and saves what `W` sends.

## Limits and safety

- A code must have a valid CRC and decode completely. The CRC only finds damage:
  anyone can make up results, so use the admin page to remove them. **Hide** keeps the code,
  and sending it again does not bring it back. Deleting is only possible after hiding.
- 2,500 characters a code, 64 KB a report, 20 results a minute from one address, 500 new ones a day
  from everybody.
- The IP address and browser of the first sender are saved with a result (the browser is
  `SPEEDSYS/4.80` for `W`). Only the admin page shows them, and the site says that they are saved.
  They stay until the result is deleted.
- Texts from a code are only ever set as text, and the pages allow no scripts from
  elsewhere.
- The admin page works only over HTTPS, or on this PC.

## For later

- Comparing two results side by side.
- With `W`, SPEEDSYS could show a short code to claim the result with. That would be real proof
  of whose it is.
