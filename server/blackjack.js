// Server-dealt blackjack for the online table: hit, stand, double down on any
// first two cards (also after a split), split pairs up to four hands, split aces
// take one card each. Dealer stands on all 17s and peeks for a natural, so a
// doubled or split stake is never lost to a dealer blackjack. The client never
// sees the hole card until the round is settled, so the shoe stays honest.
import { newShoe, draw, handValue, isBlackjack, cardValue } from './cards.js'
import { bad } from './errors.js'

export const MIN_BET = 10
export const MAX_BET = 500
export const MAX_SEATS = 4
export const DECKS = 6
export const MAX_HANDS = 4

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
    state.seats[userId] = { bet: 0, stake: 0, cards: [], hands: [], active: 0, done: false, result: null, delta: 0 }
  }
  return state.seats[userId]
}

/**
 * A seat's hands this round. `bet` is the stake the player chose and keeps
 * between rounds; each hand carries its own bet, which a double or a split
 * adds to. A seat saved before splits existed holds its cards on the seat, so
 * that becomes its only hand.
 */
function handsOf(seat) {
  if (!Array.isArray(seat.hands)) {
    seat.hands = seat.cards?.length
      ? [{ cards: seat.cards, bet: seat.bet, done: seat.done, result: seat.result, delta: 0, doubled: false, split: false }]
      : []
    seat.active = 0
  }
  return seat.hands
}

/** Everything the seat has on the felt this round: the bet plus doubles and splits. */
export function stakeOf(seat) {
  const hands = handsOf(seat)
  return hands.length ? hands.reduce((sum, hand) => sum + hand.bet, 0) : seat.bet
}

function newHand(cards, bet, split = false) {
  return { cards, bet, done: false, result: null, delta: 0, doubled: false, split }
}

function currentHand(seat) {
  return handsOf(seat)[seat.active] ?? null
}

/** Moves to the seat's next unfinished hand, or closes the seat. */
function nextHand(seat) {
  const next = handsOf(seat).findIndex((hand) => !hand.done)
  if (next === -1) seat.done = true
  else seat.active = next
}

/** Closes a hand that cannot take another card: bust, 21, or split aces. */
function closeIfFinished(hand) {
  const { total } = handValue(hand.cards)
  if (total > 21) {
    hand.done = true
    hand.result = 'bust'
  } else if (total === 21) {
    hand.done = true
  }
}

/** What the player whose turn it is may do, given the chips behind them. */
export function options(state, userId, chips) {
  const none = { double: false, split: false }
  if (state.phase !== 'acting' || state.turn !== userId) return none
  const seat = state.seats[userId]
  const hand = seat && !seat.done ? currentHand(seat) : null
  if (!hand || hand.done || hand.cards.length !== 2) return none
  const covers = chips >= hand.bet
  return {
    double: covers,
    split: covers && handsOf(seat).length < MAX_HANDS && cardValue(hand.cards[0]) === cardValue(hand.cards[1]),
  }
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
    seat.hands = []
    seat.active = 0
    seat.stake = 0
    seat.done = false
    seat.result = null
    seat.delta = 0
    if (!state.order.includes(id)) seat.bet = 0
  }

  for (const entry of players) {
    const seat = state.seats[entry.id]
    seat.bet = entry.bet
    seat.stake = entry.bet
    seat.hands = [newHand([], entry.bet)]
  }

  // Two cards each, then the dealer's up card and hole card.
  for (let pass = 0; pass < 2; pass++) {
    for (const id of state.order) state.seats[id].hands[0].cards.push(draw(state.shoe))
  }
  state.dealer.push(draw(state.shoe), draw(state.shoe))
  note(state, `Round ${state.round} dealt.`)

  for (const id of state.order) {
    const seat = state.seats[id]
    seat.cards = seat.hands[0].cards
    if (isBlackjack(seat.cards)) {
      seat.done = true
      seat.hands[0].done = true
      seat.result = 'blackjack'
      note(state, 'A natural 21 hits the felt.')
    }
  }

  // The dealer peeks: a natural ends the round before anyone can double or split.
  if (isBlackjack(state.dealer)) {
    for (const id of state.order) {
      state.seats[id].done = true
      state.seats[id].hands[0].done = true
    }
    note(state, 'The dealer peeks: blackjack.')
  }

  state.turn = nextTurn(state)
  state.turnAt = Date.now()
  state.phase = state.turn ? 'acting' : 'dealer'
  return players
}

/**
 * One move for the player whose turn it is. Returns the extra chips a double
 * or a split put on the felt, which the caller takes from the account.
 */
