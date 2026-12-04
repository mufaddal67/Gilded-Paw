// Card model and shuffling. All randomness comes from the browser's CSPRNG.

export const SUITS = ['s', 'h', 'd', 'c']
export const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' }
export const SUIT_NAME = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }

const RANK_NAMES = {
  2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight',
  9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace',
}

export function rankName(rank) {
  return RANK_NAMES[rank] ?? String(rank)
}

export function pluralRank(rank) {
  const name = rankName(rank)
  return name === 'Six' ? 'Sixes' : name + 's'
}

export function rankLabel(rank) {
  return rank <= 10 ? String(rank) : rankName(rank)[0]
}

export function cardId(card) {
  return `${card.rank}${card.suit}`
}

export function cardText(card) {
  return `${rankLabel(card.rank)}${SUIT_SYMBOL[card.suit]}`
}

export function isRed(card) {
  return card.suit === 'h' || card.suit === 'd'
}

export function createDeck(decks = 1) {
  const cards = []
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (let rank = 2; rank <= 14; rank++) cards.push({ rank, suit })
    }
  }
  return cards
}

/** Uniform integer in [0, max) using rejection sampling (no modulo bias). */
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

export function randomFloat() {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0] / 0x100000000
}

export function shuffle(cards) {
  const out = cards.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}

export function total(cards) {
  return cards.reduce((sum, c) => sum + Math.min(10, c.rank), 0)
}
