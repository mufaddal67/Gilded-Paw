// Server-side deck. Cards are stored compactly as { r, s } so a whole shoe
// fits in one JSON column.
export const SUITS = ['s', 'h', 'd', 'c']

export function randomInt(max) {
  if (max <= 0) return 0
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x100000000 / max) * max
  let value
  do {
    crypto.getRandomValues(buf)
    value = buf[0]
  } while (value >= limit)
  return value % max
}

export function newShoe(decks = 6) {
  const cards = []
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (let rank = 2; rank <= 14; rank++) cards.push({ r: rank, s: suit })
    }
  }
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const tmp = cards[i]
    cards[i] = cards[j]
    cards[j] = tmp
  }
  return cards
}

export function draw(shoe) {
  return shoe.pop() ?? { r: 2, s: 's' }
}

/** Blackjack value. Aces (stored as rank 14) start at eleven; handValue drops them to one. */
export function cardValue(card) {
  if (!card) return 0
  if (card.r === 14) return 11
  if (card.r >= 10) return 10
  return card.r
}

/** Total plus whether an ace is still counted as eleven. */
export function handValue(cards) {
  let total = 0
  let aces = 0
  for (const card of cards) {
    total += cardValue(card)
    if (card.r === 14) aces++
  }
  while (total > 21 && aces > 0) {
    total -= 10
    aces--
  }
  // Any ace still counted as eleven makes the hand soft.
  return { total, soft: aces > 0, aces }
}

export function isBlackjack(cards) {
  return cards.length === 2 && handValue(cards).total === 21
}

export function cardText(card) {
  const ranks = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }
  const suits = { s: '♠', h: '♥', d: '♦', c: '♣' }
  return `${ranks[card.r] ?? card.r}${suits[card.s]}`
}