export function act(state, userId, action, chips = Infinity) {
  if (state.phase !== 'acting') throw bad('No hand in play.')
  if (state.turn !== userId) throw bad('Wait for your turn.')
  const seat = state.seats[userId]
  if (!seat || seat.done) throw bad('Your hand is already finished.')
  const hand = currentHand(seat)
  if (!hand || hand.done) throw bad('Your hand is already finished.')
  let cost = 0

  if (action === 'hit') {
    hand.cards.push(draw(state.shoe))
    closeIfFinished(hand)
    if (hand.result === 'bust') note(state, 'Bust.')
  } else if (action === 'stand') {
    hand.done = true
  } else if (action === 'double') {
    if (!options(state, userId, chips).double) {
      throw bad(hand.cards.length !== 2 ? 'You can only double on your first two cards.' : 'Not enough chips to double.')
    }
    cost = hand.bet
    hand.bet *= 2
    hand.doubled = true
    hand.cards.push(draw(state.shoe))
    hand.done = true
    if (handValue(hand.cards).total > 21) hand.result = 'bust'
    note(state, hand.result === 'bust' ? 'Doubled and bust.' : 'Doubled down.')
  } else if (action === 'split') {
    if (!options(state, userId, chips).split) {
      if (hand.cards.length !== 2 || cardValue(hand.cards[0]) !== cardValue(hand.cards[1])) {
        throw bad('Only a pair can be split.')
      }
      throw bad(handsOf(seat).length >= MAX_HANDS ? `Four hands is the most a seat can play.` : 'Not enough chips to split.')
    }
    cost = hand.bet
    const aces = hand.cards[0].r === 14
    const extra = newHand([hand.cards.pop()], hand.bet, true)
    hand.split = true
    hand.cards.push(draw(state.shoe))
    extra.cards.push(draw(state.shoe))
    seat.hands.splice(seat.active + 1, 0, extra)
    if (aces) {
      // Split aces take one card each and stand.
      hand.done = true
      extra.done = true
    } else {
      closeIfFinished(hand)
      closeIfFinished(extra)
    }
    note(state, aces ? 'Aces split, one card each.' : 'Split.')
  } else {
    throw bad('Unknown action.')
  }

  seat.stake = stakeOf(seat)
  seat.cards = hand.cards
  nextHand(seat)
  // Every hand over 21 is already settled for this seat, whatever the dealer draws.
  if (seat.done && seat.hands.every((h) => h.result === 'bust')) seat.result = 'bust'
  advanceTurn(state)
  return cost
}

/** The 45-second clock: stands every hand the seat still has open. */
export function standAll(state, userId) {
  const seat = state.seats[userId]
  if (!seat) return
  for (const hand of handsOf(seat)) hand.done = true
  seat.done = true
  advanceTurn(state)
}

function advanceTurn(state) {
  const before = state.turn
  state.turn = nextTurn(state)
  if (state.turn !== before) state.turnAt = Date.now()
  if (!state.turn) state.phase = 'dealer'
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
    const hands = handsOf(seat)
    seat.stake = stakeOf(seat)
    if (seat.result === 'left') {
      for (const hand of hands) {
        hand.result = 'left'
        hand.delta = -hand.bet
      }
      seat.delta = -seat.stake
      continue
    }
    for (const hand of hands) scoreHand(hand, hand.split || hands.length > 1, dealerTotal, dealerNatural)
    seat.delta = hands.reduce((sum, hand) => sum + hand.delta, 0)
    seat.result = hands.length === 1
      ? hands[0].result
      : seat.delta > 0 ? 'win' : seat.delta < 0 ? 'lose' : 'push'
  }

  state.phase = 'betting'
  state.turn = null
  state.hole = false
  note(state, dealerTotal > 21 ? 'Dealer busts.' : `Dealer stands on ${dealerTotal}.`)
  return state
}

/** Deltas are net of the hand's bet. A split 21 is a plain win, not a natural. */
function scoreHand(hand, split, dealerTotal, dealerNatural) {
  const { total } = handValue(hand.cards)
  const natural = !split && isBlackjack(hand.cards)
  let result
  let delta
  if (total > 21) {
    result = 'bust'
    delta = -hand.bet
  } else if (natural && dealerNatural) {
    result = 'push'
    delta = 0
  } else if (natural) {
    result = 'blackjack'
    delta = Math.round(hand.bet * 1.5)
  } else if (dealerNatural) {
    result = 'lose'
    delta = -hand.bet
  } else if (dealerTotal > 21 || total > dealerTotal) {
    result = 'win'
    delta = hand.bet
  } else if (total === dealerTotal) {
    result = 'push'
    delta = 0
  } else {
    result = 'lose'
    delta = -hand.bet
  }
  hand.result = result
  hand.delta = delta
}

/** Shown to the table: everyone's cards, the dealer's up card while playing. */
export function publicState(state) {
  const seats = {}
  for (const [id, seat] of Object.entries(state.seats)) {
    const hands = handsOf(seat)
    seats[id] = {
      bet: seat.bet,
      stake: stakeOf(seat),
      active: seat.active ?? 0,
      hands: hands.map((hand) => ({
        cards: hand.cards,
        bet: hand.bet,
        done: hand.done,
        doubled: hand.doubled,
        result: hand.result,
        delta: hand.delta,
        total: hand.cards.length ? handValue(hand.cards).total : null,
      })),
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
