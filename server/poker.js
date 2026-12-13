// Shared card and hand helpers for the online poker tables. The server stores
// cards compactly as { r, s }; the evaluator (shared with the single-player
// tables) speaks { rank, suit }, so every hand is converted once, here.
import { newShoe } from './cards.js'
import { evaluate5, evaluateBest, compareEval } from '../src/lib/evaluator.js'

export const toHand = (cards) => cards.map((card) => ({ rank: card.r, suit: card.s }))

export function newDeck() {
  return newShoe(1)
}

export const bestOf = (cards) => evaluateBest(toHand(cards))
export const fiveOf = (cards) => evaluate5(toHand(cards))

export { compareEval }

export const potOf = (state) =>
  Object.values(state.seats).reduce((sum, seat) => sum + (seat.totalBet || 0), 0)

/** Gives back the part of a bet the other player could not match. */
export function refundUncalled(state) {
  const [a, b] = state.order.map((id) => state.seats[id])
  if (!a || !b || a.totalBet === b.totalBet) return 0
  const higher = a.totalBet > b.totalBet ? a : b
  const refund = Math.abs(a.totalBet - b.totalBet)
  higher.stack += refund
  higher.totalBet -= refund
  return refund
}

/** Cards a viewer may see: their own, a folded player's, or everyone at showdown. */
export function visibleTo(state, seat, viewerId) {
  return seat.id === viewerId || state.reveal || seat.folded
}

export function hiddenSeat(seat, viewerId, state) {
  const show = visibleTo(state, { ...seat, id: seat.id }, viewerId)
  return {
    login: seat.login,
    stack: seat.stack,
    streetBet: seat.streetBet,
    totalBet: seat.totalBet,
    folded: seat.folded,
    allIn: seat.allIn,
    acted: seat.acted,
    lastAction: seat.lastAction,
    won: seat.won ?? 0,
    delta: seat.delta ?? 0,
    reveal: show,
    cards: show ? seat.cards : [],
    hidden: show ? 0 : seat.cards.length,
  }
}

export const HISTORY_KEEP = 8

/**
 * Files the hand that just settled into `state.history`, newest first, so the
 * table can show the last few hands with every card. "It's rigged" is the
 * commonest complaint about any card room; the answer is letting players look
 * back at what actually happened. The table already reveals every hand when
 * one settles, so the record shows nothing the felt did not.
 */
export function recordHand(state) {
  const result = state.result
  if (!result) return
  const entry = {
    hand: state.hand,
    type: result.type,
    pot: result.pot,
    board: (result.board ?? []).slice(),
    summary: result.summary,
    hands: (result.hands ?? []).map((hand) => ({
      login: hand.login,
      cards: (hand.cards ?? []).slice(),
      folded: Boolean(hand.folded),
      detail: hand.detail ?? null,
      won: hand.won ?? 0,
    })),
  }
  state.history = [entry, ...(state.history ?? []).filter((old) => old.hand !== entry.hand)].slice(0, HISTORY_KEEP)
}
