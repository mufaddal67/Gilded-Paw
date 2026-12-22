# The Gilded Paw — Card Room

A play-money card room in the browser: blackjack, three-handed Texas Hold'em
and five-card draw against a computer, or against friends at server-dealt
online blackjack and heads-up poker tables. Vanilla JS + Vite, a small
serverless API for accounts and online play, no purchases. Deploys to Vercel
straight from this repo.

![The lobby](docs/screenshot.png)

## Run it

```sh
bun install
bun run dev      # http://127.0.0.1:5173 — the tables
bun run dev:api  # http://127.0.0.1:8788 — accounts, friends, online tables
bun run build    # dist/
bun run preview  # production build, needed to exercise the PWA
bun test         # rules, payouts and the online room, no browser needed
```

`bun run dev` alone is enough for solo play; the online screens stay offline
until the API is running too.

## Install it

The room is a Progressive Web App: `public/manifest.webmanifest` (name **The
Gilded Paw · Card Room**, short name **Gilded Paw**), PNG icons at 192, 512 and
a maskable 512, an Apple touch icon, and a hand-written service worker in
`public/sw.js`. Installed, it opens full screen with the felt and the chip cage
working offline.

A slim **Keep the room in your pocket** card sits at the top of the lobby on a
phone that can install. **Add to Home Screen** opens Chrome's own install
dialog. Safari has no install event, so the button reads **How to add** and the
same button opens a short sheet: Share, then Add to Home Screen, then Add.
**Not now** hides the card for 14 days, the same box as the browser's own
dismissal. The footer keeps an **Add to Home Screen** link so there is always a
way back, and the card never shows inside an installed app.

The icon art is `docs/app-icon.svg` (gold spade on plum, spade inside the 80%
safe circle). Rasterise a size with headless Chrome, for example
`--window-size=512,512 --screenshot=public/icons/icon-512.png`.

The service worker only registers in production builds, so `bun run dev` never
caches HMR modules. To test installability and offline mode locally, run
`bun run build && bun run preview` and open the printed 127.0.0.1 address.

Offline, the app shell and the game bundle come from the cache; the Google
Fonts import falls back to the local serif/sans stack, so the type shifts
slightly while you are disconnected.

## The games

- **Blackjack** — six-deck shoe reshuffled at 75% penetration, dealer stands on
  all 17s, blackjack 3:2, insurance 2:1, double after split, up to four hands.
  A basic-strategy readout for these exact rules sits under every hand.
- **Texas Hold'em** — three seats heads-up at home and five at the online
  tables, 10/20 blinds, rotating button, all-ins, side pots, uncalled-bet
  returns, split pots with the odd chip to the first winner left of the button.
  The bots simulate the remaining board to estimate equity, then compare it
  with the pot odds.
- **Five-card draw** — 20-chip ante, a betting round, one draw, then a final
  betting round. The computer keeps pat hands, draws to pairs and four-flushes,
  and bluffs occasionally.
- **Table talk** — Baroness Vega, Otto Otter, Rusty Fox and Vesper the house
  cat each have their own voice. Lines pop up in speech bubbles over the bots
  when a hand ends: gloating when they take your chips, sulking when you take
  theirs, with extra lines for big pots, folds, naturals, busts and
  three-in-a-row streaks. At the Hold'em table Vega and Otto also tease each
  other after a pot between them and chat between hands.

## Chips

Tap the chip counter in the header (or the daily-drop button on the lobby) to
open the **chip cage**:

- a seven-day calendar — one claim a day, day seven pays 1,000, and a missed
  day starts the streak over;
- a rewarded ad for 500 chips, five times a day, served through Google AdSense's
  Ad Placement API once Google enables it (`src/lib/adsense.js`);
- a house tick when a stack is under 100 chips and the calendar is spent.

