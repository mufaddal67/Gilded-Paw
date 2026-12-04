import { sound } from '../lib/sound.js'

/**
 * Every newly dealt card carries its animation delay inline, so the flick
 * lands in step with the card instead of all at once.
 */
export function playDeals(root) {
  if (!root) return
  const cards = [...root.querySelectorAll('.card.enter')].slice(0, 12)
  for (const card of cards) {
    const delay = Number.parseFloat(card.style.animationDelay || '0') || 0
    sound.flip(delay)
  }
}
