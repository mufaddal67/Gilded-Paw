// Ad units for the room. A slot only renders when AdSense is configured (see
// src/lib/adsense.js); otherwise it returns an empty string and the caller
// leaves the space out, so nothing looks broken in development.
import { adsenseClient, adsenseEnabled, loadAdsense } from '../lib/adsense.js'
import { esc } from './dom.js'

/** Markup for one ad unit. Empty when that slot has no publisher configured. */
export function adSlotHTML({ slot, format = 'auto', layout = '', className = '', sticky = false }) {
  if (!adsenseEnabled(slot)) return ''
  const client = adsenseClient()
  return `<div class="ad-slot ${esc(className)}${sticky ? ' is-sticky' : ''}" data-ad-slot="${esc(slot)}">
    <span class="ad-label">Advertisement</span>
    <ins class="adsbygoogle"
         style="display:block"
         data-ad-client="${esc(client)}"
         data-ad-slot="${esc(slot)}"
         data-ad-format="${esc(format)}"
         ${layout ? `data-ad-layout="${esc(layout)}"` : ''}
         data-full-width-responsive="true"></ins>
  </div>`
}

/** Fills every ad unit under `root` that has not been filled yet. */
export async function wireAdSlots(root = document) {
  const slots = [...root.querySelectorAll('.ad-slot')]
  if (!slots.length) return
  const loaded = await loadAdsense()
  if (!loaded) return
  for (const slot of slots) {
    const ins = slot.querySelector('ins.adsbygoogle')
    if (!ins || ins.dataset.adFilled === '1') continue
    try {
      ;(window.adsbygoogle = window.adsbygoogle || []).push({})
      ins.dataset.adFilled = '1'
    } catch {
      /* a blocked or throttled script just leaves the space empty */
    }
  }
}
