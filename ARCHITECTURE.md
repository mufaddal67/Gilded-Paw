# How the card room is put together

Everything the room needs is in this repo — no build step beyond Vite, no
backend, no secret sauce. This file is the map for whoever adds the next table.

## Source map

```
index.html            one page shell: manifest, icons, <div id="app">
public/               copied to dist/ as-is
  manifest.webmanifest  name, icons, standalone display
  sw.js                 offline shell + runtime cache
  icons/               192, 512, maskable 512, apple-touch 180
src/main.js           header, chip-cage button, player picker, router
src/pwa.js            production-only service-worker registration
src/games.js          THE table registry: nav label, lobby card, mount()
src/style.css         every style, mobile breakpoints at the bottom

src/lib/              rules, maths, storage, audio — no DOM in here
  cards.js            deck, crypto shuffle, rank names
  evaluator.js        5-card ranking + best-five-of-seven
  equity.js           Monte Carlo equity for the bots
  blackjack.js        six-deck shoe, splits, doubles, insurance, payouts
  holdem.js           blinds, betting rounds, side pots, showdown
  draw.js             ante, draw, two betting rounds
  strategy.js         basic-strategy chart for these blackjack rules
  chips.js            denominations, snapChips(), chipStackHTML()
  wallet.js           named player stacks (localStorage)
  economy.js          daily streak + rewarded-ad grants (localStorage)
  adsense.js          AdSense tag, ad units config, Ad Placement API rewarded break
  sound.js            synthesised card/chip/win audio
  banter.js           what each bot says when a hand ends, and the bots' table talk
  mute.js             logins muted in table chat (localStorage)

src/ui/               one mountable screen per table, plus chrome
  lobby.js  blackjack.js  holdem.js  draw.js
  cage.js             chip cage: daily calendar, AdSense units, house tick,
                      admin house grant
  adslot.js           renders + fills one AdSense display unit
  broke.js            shared short-stack panel
  dom.js              cardHTML, chipsHTML, bet controls, esc/fmt
  fullscreen.js       theatre mode: body class + native fullscreen button
  purse.js            balance chip pile shown only in theatre mode
  characters.js       the animal avatars
  speech.js           speech bubbles above the bots, timed to fade on their own
  celebrate.js        confetti + horn
  sfx.js              deal sounds, timed to each card's animation

test/                 `bun test`: the server engines and the API, no browser
  helpers.js          'As'-style cards, stacked decks, chip totals
  evaluator.test.js   hand ranking and best five of seven
  holdem.test.js      blinds, turn order, raises, side pots, odd chip, fuzz
  draw.test.js        ante, draw, turn order, leaving, fuzz
  blackjack.test.js   ace values, naturals, dealer rules, payouts
  api.test.js         createApp() on in-memory bun:sqlite, accounts' chips

worker/index.js       Freebuff Sites worker that serves dist/ (and /ads.txt)
vite.config.js        Vite dev proxy + the plugin that emits and checks dist/ads.txt
server/adstxt.js      the /ads.txt publisher line, shared by every host
deploy.json           Sites deployment manifest
```

## The screen contract

A screen is a function:

```js
export function mountThing(root, ctx) {
  // render into root
  return () => {
    // optional cleanup: clear timers, drop listeners
  }
}
```

`ctx` is `{ wallet, navigate, openCage, openTable, session, tableId }`:

- `wallet` — the current player's stack. `wallet.balance`, `wallet.set`,
  `wallet.add`, `wallet.subscribe`. The header repaints itself on change.
- `navigate(route)` — leave this screen and mount another. Passing the same
  route re-mounts it (handy after topping up).
- `openCage()` — opens the chip cage sheet over whatever is on screen.
- `openTable(id)` / `tableId` — enters a live online table (the table screen
  reads `ctx.tableId`).
- `session` — the online identity store: `user`, `friends`, `invites`, and the
  sign-in calls. See “The online room” below.

Screens that fetch on a timer (friends, online, table) must not repaint while
an input has focus; `typingInside(root)` in `src/ui/dom.js` guards that.

Screens rebuild `root.innerHTML` on each render and re-attach their own
listeners; that is why cards can animate in fresh with `card.enter`.

## Theatre mode

`src/ui/fullscreen.js` owns full screen for a table. The button comes from
`fullscreenButtonHTML()` and is wired once, from `main.js`, by a delegated
click listener — a screen that repaints every second cannot hold the state
itself. The state is `body.is-theater` plus a best-effort
`requestFullscreen()` on `<html>`; the class alone gives the immersive table on
browsers without the API. `navigate()` calls `exitFullscreen()`, so the shell
comes back with the next screen, and calls `restoreFullscreen()` before a table
mounts. The player's choice lives in `localStorage` under
`gilded-paw.theater.v1`: leaving a table drops the layout class but keeps the
preference, so the next table and a reload reopen the same way. Only tapping the
button off, or leaving native fullscreen, forgets it.

