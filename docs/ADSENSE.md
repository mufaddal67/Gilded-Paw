# Google AdSense setup

The room serves two kinds of ads, both from Google AdSense:

- **Display units** — one in the chip cage (shown when a stack runs low) and one
  under the lobby tables. They earn revenue whether or not a player does
  anything.
- **Rewarded ads** — the "watch an ad, get chips" break in the cage. These use
  Google's **Ad Placement API** (`adBreak`), which Google enables per site. Until
  it is enabled the button stays disabled and says so; nothing else changes.

With no publisher configured nothing is loaded and the display units are left
out — there are no fake ads in the production build any more. The **rewarded
card still shows** in the cage, with its watch-an-ad button disabled until
Google turns on ad breaks for the site, so the reward path is visible from day
one.

## Where ads may appear

The first review came back as **"Google-served ads on screens without
publisher-content"**. The lobby, the chip cage and the tables are game screens
with little text, so the game no longer loads any ad code:

- `index.html` (the game) carries only the `google-adsense-account` meta, no
  ad script. `loadAdsense()` and both display units are off unless
  `VITE_ADSENSE_APP_ADS=on`.
- The AdSense script is only on `/guides/*` and `/about.html`, which are
  mostly original text. Contact, terms and privacy carry the meta only.
- If **Auto ads** is on in AdSense, it can only place ads on those pages.
  Under Ads → By site → gilded-paw.vercel.app, leave out vignette and
  anchor formats until approval, and do not add the game URL to any ad unit.
- Leave `VITE_ADSENSE_APP_ADS` unset until Google approves the site for game
  ads (H5 Games / Ad Placement API). The rewarded card in the cage stays
  visible with its button disabled until then.

## What the review crawler sees

AdSense reviews the site without running much JavaScript, and a game that is
only a bundle reads as an empty page ("low value content"). So the site ships
plain HTML alongside the game:

- `index.html` carries the `google-adsense-account` meta for publisher
  `ca-pub-4384458079001761`, plus a short readable intro inside `#app` that
  the game replaces when it starts.
- `public/guides/` has five how-to-play guides; `public/about.html`,
  `contact.html`, `terms.html` and `privacy.html` cover who runs the site,
  how to reach them and the play-money-only rules. They share `public/site.css`.
- The seven pages that load the ad script (About, the guide index and the five
  guides) each carry 800–1,600 words of original text: worked sample hands, odds
  tables, house rules and beginner mistakes, checked against the games' own
  settings. Keep them above that rough floor when editing; a one-paragraph page
  with an ad script is the thin screen this reason is about.
- `test/ads.test.js` also checks that each ad page still has a real article, so
  a rewrite cannot silently turn one back into a stub.
- `public/robots.txt` and `public/sitemap.xml` list every page.

Every page states that chips are free play money with no cash value, no
purchases and no prizes, so the site is not mistaken for real-money gambling.

## What is already in the repository

| File | What it does |
| --- | --- |
| `src/lib/adsense.js` | Reads the env vars, injects the AdSense tag once, wraps `adConfig` / `adBreak` |
| `src/ui/adslot.js` | Renders an `<ins class="adsbygoogle">` unit and pushes it after paint |
| `src/ui/cage.js` | Ad card in the chip cage + the rewarded-chips button |
| `src/ui/lobby.js` | Lobby banner unit |
| `server/adstxt.js` | The publisher authorisation line; `vite.config.js` emits it as `/ads.txt` on every build |
| `public/privacy.html` | A crawlable privacy policy page for the review |
| `.env.example` | The three variables to fill in |

## Steps

1. **Create the AdSense account** at
   <https://www.google.com/adsense/start/> and sign in with the Google account
   that should own the site.

2. **Add the site.** Sites → Add site → `gilded-paw.vercel.app`.
   AdSense asks you to verify ownership. The easiest route here is the **ads.txt
   snippet** it offers, because every build writes the file for you:
   `server/adstxt.js` holds the publisher line (already set to
   `pub-4384458079001761`). `vite.config.js` emits it as `/ads.txt` on every
   build and fails the build if `dist/ads.txt` is missing, `worker/index.js`
   answers `/ads.txt` from the same value, and the dev server serves it too.
   A push cannot drop the file, so there is nothing to keep in `public/`.

   ```
   google.com, pub-4384458079001761, DIRECT, f08c47fec0942fa0
   ```

   Change the publisher id in `server/adstxt.js` if the account changes, then
   deploy. Check it is live at <https://gilded-paw.vercel.app/ads.txt> before
   asking AdSense to verify. If you would rather use the meta-tag route, set
   `VITE_ADSENSE_CLIENT` (step 4) and deploy — the app injects
   `<meta name="google-adsense-account">` for you.

3. **Create the two ad units.** Ads → By ad unit → Display ads.

   - *Chip cage* — responsive display. Copy its **data-ad-slot** number.
   - *Lobby banner* — responsive display (horizontal reads best). Copy its slot
     number.

   You do not need to paste any snippet into the HTML; the app builds the
   `<ins>` tags from the slot numbers.

4. **Set the environment variables in Vercel.**
   Project → Settings → Environment Variables → add these for Production (and
   Preview if you want ads there too):

   | Name | Value |
   | --- | --- |
   | `VITE_ADSENSE_CLIENT` | `ca-pub-1234567890123456` |
   | `VITE_ADSENSE_SLOT_CAGE` | the chip-cage slot number |
   | `VITE_ADSENSE_SLOT_LOBBY` | the lobby slot number |

   Redeploy afterwards (Deployments → ⋯ → Redeploy) so Vite bakes them into the
   bundle. These are public values: they end up in the JavaScript either way.

5. **Request review.** AdSense → Sites → your site → Request review. Approval can
   take a few days. Ads only serve after approval; errors in the browser console
   until then (`adsbygoogle.push() error: No slot size for availableWidth`) are
   normal on an unapproved site.

6. **Turn on rewarded ads (optional).** Once the site is approved, ask in
   AdSense for ad breaks / the Ad Placement API for the site. Nothing needs
   changing in the code: `rewardedAdsAvailable()` checks for `window.adBreak`,
   and the cage button switches from "Rewarded ads waiting on Google" to
   "Watch an ad · +500 chips" by itself on the next load.

## Testing locally

```sh
cp .env.example .env     # then fill in a test client + slot
bun run dev
```

Without a `.env` the ad units render nothing, which is the intended
development state. A quick way to confirm the reward path without Google is to
open the browser console and define a stub before the cage paints:

```js
window.adBreak = ({ adViewed, adBreakDone }) => { adViewed(); adBreakDone({ breakStatus: 'viewed' }) }
```

That makes the button live and pays out through the same code path the real API
uses.

## House rules for staying compliant

- Never click your own ads, and do not ask friends or players to click them. The
  room only ever pays chips for a **watched rewarded break**, never for a click.
- Do not place an ad unit where it can be mistaken for a button or a table
  control; both placements sit inside their own labelled `Advertisement` box.
- Keep the privacy policy reachable — it is linked in the footer at
  `/privacy.html` and must stay on the site for as long as ads run.
- EU/UK visitors need a consent message; AdSense offers one under
  Privacy & messaging → GDPR (and the newer IAB TCF message). Turn it on before
  serving ads in those regions.
