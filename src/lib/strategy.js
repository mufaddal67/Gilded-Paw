// Blackjack basic strategy for the house rules used at this table:
// 6 decks, dealer stands on all 17s, double after split allowed,
// no surrender, split up to 4 hands.
import { handValue } from './blackjack.js'

function cardValue(card) {
  return card.rank === 14 ? 11 : Math.min(10, card.rank)
}

function pairPlan(value, up) {
  if (value === 11) return 'split'
  if (value === 10) return 'stand'
  if (value === 9) return up === 7 || up === 10 || up === 11 ? 'stand' : 'split'
  if (value === 8) return 'split'
  if (value === 7) return up <= 7 ? 'split' : 'hit'
  if (value === 6) return up >= 2 && up <= 6 ? 'split' : 'hit'
  if (value === 5) return up >= 2 && up <= 9 ? 'double' : 'hit'
  if (value === 4) return up === 5 || up === 6 ? 'split' : 'hit'
  return up >= 2 && up <= 7 ? 'split' : 'hit'
}

function hardPlan(total, up) {
  if (total <= 8) return 'hit'
  if (total === 9) return up >= 3 && up <= 6 ? 'double' : 'hit'
  if (total === 10) return up >= 2 && up <= 9 ? 'double' : 'hit'
  if (total === 11) return up >= 2 && up <= 10 ? 'double' : 'hit'
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit'
  if (total >= 13 && total <= 16) return up >= 2 && up <= 6 ? 'stand' : 'hit'
  return 'stand'
}

function softPlan(total, up) {
  if (total >= 19) return 'stand'
  if (total === 18) {
    if (up >= 3 && up <= 6) return 'double'
    if (up === 9 || up === 10 || up === 11) return 'hit'
    return 'stand'
  }
  if (total === 17) return up >= 3 && up <= 6 ? 'double' : 'hit'
  if (total === 15 || total === 16) return up >= 4 && up <= 6 ? 'double' : 'hit'
  return up >= 5 && up <= 6 ? 'double' : 'hit'
}

/** Returns 'hit' | 'stand' | 'double' | 'split'. */
export function advise(cards, dealerUpcard, { canDouble = true, canSplit = true } = {}) {
  const up = cardValue(dealerUpcard)
  const { total, soft } = handValue(cards)
  const isPair = cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1])

  let plan
  if (isPair && canSplit) plan = pairPlan(cardValue(cards[0]), up)
  else if (soft) plan = softPlan(total, up)
  else plan = hardPlan(total, up)

  if (plan === 'double' && !canDouble) plan = total >= 18 ? 'stand' : 'hit'
  if (plan === 'split' && !canSplit) {
    plan = soft ? softPlan(total, up) : hardPlan(total, up)
    if (plan === 'double' && !canDouble) plan = total >= 18 ? 'stand' : 'hit'
    if (plan === 'split') plan = 'hit'
  }
  return plan
}

export const ACTION_LABEL = {
  hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split',
}
