# The Gilded Paw — Card Room

A play-money card room in the browser: blackjack, three-handed Texas Hold'em
and five-card draw against a computer. Vanilla JS + Vite, no backend, no
accounts, no purchases.

![The lobby](docs/screenshot.png)

## Run it

```sh
bun install
bun run dev      # http://127.0.0.1:5174
bun run build    # dist/
bun run preview  # production build, needed to exercise the PWA
```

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

## What is not here yet

Everything is local and single-player: the three tables, the bots and the chip
cage all run in the browser against `localStorage`. There is no login, no
server and no online play — sitting down at a table with a friend needs the
backend work described in `ARCHITECTURE.md`, not just a new screen.

## Source map

`ARCHITECTURE.md` describes the file layout, the screen contract and how to add
a fourth table (it is one entry in `src/games.js` plus a mount function).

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

The build in `dist/` is plain static files, so any static host will serve it.
`deploy.json` and `worker/index.js` are only used by Freebuff Sites (they hand
the build to an `ASSETS` binding); on another host you can ignore both.

One caveat if you host on GitHub Pages: a project site lives under
`/<repo>/`, and Vite writes absolute `/assets/...` paths, so add a
`vite.config.js` with `base: '/<repo>/'` first (or host it at a domain root).

## License

MIT — see [LICENSE](LICENSE).
