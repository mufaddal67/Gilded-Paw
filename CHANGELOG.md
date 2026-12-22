# Changelog

Every change that landed on `main`, newest first. Each entry is one focused
update; the commit for it is linked by message in the history.

> The work before 4 December 2026 arrived in the repository's first commit
> (`74b4586`), so it is recorded here as a single entry rather than split into
> updates that never existed as commits.

## Unreleased

- The pages that load AdSense now carry full articles instead of thin stubs: About and
  the guide index and five guides grew from roughly 120–800 words to 835–1,603 words
  each, with worked sample hands, odds tables, house rules and beginner mistakes, so
  the only pages with the ad script have substantial original text for the
  "screens without publisher-content" review. The writing is checked against the
  room's real table settings (six-deck S17 blackjack, 10/20 Hold'em blinds, 20-chip
  ante draw), and the five-card draw guide corrects the chance of improving a single
  pair (about 1 in 4, not 1 in 3.5). (`public/about.html`, `public/guides/*.html`,
  `public/sitemap.xml`, `docs/ADSENSE.md`)
- `/ads.txt` is now generated from the code instead of living as a loose file in
  `public/`, so a push or a cleanup cannot drop the publisher authorisation
  AdSense checks (the live file already returned 200, and no commit had removed
  it, but a static copy was one stray delete away from breaking verification).
  `server/adstxt.js` holds the one line for `pub-4384458079001761`;
  `vite.config.js` emits `dist/ads.txt` on every build and fails the build when
  the file is missing, the dev server serves `/ads.txt`, and `worker/index.js`
  answers `/ads.txt` even if the built asset is absent. Game screens still load
  no AdSense code — `VITE_ADSENSE_APP_ADS` is unset in production — so ads stay
  on the guides and About page only. (`server/adstxt.js`, `vite.config.js`,
  `worker/index.js`, `test/ads.test.js`, `docs/ADSENSE.md`, `ARCHITECTURE.md`,
  `README.md`)
- On a phone the lobby's burgundy sign now reads as a centred poster: the
  title, blurb, balance and both buttons (Deal me in, Collect daily chips) sit
  on the middle line of the screen instead of hugging the left edge. The
  centring applies at 760 px and below, so the two-column desktop hero is
  unchanged. (`src/style.css`)
- Bot banter moved out of the result panel and into comic speech bubbles over
  the bots' faces (the dealer cat, Rusty Fox, and the Hold'em seats), so it
  reads like the table talking rather than a caption on the score. A bubble
  pops in, holds, and fades after 6.5 s; re-renders resume its fade with a
  negative animation delay instead of replaying it. On phones and in theater
  mode, where there is no room above a seat, it drops below the face instead.
  Vega and Otto now talk to each other at the Hold'em table: the winner of a
  pot between them teases the loser, who answers 1.7 s later (8 exchanges
  each); after they beat you, the losing bot may grumble at the winner; and
  30% of deals (60% on sitting down) open with one of 12 bits of small talk.
  Action quips hold off while the two are mid-conversation, and a folded bot's
  bubble stays bright while the rest of its seat dims. (`src/lib/banter.js`,
  `src/ui/speech.js`, `src/ui/holdem.js`, `src/ui/draw.js`,
  `src/ui/blackjack.js`, `src/style.css`, `test/banter.test.js`)
- Players whose accounts predate recovery codes now get their own code in a
  one-time pop-up the next time they are signed in, so they are not left
  relying on the keeper while new players got a code at signup. `GET /api/me`
  reports `needsRecoveryCode`, and `POST /api/me/first-recovery` hands out a
  code only while the account has none (`ON CONFLICT DO NOTHING`, so two tabs
  get one winner and the other is told it was already shown). Replacing a code
  afterwards still needs the password. The pop-up has no close button: it
  leaves on **I have saved it** (`server/app.js`, `src/lib/session.js`,
  `src/ui/recovery-popup.js`, `src/main.js`, `src/style.css`).