Under `body.is-theater`: `.topbar` and `.footer` hide (so `src/ui/purse.js`
shows the balance as a chip pile on the left, just above the action bar), the felt takes the
viewport, the action zone docks at the bottom, and the online table drops its
invite and rules panels and pins the chat to the top-right corner as a
translucent bubble — solid only while it is open or a message is waiting.

The `.screen` is exactly `100dvh` and hides its overflow, so the action zone is
always on screen and the felt is the thing that scrolls. The short-landscape
block at the end of `src/style.css` (`orientation: landscape` and
`max-height: 560px`) tightens that further: Hold'em's seats become one grid row
around the board, blackjack puts the dealer beside your hand, and the online
felt lists your seat and the pot before the other chairs, because on a 390 px
tall screen the felt has to scroll either way.

The chat heading is an `<h2>`; `data-chat-toggle` is an invisible overlay button
that is `display: none` outside full screen, so the fold only exists where the
bubble can fold.

## Adding a table

A table is labelled by its host, not its code. The table payload already marks
one player with `host: true`; the menu list has no such flag, so `listTables()`
adds the host's `login` with one lookup per table. `tableName()` in
`src/ui/dom.js` turns a login into *mufaddal's table* (or *James' table*), and
both screens fall back to *Table CODE* if the name is missing.

The table screen also owns the address: `openTable()` writes `#table/<id>` with
`history.replaceState`, `navigate()` clears it for every other screen, and
`main.js` reads it at boot so a reload reopens the table. That is why the table
screen has a boot shell (`bootShell()`) that shows *Opening the table* and a
readable error with **Try again** — a deep link can point at a closed table, and
an empty `#view` would look broken.


1. Put any new rules in `src/lib/` as plain functions and state. No DOM.
2. Add a screen in `src/ui/` that exports `mountX(root, ctx)`.
3. Add one entry to `GAMES` in `src/games.js`:
   ```js
   {
     id: 'stud', nav: 'Stud', title: 'Seven-Card Stud',
     tag: 'Table 7 · Fixed limit', blurb: '…', stat: '…', art: 'stud',
     mount: mountStud,
   }
   ```
4. Add a `.game-card` art case in `src/ui/lobby.js` if the artwork is new.
5. Give it a CSS section; reuse `.felt`, `.seat`, `.card`, `.pchip`.

The header nav, lobby grid and router all read `GAMES`, so nothing else needs
touching. Keep the money honest: a player's stack may only change through
`wallet.set` when they lose a bet or win a pot — no silent rebuys in the rules
modules (the bots may rebuy; humans get the chip cage).

## The online room

Accounts, friends, invites and every live table are one small API. The
same code runs in three places: `worker/index.js` binds it to D1 and the built
assets (Freebuff Sites), `api/[...route].js` binds it to Turso/libSQL through
`server/vercel.js` (Vercel), and `server/dev.js` binds it to `bun:sqlite` for
local development (Vite proxies `/api` there). Each host is one small adapter
with `all` / `first` / `run`; nothing in `server/app.js` knows which one it has.

```
server/app.js        routes, sessions, friends, invites, tables, table chat, payouts
error.js             HttpError with a status and a player-safe message
server/schema.js     the SQL schema, run once per process
server/cards.js      shoe, hand values, compact { r, s } cards
server/blackjack.js  round state, bets, turn order, doubles, splits, dealer peek, settlement
server/holdem.js     five-seat no-limit hold'em: blinds, streets, side pots, house players
server/draw.js       heads-up five-card draw: ante, one draw, two streets
server/poker.js      shared poker helpers: deck, evaluator bridge, pot, refunds
server/dev.js        bun:sqlite adapter + HTTP server on 127.0.0.1:8788
server/libsql.js     Turso/libSQL adapter for the serverless deployment
server/vercel.js     Node (req, res) <-> fetch bridge for the Vercel function
api/[...route].js    Vercel function: every /api/* request -> the room
vercel.json          Vercel: Vite preset, dist/, cache headers
worker/index.js      D1 adapter + ASSETS fallback for the site
src/lib/api.js       fetch wrapper (ApiError carries the status)
src/lib/session.js   signed-in player, friends, invites, 12-second refresh
src/ui/account.js    sign in / create account / reset password / account card,
                     change password, recovery codes
src/ui/recovery-popup.js  one-time recovery code for accounts made before codes
src/ui/friends.js    friends list, requests, invites
src/ui/online.js     start a table, join by code, friends' tables
src/ui/table.js      the live table: dealer/seats shell, blackjack bets, table chat, invites
src/ui/poker.js      the poker felt: hidden cards, board, draw picks, seat confetti
```

