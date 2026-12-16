// Google AdSense for the web build.
//
// Everything is configured from the environment, so the same bundle works in
// development (no ads), on Vercel previews and in production:
//
//   VITE_ADSENSE_CLIENT=ca-pub-0000000000000000
//   VITE_ADSENSE_SLOT_CAGE=1234567890      the unit inside the chip cage
//   VITE_ADSENSE_SLOT_LOBBY=0987654321     the unit under the lobby tables
//
// With no client id nothing is loaded and the UI simply leaves the ad space
// out. Ad units are rendered by src/ui/adslot.js.
//
// Rewarded chips use Google's Ad Placement API (window.adBreak), the only
// supported way to pay a player for watching an ad on the web. It is enabled
// per site by Google, so `rewardedAdsAvailable()` is false until then — the
// rest of the room keeps working and display ads still earn.

const CLIENT_RE = /^ca-pub-\d{10,20}$/
const SLOT_RE = /^\d{6,20}$/

const env = (import.meta.env ?? {})
// The site's own publisher id, so the tag and the account meta are present even
// on a deploy where the variable was never set. index.html carries the same id
// statically for the AdSense review crawler.
export const DEFAULT_CLIENT = 'ca-pub-4384458079001761'
const client = String(env.VITE_ADSENSE_CLIENT || DEFAULT_CLIENT).trim()

// AdSense rejected the site for "Google-served ads on screens without
// publisher content": the lobby, the chip cage and the tables are game screens,
// not content. Ads therefore run only on the static guides (public/guides/),
// and the game itself loads no ad code unless this is set to "on" — for
// example once Google approves the site for H5 game ads / rewarded breaks.
const appAds = String(env.VITE_ADSENSE_APP_ADS ?? '').trim().toLowerCase() === 'on'

/** True when the game screens may load AdSense at all. */
export function appAdsEnabled() {
  return appAds
}
export const CAGE_SLOT = String(env.VITE_ADSENSE_SLOT_CAGE ?? '').trim()
export const LOBBY_SLOT = String(env.VITE_ADSENSE_SLOT_LOBBY ?? '').trim()

/** The publisher id, when it looks like one. */
export function adsenseClient() {
  return CLIENT_RE.test(client) ? client : ''
}

export function adsenseEnabled(slot) {
  return Boolean(appAds && adsenseClient() && SLOT_RE.test(String(slot ?? '')))
}

let loader = null

/**
 * Injects the AdSense tag once. Resolves true when it is on the page, false
 * when ads are not configured or the script could not be fetched.
 */
export function loadAdsense() {
  const id = adsenseClient()
  if (!id || !appAds) return Promise.resolve(false)
  if (typeof document === 'undefined') return Promise.resolve(false)
  if (loader) return loader

  loader = new Promise((resolve) => {
    // AdSense objects to extra attributes on its own script tag, so look for it
    // by src instead of marking it.
    const existing = document.querySelector('script[src*="adsbygoogle.js"]')
    if (existing) {
      resolve(true)
      return
    }

    if (!document.querySelector('meta[name="google-adsense-account"]')) {
      const meta = document.createElement('meta')
      meta.name = 'google-adsense-account'
      meta.content = id
      document.head.append(meta)
    }

    const script = document.createElement('script')
    script.async = true
    script.crossOrigin = 'anonymous'
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(id)}`
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.head.append(script)
  })

  return loader
}

/** True once Google has enabled rewarded breaks for this site. */
export function rewardedAdsAvailable() {
  return typeof window !== 'undefined' && typeof window.adBreak === 'function'
}

let configured = false
let configPromise = null

function configureBreaks() {
  if (configured) return Promise.resolve()
  if (configPromise) return configPromise
  configPromise = new Promise((resolve) => {
    if (typeof window.adConfig !== 'function') {
      resolve()
      return
    }
    const timer = setTimeout(resolve, 3000)
    try {
      window.adConfig({
        preloadAdBreaks: 'on',
        sound: 'off',
        onReady: () => {
          configured = true
          clearTimeout(timer)
          resolve()
        },
      })
    } catch {
      clearTimeout(timer)
      resolve()
    }
  })
  return configPromise
}

/**
 * Plays a rewarded break. Resolves { rewarded, status } where status is the Ad
 * Placement API's breakStatus ('viewed', 'dismissed', 'notReady', …).
 */
export async function showRewardedBreak(name = 'chips') {
  if (!rewardedAdsAvailable()) return { rewarded: false, status: 'unsupported' }
  await configureBreaks()
  return new Promise((resolve) => {
    let viewed = false
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    try {
      window.adBreak({
        type: 'reward',
        name,
        beforeReward(showAd) {
          showAd()
        },
        adViewed() {
          viewed = true
        },
        adDismissed() {
          finish({ rewarded: viewed, status: 'dismissed' })
        },
        adBreakDone(info) {
          const status = info?.breakStatus ?? 'other'
          finish({ rewarded: viewed || status === 'viewed', status })
        },
      })
    } catch {
      finish({ rewarded: false, status: 'error' })
    }
  })
}