- Your balance stays on screen in full screen. Theatre mode hides the top bar,
  which was the only place the count lived, so on a phone you played without
  knowing your stack. Now a small chip pile with the number above it sits on
  the left, 10 px above the action bar, following the bar as it grows and
  shrinks. It mirrors the header counter, so the two never disagree, and the
  in-header chip counter hides in full screen so the number shows once
  (`src/ui/purse.js`, `src/main.js`, `src/style.css`).
- The phone action bar docks to the bottom of the screen. Deal, Hit, Fold,
  Call and Raise used to sit under a 640 px felt, so on an 844 px phone you
  scrolled for every decision. The table header also shrinks to one row on
  phones (title, full screen, leave), opponents' face-down cards drop to 34 px
  and the poker bar keeps only what you press: three buttons, the slider, and
  two rows of shortcuts, about half its old height (`src/style.css`).
- A new look: walnut room, oxblood lacquer and gold leaf. The lobby opens on a
  painted sign with a sign-writer's double pinstripe, the tables are listed
  as rows with a swatch of their own felt, buttons press down instead of
  floating, and the header nav is tabs underlined in gold. Type is Gloock for
  names and headings and Hanken Grotesk for everything else, replacing
  Fraunces and Inter; tracked all-caps labels are gone everywhere in favour of
  sentence case. The plum palette was remapped to warm tones in one pass, so
  online, friends, account and the cage follow without markup changes
  (`src/style.css`, `src/ui/lobby.js`, `src/main.js`).
- The bots talk back when a hand ends. Baroness Vega, Otto Otter, Rusty Fox
  and Vesper each have their own pool of lighthearted lines (10 to 12 for a win
  and for a loss, plus extras for big pots of 300+ in Hold'em or 200+ elsewhere,
  folds, split pots, blackjack naturals and busts, and every 3rd win in a row
  for either side). The line sits in the result panel with the bot's face, so
  it shows on phones and in theater mode where the seat bubbles are hidden. A
  bot only speaks about chips it won from or lost to you; a pot two bots fought
  over keeps them quiet. Lines come from a shuffled bag per pool so nothing
  repeats until the pool runs out, and streaks survive leaving and rejoining a
  table while the page is open. (`src/lib/banter.js`, `src/ui/holdem.js`,
  `src/ui/draw.js`, `src/ui/blackjack.js`, `src/style.css`,
  `test/banter.test.js`)
