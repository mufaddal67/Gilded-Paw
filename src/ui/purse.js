import { chipStackHTML } from '../lib/chips.js'
import { fmt } from './dom.js'

/**
 * Your chips in full screen. Theatre mode hides the top bar, and the top bar
 * was the only place the balance lived, so on a phone you played blind. The
 * purse is a small pile of chips with the count above it, parked on the left
 * just above the action bar, next to where your own seat sits.
 *
 * It mirrors the header counter (main.js calls `show` with the same numbers),
 * so the two can never disagree, and it is only visible under
 * `body.is-theater`.
 */
export function createPurse(app, view) {
  const el = document.createElement('div')
  el.className = 'purse'
  el.setAttribute('role', 'status')
  el.setAttribute('aria-label', 'Your chips')
  el.innerHTML = '<b class="purse-value"></b><span class="purse-pile" aria-hidden="true"></span>'
  app.append(el)

  const valueEl = el.querySelector('.purse-value')
  const pileEl = el.querySelector('.purse-pile')
  let piled = null

  // Screens repaint several times a second and the action bar changes height
  // between betting, playing and the result, so the purse follows its top edge
  // rather than a fixed offset. One measurement per frame at most.
  let frame = 0
  const place = () => {
    frame = 0
    if (!document.body.classList.contains('is-theater')) return
    const dock = view.querySelector('.action-zone, .result-banner, .room-actions, .broke-panel')
    const top = dock ? dock.getBoundingClientRect().top : window.innerHeight
    el.style.setProperty('--purse-bottom', `${Math.max(12, window.innerHeight - top + 10)}px`)
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(place) }

  new MutationObserver(schedule).observe(view, { childList: true, subtree: true })
  new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['class'] })
  window.addEventListener('resize', schedule)

  return {
    /** `settled` is false while the header is still counting up or down. */
    show(value, settled = true) {
      valueEl.textContent = fmt(value)
      if (settled && value !== piled) {
        piled = value
        pileEl.innerHTML = chipStackHTML(value, { size: 'xs' })
      }
    },
  }
}
