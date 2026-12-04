# The Gilded Paw — Card Room

A play-money card room in the browser: blackjack, three-handed Texas Hold'em
and five-card draw against a computer, or against friends at a server-dealt
online blackjack table. Vanilla JS + Vite, a small Worker API for accounts and
online play, no purchases.

![The lobby](docs/screenshot.png)

## Run it

```sh
bun install
bun run dev      # http://127.0.0.1:5173 — the tables
bun run dev:api  # http://127.0.0.1:8788 — accounts, friends, online tables
bun run build    # dist/
bun run preview  # production build, needed to exercise the PWA
```

`bun run dev` alone is enough for solo play; the online screens stay offline
until the API is running too.

## Install it

The room is a Progressive Web App: `public/manifest.webmanifest`, PNG icons
(192, 512 and a padded maskable one), and a hand-written service worker in
`public/sw.js`. On a phone, open the built site and use **Add to Home Screen**
(Chrome offers an install button on its own; Safari uses Share → Add to Home
Screen). It then opens full-screen, with the felt and the chip cage working
with no connection at all.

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
- **Texas Hold'em** — three seats, 10/20 blinds, rotating button, all-ins, side
  pots, uncalled-bet returns, split pots with the odd chip to the first winner
  left of the button. The bots simulate the remaining board to estimate equity,
  then compare it with the pot odds.
- **Five-card draw** — 20-chip ante, one betting round, one draw, a second
  betting round. The computer keeps pat hands, draws to pairs and four-flushes,
  and bluffs occasionally.

## Chips

Tap the chip counter in the header (or the daily-drop button on the lobby) to
open the **chip cage**:

- a seven-day calendar — one claim a day, day seven pays 1,000, and a missed
  day starts the streak over;
- a rewarded ad for 500 chips, five times a day, routed through `src/lib/ads.js`
  so a native AdMob shell can serve the real thing;
- a house tick when a stack is under 100 chips and the calendar is spent.

Chips are stored per player name in the browser — no login, no email. The
smallest chip is 5, and every bet is built from 500 / 100 / 25 / 5.

## Online play

The online room is a handful of JSON endpoints in `server/`, served by the
Cloudflare Worker in `worker/index.js` and stored in SQLite.

- **Accounts** — a login (3–18 letters, digits, `.`, `-`, `_`) and a password of
  at least 8 characters. No email. Passwords are PBKDF2-SHA-256 hashes with
  per-user salts; sessions are random tokens in `HttpOnly`, `SameSite=Lax`
  cookies.
- **Friends** — add someone by their login; it becomes a friendship when they
  accept. The friends screen also shows requests, pending invites and who is
  online.
- **Invites** — invite a friend from the friends screen or from the table. Each
  table has a short code, so anyone you send it to can join too.
- **Online blackjack** — the server owns the shoe, the bets and the payouts.
  Hit or stand, one hand per seat, up to four seats, dealer stands on all 17s,
  naturals pay 3:2. Splits, doubles and insurance stay at the single-player
  tables for now.

Online chips are separate from the browser stack: 1,000 to start, stored on the
server, touched only by online tables. The chip cage still tops up the local
stack used by the bot tables.

Local development runs the same API on `bun:sqlite`:

```sh
bun run dev:api  # API on 127.0.0.1:8788, database in server/.data/ (gitignored)
bun run dev      # Vite on 127.0.0.1:5173, proxying /api to the API
```

To put it online, the site is still static but the API needs the Worker and a
D1 database bound as `DB` (Freebuff Sites: add a database, then deploy).
Without that binding the online screens report the room as offline and every
single-player table keeps working.

## What is not here yet

- Online Hold'em and online five-card draw — only blackjack is dealt online.
- Table chat between hands.
- Password reset and profile pictures; the room has logins, not profiles.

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
tables and the bots. `deploy.json` and `worker/index.js` are only used by
Freebuff Sites (they hand the build to an `ASSETS` binding and route `/api`
to the online room); on another host, the single-player app works without them
and online play needs the Worker plus a D1 `DB` binding.

One caveat if you host on GitHub Pages: a project site lives under
`/<repo>/`, and Vite writes absolute `/assets/...` paths, so add a
`vite.config.js` with `base: '/<repo>/'` first (or host it at a domain root).

## License

MIT — see [LICENSE](LICENSE).