- A gentle reality check: after each hour of play in a tab, a line at the
  bottom says how long it has been and whether the stack is up, down or even
  ("You've been at the tables for an hour and you are down 1,250 chips. Fancy
  a break?"). It stays 15 seconds, closes on a tap and never blocks a table.
  Players of social casino apps ask for this and app stores increasingly expect
  it. The clock and starting stack live in `sessionStorage`
  (`gilded-paw.playtime.v1`), so a reload keeps the clock and a new tab or a
  different player starts fresh. The chip-cap note now shares the same
  `.room-notice` line (`src/main.js`, `src/style.css`).

- Online Hold'em has **Sit out next hand** and **I'm back, deal me in** under
  the controls. Sitting out keeps your chair and chips while the house plays it,
  and you pay no blinds. A player the 45-second clock has acted for in two hands
  running is sat out the same way, so a closed tab stops bleeding blinds and
  stops holding the table for 45 seconds a street (the usual complaint about
  disconnects at friends' tables). Any action of theirs or **I'm back** clears
  it. A deal where every friend is away is refused instead of dealing the house
  alone. New `POST /api/tables/:id/away` with `{ away }`; state keeps `away`,
  `idle` and `idleHand` maps (`server/holdem.js`, `server/app.js`,
  `src/ui/table.js`, `src/style.css`, `test/holdem.test.js`).

- Online Hold'em and draw tables keep a **Recent hands** panel: the last eight
  settled hands, newest first, with the board, every player's cards, who
  folded, each hand's rank and who won how much. "It's rigged" is the most
  common review of every card app; letting players look back at what really
  happened is the usual answer. The record lives in the table state
  (`history`, filed by `recordHand` in `server/poker.js` at every showdown and
  fold win) and shows nothing the felt did not already reveal. The panel
  stays open across repaints and hides in full screen like the house rules
  (`server/poker.js`, `server/holdem.js`, `server/draw.js`, `src/ui/table.js`,
  `src/style.css`, `test/holdem.test.js`).

- Players can mute someone in table chat: tap their name on any line. Their
  messages disappear for you, stop raising the chat bubble and the unread
  count, and stay hidden on every table and after a reload; a **Muted:** row
  under the log unmutes with one tap. The mute lives in this browser only
  (`gilded-paw.muted.v1`), and the muted player is not told. Before this the
  only escape from an abusive player was leaving the table
  (`src/lib/mute.js`, `src/ui/table.js`, `src/style.css`).

- One network address can open five accounts a day. Each new account starts
  with 1,000 chips, so a stream of throwaway accounts losing to a main account
  at a friends' table was free money (the "chip farming" other play-money
  rooms report). The sixth sign-up in 24 hours gets a 429 asking them to sign
  in instead. Addresses are kept as SHA-256 in a new `signups` table and
  pruned after a day; local dev (no proxy address) is not limited
  (`server/app.js`, `server/schema.js`, `test/api.test.js`).

- Hold'em no longer loses chips when players who bet past the all-ins then
  fold. Their extra money formed a side pot nobody live could win, the
  showdown skipped it, and the chips vanished (one fuzz run lost 6,102 while
  the summary still announced the full pot). That dead money now joins the
  highest pot a live hand can win, at the online and the offline table. The
  random-hands test had been failing about one run in thirty because of it
  (`server/holdem.js`, `src/lib/holdem.js`, `test/holdem.test.js`).

- A signed-in account can no longer set its own chip count. `POST /api/me/chips`
  wrote whatever number the browser sent, so one console call could give any
  account a billion chips (and pass them to friends at a table). The server now
  treats the number as a report: a drop lands whole, and a rise from the
  offline tables, daily drop, ad rewards and broke top-up is held to 10,000
  chips per rolling hour per account. Anything over that is refused, the
  browser adopts the server's count and shows a one-line note saying when more
  is allowed. Online tables move chips on the server and are not limited. The
  allowance lives in a new `chip_allowance` table (`server/app.js`,
  `server/schema.js`, `src/main.js`, `src/ui/account.js`, `src/style.css`,
  `test/api.test.js`).

- Online blackjack can double down and split. Double takes one card for a
  second bet on any first two cards (after a split too); a pair splits into up
  to four hands, each played in turn, and split aces take one card each. The
  extra stake leaves the account the moment you press the button, like the
  opening bet at the deal, and each hand settles on its own; a split 21 is a
  plain win, not a natural. The dealer now peeks at the deal, so a dealer
  blackjack ends the round before anyone can put a double or split into it.
  The seat's `bet` stays the bet you chose for the next round; `stake` and
  `hands` carry the round, and a seat saved before this deploy plays on as one
  hand. The 45-second clock stands every open hand at once instead of one per
  timeout. (`server/blackjack.js`, `server/app.js`, `src/ui/table.js`,
  `test/blackjack-split.test.js`)
- Players can change and reset their passwords. The account screen gains a
  **Security** row: **Change password** asks for the current one, needs 8+
  characters, and signs out every other device while keeping this one in;
  **New recovery code** cancels the old code. Because the room has no email,
  every new account is shown a one-time 16-character recovery code before it
  reaches the friends screen, and **Forgot your password?** on sign-in takes
  username + code + new password, then shows a replacement code (each code
  works once). Wrong login and wrong code give the same answer, and resets
  share the 12-tries-per-10-minutes throttle. Accounts made before this have
  no code yet: sign in and make one, or the keeper (`mufaddal`) can issue one
  from **Let a player back in**. Codes are stored as SHA-256 in a new
  `recovery_codes` table, created on first use (`server/app.js`,
  `server/schema.js`, `src/lib/session.js`, `src/ui/account.js`,
  `src/style.css`).
- Online blackjack counts an ace as eleven again. `cardValue` scored rank 14
  (the server's ace) as a ten, so an ace never turned soft, A-K read 20, no
  natural ever paid 3:2 and the dealer never had one; `handValue` already knew
  how to drop an ace to one, it just never got an eleven to drop
  (`server/cards.js`).
- A friend leaving a Hold'em hand no longer freezes the table. The leaver's
  seat was deleted mid-hand, so the next street read a missing seat and threw,
  the house tick swallowed the error and every later action failed. The seat
  now stays, folded and marked `left`, until the next deal; `syncStacks` skips
  a marked seat so a hand they walked out of cannot overwrite chips they won
  elsewhere, and the leaver's stack is written once before the mark so an
  uncalled bet that comes back to them is kept (`server/app.js`).
- Leaving out of turn no longer skips the player who is thinking. `leave()`
  called the same step as a normal action, which hands the turn to the next
  chair, so the seat on turn lost their go; now only a leaver who held the turn
  moves it on (`server/holdem.js`).
- An online Hold'em split pot gives the odd chip to the first winner left of
  the button, as the single-player table and the README say. The server sorted
  winners from the button itself, so the dealer took it (`server/holdem.js`).
- Five-card draw no longer freezes when a player's stack is exactly the 20-chip
  ante: they were all in before the first bet and still handed the turn, which
  no action could take, so the hand goes straight to the draw. Leaving during
  the draw ends the hand for the player who stayed instead of opening a betting
  round on the empty chair (`server/draw.js`).
- `bun test` covers the rules behind every chip that moves: 81 tests for the
  evaluator, the online Hold'em, draw and blackjack engines, and the API run
  on an in-memory SQLite. The poker suites also play several hundred random
  hands each and fail on a stall or on a chip that appears or vanishes; that
  is how the five fixes above were found (`test/`, `package.json`).
- The chip count in the header keeps up with the table: a win or a bet now
  reads as the new balance in 160–320 ms instead of a 400–1,100 ms count-up,
  and the 12-second account refresh no longer paints the server's older count
  over chips that were still being saved (the header used to dip back, then
  catch up, and the stale value could even be pushed back up). A push that
  lands while another is in flight now follows it 150 ms later instead of being
  dropped, and the open chip cage's balance updates live. (`src/main.js`,
  `src/ui/cage.js`)
- The room now asks to be installed: a **Keep the room in your pocket** card at
  the top of the lobby, a footer **Add to Home Screen** link, Chrome's own
  install dialog behind the button, and Share → Add to Home Screen steps for
  Safari, which has no install event. "Not now" hides the card for 14 days, and
  the card never appears inside the installed app. The app mark was redrawn as
  a gold spade in a thin gilt ring on plum, rasterised to 192, 512, maskable
  512 and the 180 Apple touch icon from `docs/app-icon.svg`; the manifest gains
  a fuller description and `orientation: any`, and the worker cache moves to
  `paw-v2` for the new artwork (`src/ui/install.js`, `src/ui/lobby.js`,
  `src/main.js`, `src/style.css`, `public/manifest.webmanifest`,
  `public/sw.js`, `docs/app-icon.svg`).
- An online table is called after its host, not its code: the room heading and
  the online menu both read *mufaddal's table* (or *James' table*), so a friend
  can see whose room they are walking into. The code still sits in the header
  and the invite box, which is where you need it to join, and a table with no
  host name falls back to *Table CODE*. The menu list now carries the host
  login, one small lookup per table (`server/app.js`, `src/ui/dom.js`,
  `src/ui/table.js`, `src/ui/online.js`).

