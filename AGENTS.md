# Working on The Gilded Paw

Read `ARCHITECTURE.md` for the file map and the screen/API contract. This file
is the short list of checks to run before calling a change done.

## Recheck: online tables feel slow

Latency here is almost always the number of HTTP round trips per interaction,
not the size of any one response. So measure the browser's traffic, not just
the endpoint's stopwatch: a `curl` of a single request hiding a stacked poll
looks fine while the felt still lags.

1. Sign in locally and sit at a table (`bun run dev:api` + `bun run dev`).
2. Open DevTools → **Network**, filter `api`, keep "Preserve log" on, and act
   once (a bet, or a chat line). Watch the packets, not the console:
   - `GET /api/tables/:id` should be **one request in flight at a time**, about
     every 1.5 s. Two or more pending at once means the poll guard in
     `src/ui/table.js` (`polling`, `schedulePoll`, the `busy` check in `load()`)
     has regressed.
   - One interaction should be a **single** `POST /api/tables/:id/...` followed
     by the next poll's `GET` — no burst of writes. Seats' stacks go out in one
     `syncStacks` statement and the table + your seat come back in one query.
   - Look at **Timing → TTFB**, then compare it with the same request straight
     from the host (`curl -w '%{time_total}'`). A large gap means the browser is
     queueing behind something; equal but slow means the database is far away
     (check the Vercel function region against the Turso primary region).
3. With the agent tools this is `preview_logs({ kind: "network" })` on the
   preview tab: confirm the `GET`s are spaced, serial, and roughly
   `PRESENCE_WRITE_MS` (10 s) apart when the presence write is due.
4. Also confirm the tab refresh path still works: hide and re-show the tab and
   expect one immediate `GET` (`visibilitychange`), then the normal cadence.
5. Then run the smallest useful build check (`bun run build`) and finish.

Only add caching once the packet pattern above is clean; caching a stacked poll
just hides it.

## Recheck: any other change

- `bun test` passes. It runs in well under a second; touch a rule in `server/`
  or `src/lib/evaluator.js` and add the case that would have caught it. Each
  poker suite ends with a few hundred random hands that fail on a stall or on
  a chip appearing or vanishing, so a new engine path is covered by them too.
- `bun run build` passes, and the screens you touched still mount.
- Money still only moves through `wallet.set` / the server's `syncStacks` and
  round settlement; no silent rebuys.
- `CHANGELOG.md` has a line under **Unreleased** for every push, and
  `README.md` / `ARCHITECTURE.md` are updated when behaviour or layout changed.

## Writing a changelog line

One bullet per push, at the top of **Unreleased**, newest first. Say what
changed *and* why it matters — the reason a player notices it, or the trap the
next developer would fall into without it. "Fewer round trips behind that lag:
vendor pages now arrive in one query" beats "changed app.js".

- Lead with the effect, then the detail, then the files in parentheses.
- When it replaces something, name the old behaviour so the fix is legible
  ("the 2-second tick used to start a new poll whether or not the last one had
  answered").
- A fix states the cause, not just the symptom; a feature states what it is for.
- Numbers belong in the line: timers, caps, limits, denominations.
- If a commit ships two unrelated things (a chat panel and a counter
  animation), give each its own bullet — one commit is not one bullet.
