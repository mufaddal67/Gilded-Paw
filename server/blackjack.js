// Server-dealt blackjack for the online table. Deliberately small: one hand per
// seat, hit or stand, dealer stands on all 17s. The client never sees the hole
// card until the round is settled, so the shoe stays honest.
import { newShoe, draw, handValue, isBlackjack, cardValue } from './cards.js'
import { bad } from './errors.js'

export const MIN_BET = 10
export const MAX_BET = 500
export const MAX_SEATS = 4
export const DECKS = 6

export function freshState() {
  return {
    phase: 'betting',
    shoe: [],
    dealer: [],
    hole: true,
    turn: null,
    turnAt: 0,
    round: 0,
    order: [],
    seats: {},
    log: [],
    updated: 0,
  }
}

/** One seat's saved state. Bets survive between rounds, hands do not. */
export function seatOf(state, userId) {
  if (!state.seats[userId]) {
    state.seats[userId] = { bet: 0, cards: [], done: false, result: null, delta: 0 }
  }
  return state.seats[userId]
}

export function dropSeat(state, userId) {
  if (state.seats[userId] && state.phase === 'acting') {
    state.seats[userId].done = true
    state.seats[userId].result = 'left'
  }
}

export function placeBet(state, userId, amount, chips) {
  if (state.phase !== 'betting') throw bad('The cards are already out.')
  const bet = Math.round(Number(amount) || 0)
  // Zero takes the bet back off the felt; anything else has to clear the minimum.
  if (bet === 0) {
    seatOf(state, userId).bet = 0
    return 0
  }
  if (!Number.isFinite(bet) || bet < MIN_BET) throw bad(`The table minimum is ${MIN_BET}.`)
  if (bet > MAX_BET) throw bad(`The table maximum is ${MAX_BET}.`)
  if (bet > chips) throw bad('Not enough chips for that bet.')
  seatOf(state, userId).bet = bet
  return bet
}

function note(state, line) {
  state.log = [...state.log.slice(-5), line]
}

function nextTurn(state) {
  for (const id of state.order) {
    const seat = state.seats[id]
    if (seat && !seat.done) return id
  }
  return null
}

/**
 * Deals a round to every seat with a live bet. Returns the bets it accepted so
 * the caller can take the chips before the cards leave the shoe.
 */
export function startRound(state, bets) {
  if (state.phase !== 'betting') throw bad('Finish this hand first.')
  const players = bets.filter((entry) => entry.bet >= MIN_BET)
  if (!players.length) throw bad('Everyone needs a bet before the deal.')

  if (state.shoe.length < 78) state.shoe = newShoe(DECKS)
  state.round += 1
  state.dealer = []
  state.hole = true
  state.log = []
  state.order = players.map((entry) => entry.id)

  for (const [id, seat] of Object.entries(state.seats)) {
    seat.cards = []
    seat.done = false
    seat.result = null
    seat.delta = 0
    if (!state.order.includes(id)) seat.bet = 0
  }

  for (const entry of players) state.seats[entry.id].bet = entry.bet

  // Two cards each, then the dealer's up card and hole card.
  for (let pass = 0; pass < 2; pass++) {
    for (const id of state.order) state.seats[id].cards.push(draw(state.shoe))
  }
  state.dealer.push(draw(state.shoe), draw(state.shoe))
  note(state, `Round ${state.round} dealt.`)

  for (const id of state.order) {
    if (isBlackjack(state.seats[id].cards)) {
      state.seats[id].done = true
      state.seats[id].result = 'blackjack'
      note(state, 'A natural 21 hits the felt.')
    }
  }

  state.turn = nextTurn(state)
  state.turnAt = Date.now()
  state.phase = state.turn ? 'acting' : 'dealer'
  return players
}

export function act(state, userId, action) {
  if (state.phase !== 'acting') throw bad('No hand in play.')
  if (state.turn !== userId) throw bad('Wait for your turn.')
  const seat = state.seats[userId]
  if (!seat || seat.done) throw bad('Your hand is already finished.')

  if (action === 'hit') {
    seat.cards.push(draw(state.shoe))
    const { total } = handValue(seat.cards)
    if (total > 21) {
      seat.done = true
      seat.result = 'bust'
      note(state, 'Bust.')
    } else if (total === 21) {
      seat.done = true
    }
  } else if (action === 'stand') {
    seat.done = true
  } else {
    throw bad('Unknown action.')
  }

  state.turn = nextTurn(state)
  state.turnAt = Date.now()
  if (!state.turn) state.phase = 'dealer'
  return state
}

/** Dealer draws, then every seat is scored. Deltas are net of the bet. */
export function settle(state) {
  while (true) {
    const { total } = handValue(state.dealer)
    if (total >= 17) break
    state.dealer.push(draw(state.shoe))
  }
  state.hole = false
  const dealerTotal = handValue(state.dealer).total
  const dealerNatural = isBlackjack(state.dealer)

  for (const id of state.order) {
    const seat = state.seats[id]
    if (!seat) continue
    if (seat.result === 'left') {
      seat.delta = -seat.bet
      continue
    }
    const { total } = handValue(seat.cards)
    const natural = isBlackjack(seat.cards)

    if (total > 21) {
      seat.result = 'bust'
      seat.delta = -seat.bet
    } else if (natural && dealerNatural) {
      seat.result = 'push'
      seat.delta = 0
    } else if (natural) {
      seat.result = 'blackjack'
      seat.delta = Math.round(seat.bet * 1.5)
    } else if (dealerNatural) {
      seat.result = 'lose'
      seat.delta = -seat.bet
    } else if (dealerTotal > 21 || total > dealerTotal) {
      seat.result = 'win'
      seat.delta = seat.bet
    } else if (total === dealerTotal) {
      seat.result = 'push'
      seat.delta = 0
    } else {
      seat.result = 'lose'
      seat.delta = -seat.bet
    }
  }

  state.phase = 'betting'
  state.turn = null
  state.hole = false
  note(state, dealerTotal > 21 ? 'Dealer busts.' : `Dealer stands on ${dealerTotal}.`)
  return state
}

/** Shown to the table: everyone's cards, the dealer's up card while playing. */
export function publicState(state) {
  const seats = {}
  for (const [id, seat] of Object.entries(state.seats)) {
    seats[id] = {
      bet: seat.bet,
      cards: seat.cards,
      done: seat.done,
      result: seat.result,
      delta: seat.delta,
      total: seat.cards.length ? handValue(seat.cards).total : null,
    }
  }
  const dealerCards = state.hole ? state.dealer.slice(0, 1) : state.dealer
  return {
    phase: state.phase,
    turn: state.turn,
    round: state.round,
    order: state.order,
    seats,
    dealer: {
      cards: dealerCards,
      hidden: state.hole && state.dealer.length > 1,
      total: state.hole ? cardValue(state.dealer[0]) : handValue(state.dealer).total,
    },
    log: state.log,
    shoeLeft: state.shoe.length,
  }
}