- A reload or a shared link comes back to the same online table: `openTable()`
  puts `#table/<id>` in the address, every other screen clears it, and the boot
  reads it back. Full screen is remembered in `localStorage`
  (`gilded-paw.theater.v1`), so the rebuilt table opens in the same mode without
  asking for the browser's fullscreen again (`src/main.js`, `src/ui/fullscreen.js`).

- A new chat line no longer rebuilds the whole online table. When only the chat
  changed, the panel is replaced on its own, so the felt, the seats and their
  card animations stay put and the table does not flicker every time somebody
  talks; the tab also counts the first message that arrives after an empty chat
  (`src/ui/table.js`).

- Full-screen players can invite a friend again. The invite panel used to be
  `display: none` in theatre mode with no way back to it, so a host had to leave
  full screen to send an invite; a small **Invite** button now opens the same
  list as a sheet over the felt (`src/ui/table.js`, `src/style.css`).

- The full-screen chat bubble closes on Escape or a tap on the felt, and it fits
  itself above the phone keyboard. A fixed panel ignored the visual viewport, so
  the message box could sit under the keys; the bubble now measures the space it
  has on every viewport resize and scrolls its input into view when it opens
  (`src/ui/table.js`, `src/style.css`).

- A lost online table says so and backs off instead of freezing. Each failed
  read now raises a *Lost the table. Retrying…* line over the last felt and
  grows the poll gap from 1 s to 8 s, then drops back to 1 s on the first good
  answer; before, the screen sat on a stale felt with no hint that the network
  was gone (`src/ui/table.js`).