Passwords: `POST /api/auth/password` (`current`, `password`) changes it and
signs out every other session; `POST /api/auth/recovery` (`current`) makes a
new recovery code; `POST /api/auth/reset` (`login`, `code`, `password`) signs
in with a code, sets the password, ends all other sessions and returns a
replacement code; `POST /api/me/first-recovery` gives an older account with
no code its first one, once (`/api/me` sets `needsRecoveryCode`, and
`src/ui/recovery-popup.js` shows it); `POST /api/admin/recovery` (`login`, keeper only) issues a
code for a player who lost both. Codes are 16 characters from the table-code
alphabet, kept only as a SHA-256 in `recovery_codes` (one row per player), and
each is shown once.

Every game engine exports the same small surface — `freshState`, `MAX_SEATS`,
`startHand`, `act`, `publicState(state, viewerId)`, optional `join`, `leave`,
`autoAct` and `discard` — so `server/app.js` routes tables by `table.game`
without knowing the rules. Poker keeps each seat's stack in the table state and
`syncStacks` mirrors it onto the account row after every action (house seats,
whose ids start with `bot:`, are skipped); blackjack moves chips itself when a
bet is placed or a round settles. `publicState` decides what a viewer may see:
their own cards, a folded hand, or everything at showdown.

Hold'em seats the humans first and then fills the empty chairs with the four
house players, so a table always has five hands and one host can start a game.
The house acts through `tick`, which moves at most one bot per poll after a
short beat — the clients poll every 1.5 seconds, one request in flight at a
time, which paces the table. `AGENTS.md` lists how to recheck that in the
browser's Network panel when online play feels slow.

The table screen owns one browser-level signal: when `waitingOnMe()` turns true it
plays `sound.turn()` and sets `document.title` to *Your turn · Table CODE*. That
is the only way the screen reaches a player who has looked away, and the 45-second
auto-act does not wait for them. The title returns to `PAGE_TITLE` when the turn
passes and when the screen unmounts, so the lobby never keeps the alarm.

Decisions worth keeping:

- **The server deals.** Cards, the shoe, turn order and payouts live in the
  table's `state` column; the browser only sends `bet`, `deal`, `hit` and
  `stand`. The hole card is not sent until the round settles.
- **Chips move in one place.** `deal` subtracts each stake, `finishRound` pays
  back `bet + delta` for every seat, so a round cannot mint or lose chips.
- **A round always finishes.** Every table read first auto-stands a turn that
  has been idle for 45 seconds, so a closed tab cannot strand a stake.
- **Sessions are hashed tokens.** The cookie carries a random token; the
  database stores its SHA-256, so a leaked row cannot be replayed. Passwords use
  PBKDF2-SHA-256 (120k iterations, per-user salt).
- **Invites are friends-only** and bound to a live table; the short code is the
  shareable part.

When a player is signed in, the browser stack and `users.chips` are the same
pool: offline play pushes its new balance to the account (the server takes a
drop whole but caps a rise at 10,000 chips per rolling hour, `OFFLINE_GAIN_PER_HOUR`,
because it cannot see the offline hands; the browser adopts the server's
answer) and online play writes
the table result back to the browser stack, so the chip cage and the bot tables
use the online chips.

## Chips and money

- Denominations: **500 / 100 / 25 / 5**, smallest step **5**. Every legal bet
  is composable from those, so `snapChips()` rounds to the grid and the piles
  on the felt always add up to the number beside them.
- `chipStackHTML(amount, { size: 'md' | 'sm' | 'xs', label })` prints clay
  chips with their face value. Sizes are driven in CSS, so a phone gets bigger
  chips without touching the markup.
- New player: 1,000 chips. Profiles live in `localStorage`, no login.
- `src/lib/economy.js` owns the daily calendar (seven days, day 7 pays 1,000,
  missing a day resets the streak) and the rewarded-ad grants (500 chips, five
  a day). Both are per player name.

## Ads on the web

The room is a website, so advertising is Google AdSense. `src/lib/adsense.js`
reads three Vite variables and injects the AdSense tag once per page:

| Variable | What it is |
| --- | --- |
| `VITE_ADSENSE_CLIENT` | `ca-pub-…` publisher id |
| `VITE_ADSENSE_SLOT_CAGE` | display unit inside the chip cage |
| `VITE_ADSENSE_SLOT_LOBBY` | display unit under the lobby tables |

`src/ui/adslot.js` renders `<ins class="adsbygoogle">` for a configured slot, and
`wireAdSlots(root)` pushes it after the screen paints — SPA screens re-mount, so
each unit is pushed exactly once. The game shell loads no ad code unless
`VITE_ADSENSE_APP_ADS=on` (AdSense rejected ads on screens without publisher
content), so the display units appear only when that is set alongside the
client and slot ids. With no client id the units render nothing; there is no
fake ad in the production build. The static guides and About page carry the
AdSense script instead.

