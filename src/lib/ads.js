// Rewarded ads.
//
// There is no AdMob SDK in a browser: AdMob is an Android/iOS SDK. So the app
// talks to a very small bridge that a native shell (Capacitor, Cordova, a
// WebView wrapper, React Native WebView) installs on `window`:
//
//   window.GildedPawAds = {
//     // Resolve true only when the network paid the reward.
//     showRewarded(placement) { return Promise.resolve(true) }
//   }
//
// A Capacitor shell with @capacitor-community/admob implements it like this:
//
//   import { AdMob } from '@capacitor-community/admob'
//   window.GildedPawAds = {
//     async showRewarded(placement) {
//       await AdMob.prepareRewardVideoAd({ adId: 'ca-app-pub-…/…' })
//       const item = await AdMob.showRewardVideoAd()
//       return { rewarded: !!item, placement }
//     },
//   }
//
// In a plain browser there is no bridge, so `showRewarded` returns false and
// the chip cage shows its stand-in ad panel instead (src/ui/adbreak.js). Same
// button, same payout path — only the surface differs.
const BRIDGES = ['GildedPawAds', 'AdMobBridge']

export function nativeAds() {
  if (typeof window === 'undefined') return null
  for (const name of BRIDGES) {
    const bridge = window[name]
    if (bridge && typeof bridge.showRewarded === 'function') return bridge
  }
  return null
}

export function hasNativeAds() {
  return !!nativeAds()
}

/** Resolves true only when the ad was watched to the reward. */
export async function showRewarded(placement = 'chips') {
  const bridge = nativeAds()
  if (!bridge) return false
  try {
    const result = await bridge.showRewarded(placement)
    if (typeof result === 'boolean') return result
    return !!result?.rewarded
  } catch {
    return false
  }
}