- The unread count on the folded chat bubble is per message, not per repaint.
  Two lines that landed between polls used to show as one; the count now finds
  the last read message in the list, caps at 99, and stays correct when the
  server trims old chat (`src/ui/table.js`).

- A table that has not painted yet shows *Opening the table*, and a table that
  cannot be read shows the reason with **Try again** and **Online tables**
  buttons. A deep link or a dropped session used to leave an empty screen
  (`src/ui/table.js`).

- An online table now tells you when it is your turn: a short two-note bell and
  the tab title turn into *Your turn · Table CODE* until you act or draw, then
  return to the room title. Without it a player who looked away lost chips to
  the 45-second clock that checks or folds for them; the title is cleared when
  the table screen unloads, so the lobby never keeps the alarm
  (`src/ui/table.js`, `src/lib/sound.js`).

- The online menu no longer says table chat is "coming in a later update".
  Chat shipped; the line now says only the players at that table can read it
  (`src/ui/online.js`).

- Full screen now works with the phone held sideways. Under `560px` of height the
  screen is exactly one viewport tall, the bet controls keep their own slice at
  the bottom and the felt scrolls inside what is left, so nothing lands below
  the screen any more; the old layout let the felt grow and pushed the action
  bar, and the bottom of the table, out of view. In that same short window the
  Hold'em felt lays its three seats in one row around the board (the stacked
  phone layout is three rows tall and lost its bottom seat), blackjack pairs the
  dealer with your hand, draw puts your five cards beside the fox, and the
  online felt shows your own seat and the pot before the other chairs
  (`src/style.css`).

- "Table chat" is a plain heading again outside full screen. The title is a real
  `<h2>`; the fold button only exists in full screen, where the bubble can
  actually close, so the panel no longer offers a control that does nothing
  (`src/ui/table.js`, `src/style.css`).

- Every table has a full-screen mode. A **Full screen** button beside *Leave
  table* hides the header and footer, hands the felt the whole viewport and
  docks the action bar at the bottom, on phones as well as desktops; it asks the
  browser for real fullscreen where that exists and falls back to the layout
  alone where it does not (iOS Safari). The state lives on `<body>` so it
  survives the screens' constant repaints, and leaving a table turns it off
  (`src/ui/fullscreen.js`, `src/main.js`, `src/style.css`).

- The online table's chat folds into a translucent corner bubble in full screen:
  it sits at full ink only when tapped or when a message lands, shows an unread
  count and the newest line while folded, and expands over the felt when opened
  (`src/ui/table.js`, `src/style.css`).

- The admin grant in the chip cage is rebuilt as a proper house card: a floating
  keeper badge, `@`-prefixed player and amount fields, 1k–100k presets, a live
  receipt line naming the target, and a gold send button that says how much it
  will pay (`src/ui/cage.js`, `src/style.css`).

- The online five-card draw no longer freezes one player out of the draw. The
  table's repaint key left out `poker.phase` and `poker.seats`, so when one
  player drew (or the betting round turned into the draw) the other player's
  screen looked unchanged and kept the "waiting" panel for up to the presence
  reset; the whole `poker` view is now part of the key, so a phase or seat
  change repaints immediately (`src/ui/table.js`).

- The house fox no longer plays two hands at once in offline five-card draw.
  `startHand` spread the previous bot seat into the new one, which carried its
  five old cards, `drawCount` and bets across, so the bot held ten cards and
  the "drew N" tag from the last hand flashed on the new one; only the bot's
  identity and stack now carry over (`src/lib/draw.js`).

