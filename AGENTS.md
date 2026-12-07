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

- `bun run build` passes, and the screens you touched still mount.
- Money still only moves through `wallet.set` / the server's `syncStacks` and
  round settlement; no silent rebuys.
- `CHANGELOG.md` has a line under **Unreleased**, and `README.md` /
  `ARCHITECTURE.md` are updated when behaviour or layout changed.
