// Monte Carlo equity: how often a hand wins against N unknown random hands
// with the remaining board still to come.
import { cardId, createDeck } from './cards.js'
import { compareEval, evaluateBest } from './evaluator.js'

export function estimateEquity(hole, board, opponents = 1, iterations = 200) {
  const known = new Set([...hole, ...board].map(cardId))
  const deck = createDeck().filter((c) => !known.has(cardId(c)))
  const need = 5 - board.length + opponents * 2
  if (need > deck.length) return 0

  let wins = 0
  let ties = 0

  for (let it = 0; it < iterations; it++) {
    // Partial Fisher-Yates: only the first `need` slots need to be random.
    for (let k = 0; k < need; k++) {
      const j = k + Math.floor(Math.random() * (deck.length - k))
      const tmp = deck[k]
      deck[k] = deck[j]
      deck[j] = tmp
    }

    let p = 0
    const full = board.slice()
    while (full.length < 5) full.push(deck[p++])
    const mine = evaluateBest(hole.concat(full))

    let share = 1
    for (let o = 0; o < opponents; o++) {
      const opp = evaluateBest([deck[p++], deck[p++], ...full])
      const cmp = compareEval(opp, mine)
      if (cmp > 0) { share = 0; break }
      if (cmp === 0) share = Math.min(share, 0.5)
    }

    if (share === 1) wins++
    else if (share === 0.5) ties++
  }

  return (wins + ties * 0.5) / iterations
}