- Admin can now pay chips straight into another player's account by typing
  their username in the cage, not just top up their own stack; the server still
  enforces that only `mufaddal` can call it and adds the amount to the named
  `users` row (`server/app.js`, `src/ui/cage.js`, `src/style.css`).

- "Next hand" in offline blackjack now clears the settled hand so the previous
  round's dealer and player cards do not linger on the felt while the next bet
  is placed (`src/ui/blackjack.js`).

- Fewer round trips behind the online felt: the redundant per-action
  `/api/me/chips` GET is gone (the table payload already carries the stack),
  the post-action follow-up poll drops from 600 ms to 300 ms, and the tick is
  1 s instead of 1.2 s, all still one poll in flight at a time
  (`src/ui/table.js`).

- Five-card draw no longer skips a player's draw. The turn clock used to treat a
  table whose `turnAt` was unset (or stale from an older save) as already
  expired, so `autoAct` stood every pending player pat the moment the draw
  opened and the hand jumped straight to the second betting round; the draw
  phase now stamps its own clock and only times out after the full 45 s, and
  the betting-round turn picker walks the seats in order instead of restarting
  at seat 0 on every action, so a raise by the second player can no longer make
  the first player's turn disappear (`server/draw.js`).

- Online play is snappier: the house now moves after 400 ms instead of 900,
  the table polls every 1.2 s instead of 1.5, and every action schedules a
  quick follow-up poll 600 ms later so a bot's reply lands without waiting
  out the tick; per-action chip reads also hit a lightweight `/api/me/chips`
  instead of the full account endpoint (`server/holdem.js`, `src/ui/table.js`,
  `server/app.js`, `src/lib/session.js`).

- The chip cage now has an admin grant for the `mufaddal` account: pick any
  amount and add it straight to the stack, server-enforced so no other account
  can use it (`server/app.js`, `src/ui/cage.js`).

- Offline wins and losses now survive the crossover into an account: signing in
  adopts the browser stack when it has moved off the starting 1,000, logout and
  tab close flush pending pushes, and leaving a table syncs the final balance
  back to the wallet (`src/ui/account.js`, `src/main.js`, `src/ui/table.js`).
- Offline and online chips are now one pool. Signing in switches the browser
  stack to your account's chip count, offline play (bot tables, cage top-ups)
  pushes its new balance to the server, and online tables write their result
  back to the browser stack, so the header counter and the felt never disagree
  about how many chips you have (`src/lib/wallet.js`, `src/main.js`,
  `src/ui/table.js`, `src/ui/account.js`, `server/app.js`).

- More room between buttons on a phone, and a pill behind the ones that had
  none. Rows that sat 4–6 px apart (raise chips, pot presets, nav items, friend
  actions, online seat actions) now keep at least 9–12 px, so nothing looks like
  it is about to merge into its neighbour; the nav tabs, pot presets and the
  "create an account" link gained the same bordered bubble the other buttons
  have (`src/style.css`).
- Sections breathe more on a phone and on a wide screen: cards, panels, cage
  cards and the action bar are spaced further apart and the page runs longer
  instead of packing everything into one screen (`src/style.css`).
- The friends screen in particular: its page-head buttons no longer sit flush
  against the first panel, friend rows and the add-friend form get more room,
  and the panel padding grows, so nothing in that menu reads as crowded
  (`src/style.css`).
- `AGENTS.md` records the recheck process, including reading the browser's
  Network panel for online tables: polls must stay one request in flight at a
  time, ~1.5 s apart, and an interaction must be one POST plus the next GET.
- Solid chip buttons sit beside the raise slider in every mode (solo Hold'em,
  solo five-card draw and online tables). Each tap adds 5, 25, 100 or 500 to
  the raise target, clamped to the legal range, so a bet can be built up without
  hunting along the slider (`src/ui/dom.js`, `src/style.css`).
- Online tables poll one request at a time. The 2-second tick used to start a
  new poll whether or not the last one had answered, so a slow hosted database
  stacked requests until a click waited behind the pile; presence is also
  written every 10 seconds instead of on every poll (`src/ui/table.js`,
  `server/app.js`).
