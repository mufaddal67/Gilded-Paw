// Small helpers shared by the engine tests: readable cards, a stacked deck and
// a way to drive a table to the end of a hand without a server.
const RANKS = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, T: 10, J: 11, Q: 12, K: 13, A: 14 }

/** 'As' → { r: 14, s: 's' }, the server's compact card. */
export function card(text) {
  const rank = RANKS[text[0]]
  const suit = text[1]
  if (!rank || !'shdc'.includes(suit)) throw new Error(`Bad card ${text}`)
  return { r: rank, s: suit }
}

export const cards = (text) => text.trim().split(/\s+/).map(card)

/** 'As' → { rank: 14, suit: 's' }, the evaluator's card. */
export const hand = (text) => cards(text).map((c) => ({ rank: c.r, suit: c.s }))

/** A deck that deals `text` in order: the engines take cards with pop(). */
export const deckOf = (text) => cards(text).reverse()

/** Every chip at the table: stacks plus whatever is still in front of a seat. */
export function chipsInPlay(state, ids = Object.keys(state.seats)) {
  return ids.reduce((sum, id) => {
    const seat = state.seats[id]
    return sum + (seat ? seat.stack + (state.phase === 'showdown' ? 0 : seat.totalBet) : 0)
  }, 0)
}
