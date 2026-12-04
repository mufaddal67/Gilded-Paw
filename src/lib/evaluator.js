// Standard poker hand evaluation. A hand is scored by category first, then by
// up to five kickers, which is exactly the ranking used at a real table.
import { pluralRank, rankName } from './cards.js'

export const CATEGORIES = [
  'High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight',
  'Flush', 'Full house', 'Four of a kind', 'Straight flush',
]

const CAT = {
  HIGH: 0, PAIR: 1, TWO_PAIR: 2, TRIPS: 3, STRAIGHT: 4,
  FLUSH: 5, FULL_HOUSE: 6, QUADS: 7, STRAIGHT_FLUSH: 8,
}

function describe(cat, tie) {
  switch (cat) {
    case CAT.STRAIGHT_FLUSH:
      return tie[0] === 14 ? 'Royal flush' : `${rankName(tie[0])}-high straight flush`
    case CAT.QUADS: return `Four ${pluralRank(tie[0])}`
    case CAT.FULL_HOUSE: return `${pluralRank(tie[0])} full of ${pluralRank(tie[1])}`
    case CAT.FLUSH: return `${rankName(tie[0])}-high flush`
    case CAT.STRAIGHT: return `${rankName(tie[0])}-high straight`
    case CAT.TRIPS: return `Three ${pluralRank(tie[0])}`
    case CAT.TWO_PAIR: return `Two pair, ${pluralRank(tie[0])} and ${pluralRank(tie[1])}`
    case CAT.PAIR: return `Pair of ${pluralRank(tie[0])}`
    default: return `${rankName(tie[0])} high`
  }
}

function make(cat, tie, cards) {
  const padded = [0, 0, 0, 0, 0]
  for (let i = 0; i < tie.length && i < 5; i++) padded[i] = tie[i]
  return {
    cat,
    catName: CATEGORIES[cat],
    tie: padded,
    cards,
    detail: describe(cat, padded),
  }
}

export function evaluate5(cards) {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a)
  const flush = cards.every((c) => c.suit === cards[0].suit)

  const counts = new Map()
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1)
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])

  let straight = 0
  const unique = [...counts.keys()]
  if (unique.length === 5) {
    if (unique[0] - unique[4] === 4) straight = unique[0]
    else if (unique[0] === 14 && unique[1] === 5) straight = 5 // the wheel
  }

  if (flush && straight) return make(CAT.STRAIGHT_FLUSH, [straight], cards)
  if (groups[0][1] === 4) return make(CAT.QUADS, [groups[0][0], groups[1][0]], cards)
  if (groups[0][1] === 3 && groups[1][1] === 2) {
    return make(CAT.FULL_HOUSE, [groups[0][0], groups[1][0]], cards)
  }
  if (flush) return make(CAT.FLUSH, ranks, cards)
  if (straight) return make(CAT.STRAIGHT, [straight], cards)
  if (groups[0][1] === 3) {
    return make(CAT.TRIPS, [groups[0][0], groups[1][0], groups[2][0]], cards)
  }
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    return make(CAT.TWO_PAIR, [groups[0][0], groups[1][0], groups[2][0]], cards)
  }
  if (groups[0][1] === 2) {
    return make(CAT.PAIR, [groups[0][0], groups[1][0], groups[2][0], groups[3][0]], cards)
  }
  return make(CAT.HIGH, ranks, cards)
}

const comboCache = new Map()

function combinations(n, k) {
  const key = `${n}:${k}`
  if (comboCache.has(key)) return comboCache.get(key)
  const out = []
  const pick = (start, chosen) => {
    if (chosen.length === k) {
      out.push(chosen.slice())
      return
    }
    for (let i = start; i <= n - (k - chosen.length); i++) {
      chosen.push(i)
      pick(i + 1, chosen)
      chosen.pop()
    }
  }
  pick(0, [])
  comboCache.set(key, out)
  return out
}

export function compareEval(a, b) {
  if (!a) return b ? -1 : 0
  if (!b) return 1
  if (a.cat !== b.cat) return a.cat - b.cat
  for (let i = 0; i < a.tie.length; i++) {
    if (a.tie[i] !== b.tie[i]) return a.tie[i] - b.tie[i]
  }
  return 0
}

/** Best five-card hand from any 5, 6 or 7 cards. */
export function evaluateBest(cards) {
  if (cards.length < 5) throw new Error('Need at least five cards')
  if (cards.length === 5) return evaluate5(cards)
  const combos = combinations(cards.length, 5)
  let best = null
  for (const idx of combos) {
    const ev = evaluate5([cards[idx[0]], cards[idx[1]], cards[idx[2]], cards[idx[3]], cards[idx[4]]])
    if (!best || compareEval(ev, best) > 0) best = ev
  }
  return best
}

export const evaluate7 = evaluateBest