Rewarded chips use Google's Ad Placement API (`window.adBreak`), the supported
way to pay a player for watching an ad on the web:

```js
const { rewarded } = await showRewardedBreak('chips')
if (rewarded) wallet.add(grantAdReward(wallet.name))
```

`rewardedAdsAvailable()` is false until Google enables ad breaks for the site,
so the cage button stays disabled and says so while display ads keep earning.
Setup steps live in `docs/ADSENSE.md`; `public/privacy.html` is the policy page
AdSense reviews.

Notes for the live build:

- Award chips only from a `rewarded` result, never optimistically.
- Load and show the break only after the player taps the button.
- The daily cap (five) lives in `economy.js`; keep it there so the UI and the
  payout cannot disagree.
- `/ads.txt` authorises the publisher. Its only copy is `server/adstxt.js`;
  `vite.config.js` emits `dist/ads.txt` on every build (and fails the build if
  it is missing), `worker/index.js` answers `/ads.txt` from it too, and the dev
  server serves it. Never keep a second copy in `public/`.
- Never encourage ad clicks — the room only pays for a watched rewarded break.
- Nothing here charges money or pays out cash; the cage is play money only.

## Storage keys

| Key | Shape | Owner |
| --- | --- | --- |
| `gilded-paw.players.v1` | `{ active, players: { name: { chips } } }` | `wallet.js` |
| `gilded-paw.rewards.v1` | `{ name: { streak, lastClaim, adsDay, adsUsed } }` | `economy.js` |
| `gilded-paw.muted.v1` | `string[]` of lower-cased logins hidden from table chat | `mute.js` |
| `gilded-paw.playtime.v1` (sessionStorage) | `{ start, chips, name, told }` for the hourly play check | `main.js` |
| `gilded-paw.sound.v1` | `'on' \| 'off'` | `sound.js` |
| `gilded-paw.wallet.v1` | legacy single number, migrated into "Guest" | `wallet.js` |

## Phone sizing

The target is a 390 × 844 phone; 360-wide screens are the floor.

- Cards scale off `--cw` (68 desktop → 54 ≤520 → 50 ≤400).
- Chip faces are 22 px on desktop and 28 px on a phone (25 px under 381 px).
  The `xs` seat-bet pile keeps its printed value on phones instead of hiding it.
- Bet chips are 56 px rounds; everything actionable is at least 44 px.
- `.holdem-felt` becomes a two-column grid below 1020 px, the header wraps its
  nav to a second row below 760 px, and the brand keeps only its mark below
  430 px.

## PWA

- `public/manifest.webmanifest` — standalone display, `orientation: any`,
  theme `#120b12`, 192/512 icons plus a maskable one with the artwork inside
  the 80% safe circle. Name **The Gilded Paw · Card Room**, short name **Gilded
  Paw**; iOS reads `apple-mobile-web-app-title` for the home-screen label.
- `src/ui/install.js` — one place owns installing. It holds the
  `beforeinstallprompt` event (prevented, replayed from a button), treats an
  installed app as done (`display-mode: standalone` or `navigator.standalone`),
  and shows the Share → Add to Home Screen steps where no event exists (Safari)
  or the browser refuses the prompt. `mountInstallCard()` renders the lobby
  card and `attachInstallLink()` the footer link; both hide when the app is
  installed. "Not now" and a dismissed prompt write `gilded-paw.install.v1`
  with a timestamp, and the card stays away for 14 days. The card sits in the
  lobby slot, not in a fixed overlay, so it never covers a table.
- `public/sw.js` — installs the shell (`/`, `/index.html`, manifest, icons),
  answers page navigations network-first with the cached shell as the offline
  fallback, and serves hashed assets cache-first while refreshing them in the
  background. The runtime cache is trimmed to 48 entries.
- `src/pwa.js` registers the worker **only in a production build**, with
  `updateViaCache: 'none'` so a new deploy is picked up on the next open.
- Bump `VERSION` in `sw.js` when the caching logic itself changes; hashed
  bundles make content changes self-invalidating.
- Off-origin requests (Google Fonts) are left to the browser, so offline the
  app falls back to its local font stack.

To verify: `bun run build && bun run preview`, open the printed address, then
stop the server and reload — the lobby and all three games still run.

## Build and deploy

```sh
bun install
bun run dev      # http://127.0.0.1:5174
bun run build    # dist/
```

Vercel is the zero-configuration host: it runs `vite build` into `dist/` and
the function in `api/` for `/api/*`, and the site is `https://`, which is the
requirement for installability. `deploy.json` is the Freebuff Sites manifest:
it serves `dist/` (including the manifest, icons and worker) through the Sites
`ASSETS` binding.