- Fewer round trips behind that lag: a table and the caller's seat now arrive in
  one query instead of two, and every seat's chip stack is written with one
  statement rather than one per player. Polls run every 1.5 s and refresh as
  soon as the tab becomes visible again (`server/app.js`, `src/ui/table.js`).
- The header chip counter now counts up or down to its new total instead of
  snapping to it, so a win reads as a change you can follow rather than a number
  that silently swaps; it jumps straight to the total when the system asks for
  reduced motion (`src/main.js`, `src/style.css`).
- Table chat on every online table (`POST /api/tables/:id/chat`, messages ride
  along in the table view). Only seated players can post, messages are plain
  text capped at 240 characters and one at a time so nobody can flood the panel
  mid-hand; the poll repaint keeps the draft and the caret in place, otherwise a
  half-typed line would vanish between two polls (`src/ui/table.js`,
  `server/app.js`, `server/schema.js`).
- The chip cage's "watch an ad for 500 chips" card is always built, even with no
  AdSense publisher set; only the display unit inside it is conditional. The
  button stays disabled with a note until Google enables ad breaks
  (`src/ui/cage.js`).
- Online heads-up Hold'em and five-card draw at the same tables as blackjack
  (`server/holdem.js`, `server/draw.js`, `server/poker.js`, `src/ui/poker.js`).
  One friend per side, host starts the hand, hole cards stay on the server and
  a folded hand is shown.
- Blackjack betting: the panel shows your online balance and your chips on the
  felt, chip buttons build a bet from real denominations, and Clear takes it
  back. Bets are validated against the minimum, the maximum and your stack.
- Win confetti on the seat that won, in every online game — including the
  opponent's seat when they take your chips.
- Online Hold'em is now five seats: friends take a chair first and the house
  fills whatever is left, so a lone host still gets a full table and more
  friends can join between hands. Side pots, `tick` for the house players.
