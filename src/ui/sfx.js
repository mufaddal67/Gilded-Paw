import { sound } from '../lib/sound.js'

/**
 * Every newly dealt card carries its animation delay inline, so the flick
 * lands in step with the card instead of all at once. One scrape of the felt
 * opens the deal; the rest is card on card.
 */
export function playDeals(root) {
  if (!root) return
  const cards = [...root.querySelectorAll('.card.enter')].slice(0, 12)
  if (!cards.length) return
  const delays = cards.map((card) => Number.parseFloat(card.style.animationDelay || '0') || 0)
  sound.scrape(Math.min(...delays))
  for (const delay of delays) sound.flip(delay)
}