The rewarded card in the cage always shows, even before the publisher is set;
its button waits for Google to enable ad breaks. The game screens load no ad
code by default (AdSense rejected ads on screens without publisher content), so
the cage and lobby display units appear only when `VITE_ADSENSE_APP_ADS=on` is
set as well as `VITE_ADSENSE_CLIENT` and the slot ids — see
[docs/ADSENSE.md](docs/ADSENSE.md); the static guides and About page carry the
AdSense script instead. Without them those spaces are left out entirely; there
is no placeholder ad in the production build. `/ads.txt` is generated from
`server/adstxt.js` on every build, so a deploy cannot drop it.

Chips are stored per player name in the browser — no login, no email. The
smallest chip is 5, and every bet is built from 500 / 100 / 25 / 5.

## Online play

The online room is a handful of JSON endpoints in `server/`, served by the
Cloudflare Worker in `worker/index.js` and stored in SQLite.

- **Accounts** — a login (3–18 letters, digits, `.`, `-`, `_`) and a password of
  at least 8 characters. No email. Passwords are PBKDF2-SHA-256 hashes with
  per-user salts; sessions are random tokens in `HttpOnly`, `SameSite=Lax`
  cookies.
- **Passwords** — change yours from the account screen with your current
  password; every other device is signed out. There is no email, so each
  account gets a one-time **recovery code** (`ABCD-EFGH-JKLM-NPQR`) when it is
  made. **Forgot your password?** on the sign-in screen takes your username,
  that code and a new password, then hands you a fresh code. Accounts made
  before codes existed get theirs in a one-time pop-up the next time they sign
  in. You can make a new
  code from the account screen at any time, and the `mufaddal` keeper account
  can issue one for a player who lost both.
- **Friends** — add someone by their login; it becomes a friendship when they
  accept. The friends screen also shows requests, pending invites and who is
  online.
- **Invites** — invite a friend from the friends screen or from the table. Each
  table has a short code, so anyone you send it to can join too.
- **Online blackjack** — the server owns the shoe, the bets and the payouts.
  Hit, stand, double down on any first two cards, and split pairs up to four
  hands (double after split, split aces take one card each). Up to four seats,
  dealer stands on all 17s and peeks for blackjack, naturals pay 3:2.
  Insurance stays at the single-player table for now. Every seat shows its chip stack, your balance and a bet you
  can build from real chip denominations.
- **Online Hold'em** — up to five seats, no-limit, blinds 10/20, four betting
  rounds, all-ins and side pots, button alternates each hand. Friends take the
  chairs first; the house fills any empty seat, so one player can start a game
  and more friends can join later.
- **Online five-card draw** — heads-up: ante 20, one draw each (tap the cards
  to trade), then two betting rounds.
- **Hidden cards** — poker hole cards never leave the server until a showdown,
  except a folded hand, which is always shown.
- **Table chat** — every online table has a chat panel beside the felt. Only the
  players seated at that table can read or post; messages are plain text, capped
  at 240 characters, one at a time, and they disappear with the table.
- **Named tables** — a table is called after its host, as in *mufaddal's table*,
  in the room and in the online menu. The short code stays in the header and the
  invite box, because that is what a friend types to join.
- **Turn alert** — when the table waits on you, a short two-note bell plays and
  the browser tab reads *Your turn · Table CODE* until you act, so looking away
  does not cost you chips to the 45-second clock.
- **Lost connection** — a failed table read keeps the last felt on screen, says
  *Lost the table. Retrying…* and waits up to 8 seconds between tries, so a
  phone that drops off the network recovers by itself.

## Full screen

Every table has a **Full screen** button next to *Leave table*. The header and
footer step aside, the felt fills the window on both phone and desktop, and the
betting controls dock along the bottom so you choose your action from the table
itself. On the online tables the chat moves to the top-right corner as a
see-through bubble: tap it to open, or leave it folded and it comes to full ink
with an unread count when someone talks. The bubble closes on Escape or a tap on
the felt, and it stays above the on-screen keyboard while you type. **Invite**
beside *Leave table* opens the friend list as a sheet, because full screen hides
the side panels. Press the button again to come back to the room. The choice is
remembered, so the next table, and a reload of this one, open the same way.

A phone held sideways is short: the betting controls stay docked at the bottom,
the felt scrolls inside the space that is left, and the seats move into a row
around the board so no chair is cut off.