- The online menu is three separate game cards (blackjack, Hold'em, draw) with
  a code panel and the two table lists below, and the room/table screens are
  wider with more breathing room.
- Betting no longer blinks the screen on phones. The whole `.screen` used to
  be replaced on every chip tap, which replayed the 0.35 s fade-in from
  transparent over the dark page; the fade now belongs to arriving at a screen
  (`is-arriving`, set in `navigate`) and never replays on a repaint.
- Cards flip for 0.72 s with a small settle instead of snapping in 0.46 s, and
  every deal opens with a felt scrape (`sound.scrape`) under the per-card
  flicks. Online tables flip only cards that are new to the felt, so a poll or
  a bet cannot restart an animation.
- Google AdSense replaces the fake "rewarded ad" card. `src/lib/adsense.js`
  loads the tag from `VITE_ADSENSE_CLIENT` and plays Google's Ad Placement API
  rewarded break; `src/ui/adslot.js` renders the two display units (chip cage,
  lobby). Without a publisher configured no ad space renders at all.
- `public/ads.txt`, `/privacy.html` and `docs/ADSENSE.md` cover the publisher
  authorisation file, the policy page AdSense reviews, and click-by-click setup.
- Table chat between hands.
- Deploying on Freebuff Sites: the Worker path there still needs a D1 database
  bound as `DB`; Vercel is covered by the entry below.

## 2026-12-04 — Nested API routes on Vercel

- `vercel.json` — a `/api/:path*` → `/api/[...route]` rewrite. Vercel's `api/`
  directory only routes a single path segment for a project that is not
  Next.js, so `/api/auth/login`, `/api/friends/request` and
  `/api/tables/:id/bet` were answered by the platform's `NOT_FOUND` page
  instead of the room. The site loaded but nobody could sign in.
- `server/vercel.js` — the bridge now uses the request's own path first and
  only falls back to `req.query.route`, so the rewrite's shape cannot
  mis-prefix an endpoint.

## 2026-12-04 — Deployable on Vercel

- `api/[...route].js` — a Vercel Node function that answers `/api/*` with the
  online room, so the repo deploys from GitHub without changing a build
  command.
- `server/vercel.js` — converts Vercel's `(req, res)` into the `Request` the
  room already speaks (path, query string, JSON body, `Set-Cookie`), so no API
  code had to learn a second shape.
- `server/libsql.js` — a Turso/libSQL adapter for the same SQLite statements,
  configured by `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. D1 and
  `bun:sqlite` are untouched.
- `vercel.json` — Vite preset, `dist/` output, `no-cache` for `/sw.js`, the
  manifest content type, and `no-store` on `/api/*`.
- Login throttling now keys on `x-forwarded-for` as well as
  `cf-connecting-ip`, so it works behind either proxy.
- With no database configured the site still deploys and plays against the
  computer; the online screens show the room as offline.

## 2026-12-04 — Live online tables

- `server/blackjack.js` — server-dealt blackjack: six-deck shoe per table,
  bets, turn order, dealer stands on all 17s, naturals pay 3:2, per-seat
  results and chip deltas.
- Turn clock: a seat that stands pat for 45 seconds is stood automatically, so a
  closed tab cannot freeze the table or strand a stake.
- `src/ui/table.js` — the live table: dealer row, seats with cards and totals,
  chip buttons, Hit/Stand, host deal, invite panel and the table code.
- Two-second polling for table state; results and the log stay on screen
  between rounds.
- `src/ui/online.js` — online menu: start a table, join by code, your tables,
  friends' open tables, and what is coming next.
- Invites: `POST /api/invites`, accept/decline from the friends screen, and an
  invite badge on the account button.

## 2026-12-04 — Friends menu

- `src/ui/friends.js` — friends list with online dots and stacks, add by login,
  incoming requests (accept/ignore), outgoing requests, and invites with
  **Join** / **Not now**.
- Friend requests are symmetric: asking someone who already asked you makes you
  friends immediately. Removing a friend clears both directions.
- One-click **Invite to blackjack** from a friend row: opens a table, sends the
  invite, and drops you into it.
- Invites are friends-only and tied to a live table; the short code still works
  for anyone you send it to.

## 2026-12-04 — Accounts and the sign-in screen

- `server/` — a platform-neutral API: accounts, sessions, friends, tables and
  invites, with a three-method SQL adapter.
- Passwords are PBKDF2-SHA-256 (120,000 iterations, per-user salt); sessions are
  random 256-bit tokens stored as SHA-256 hashes and sent as `HttpOnly`,
  `SameSite=Lax` cookies. Login attempts are throttled.
- `worker/index.js` — the Cloudflare Worker now routes `/api/*` to the API and
  uses a D1 binding for storage, still serving the built site through `ASSETS`.
- `server/dev.js` — the same API on `bun:sqlite` for local development, proxied
  by Vite, so the whole feature is testable on 127.0.0.1.
- `src/ui/account.js` — sign in, create an account, and the signed-in card
  (login, online chips, sign out).
- `src/lib/session.js` / `src/lib/api.js` — one session store for the header,
  friends and online screens, refreshed every 12 seconds and after every table
  action.
- Screen polls no longer repaint while you are typing, so a background refresh
  cannot wipe a half-typed login.

## 2026-12-04 — Repository housekeeping

- Project renamed to `gilded-paw` in `package.json`, with a description and
  license field.
- MIT `LICENSE`, `.gitattributes` (LF everywhere) and a README screenshot.
- First commit of the finished single-player room.

## Earlier — The Gilded Paw 1.0 (first commit `74b4586`)

- Lobby, three tables and the shared chrome: blackjack with splits, doubles and
  insurance; three-handed no-limit Hold'em with side pots; five-card draw with
  an ante, one draw and two betting rounds.
- Real shuffling (`crypto.getRandomValues` with rejection sampling), full hand
  ranking, Monte Carlo bot equity, basic-strategy readout.
- Per-name chip stacks in `localStorage`, the chip cage (daily streak and
  rewarded-ad grants) and the synthesised card and chip sounds.
- Installable PWA: manifest, maskable icons, service worker with an offline
  shell, and production-only registration.
- `ARCHITECTURE.md`, the source map and the screen contract.