An online table keeps its address (`#table/<id>`), so a reload comes back to the
same table instead of the lobby, and the link can be shared with a friend who
already sits there. If the table is full or gone, the screen says so and offers
**Online tables**.

When you sign in, the browser stack and your online chips are the same pool:
1,000 to start, stored on the server, shared by the bot tables and the online
room. The chip cage tops up that shared stack.

Local development runs the same API on `bun:sqlite`:

```sh
bun run dev:api  # API on 127.0.0.1:8788, database in server/.data/ (gitignored)
bun run dev      # Vite on 127.0.0.1:5173, proxying /api to the API
```

The site itself is static; the API needs a SQLite database. Without one the
online screens report the room as offline and every single-player table keeps
working. See [Deploy on Vercel](#deploy-on-vercel).

## Deploy on Vercel

Vercel builds the site with Vite into `dist/` and runs `api/[...route].js` as a
Node function for `/api/*`, so the repo deploys as it is: no build command to
change, no migration to run — the function creates its tables on first use.

The online room needs a hosted SQLite, so it is set up with **Turso** (libSQL).
The code reads two environment variables, `TURSO_DATABASE_URL` and
`TURSO_AUTH_TOKEN`.

1. On GitHub open your repo, then in Vercel choose **Add New… → Project** and
   **Import** it. Vercel detects Vite; leave Build Command, Output Directory
   (`dist`) and Install Command (`bun install`, read from `bun.lock`) alone.
2. Add the database: in the project open **Storage** (or **Marketplace**),
   choose **Turso**, create a free database and connect it to this project.
   That writes both environment variables for Production and Preview.
3. **Deploy**. The build takes about a minute.
4. Open the deployment URL, create an account and start a table.

No Turso yet? The first deploy still works: the tables, the bots and the chip
cage are a plain static site, and only the online screens report the room as
offline (the API answers `503`). Connect the database and redeploy to turn the
room on.

`vercel.json` pins the Vite preset, serves the service worker with
`Cache-Control: no-cache` so a deploy's update is picked up, gives the manifest
its content type and marks `/api/*` as `no-store`. It also rewrites every
`/api/*` path into that one function: outside Next.js, Vercel's `api/`
directory only routes a single path segment, so without the rewrite
`/api/auth/login` and `/api/tables/:id/bet` are answered by the edge's 404 page
before the function ever runs.

Any Node 20+ host works the same way: `server/app.js` speaks `Request` /
`Response`, and `server/vercel.js` shows the five lines of bridging a Node
`(req, res)` handler needs.

## What is not here yet

- Online blackjack insurance (single-player only).
- Profile pictures; the room has logins, not profiles.

`CHANGELOG.md` lists what each update changed.

## Source map

`ARCHITECTURE.md` describes the file layout, the screen contract, the online
API and how to add a fourth table (it is one entry in `src/games.js` plus a
mount function).

## The maths

- `src/lib/evaluator.js` — five-card ranking by category and all five
  tiebreakers, plus best-five-of-seven selection.
- `src/lib/equity.js` — Monte Carlo equity against unknown hands.
- `src/lib/blackjack.js` — shoe, hand values with soft aces, splits, doubles,
  insurance and exact payouts.
- `src/lib/holdem.js` / `src/lib/draw.js` — betting rounds, all-ins, pot
  construction and settlement.
- Shuffling uses `crypto.getRandomValues` with rejection sampling.

## Build

```sh
bun run build      # dist/
```

The build in `dist/` is plain static files, so any static host will serve the
tables and the bots. `vercel.json` plus `api/[...route].js` are the Vercel
deployment described above. `deploy.json` and `worker/index.js` are only used by
Freebuff Sites: the Worker serves the build from an `ASSETS` binding, routes
`/api` to the same room through a D1 `DB` binding, and answers `503` without
one.

One caveat if you host on GitHub Pages: a project site lives under
`/<repo>/`, and Vite writes absolute `/assets/...` paths, so add a
`vite.config.js` with `base: '/<repo>/'` first (or host it at a domain root).

## License

MIT — see [LICENSE](LICENSE).
