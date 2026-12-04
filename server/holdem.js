// Heads-up no-limit Texas Hold'em for the online table. Blinds, four betting
// streets, all-ins and split pots; the hole cards stay on the server until a
// showdown or a fold, which is the only time a folded hand is shown.
import { bad } from './errors.js'
import { draw } from './cards.js'
import { newDeck, bestOf, compareEval, potOf, refundUncalled, hiddenSeat } from './poker.js'

export const GAME = 'holdem'
export const MIN_BET = 20
export const MAX_BET = 1000
export const MAX_SEATS = 2
export const SMALL_BLIND = 10
export const BIG_BLIND = 20
export const TIMEOUT_MS = 45_000

const STREET_LABEL = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River' }

export function freshState() {
  return {
    phase: 'waiting', // waiting | betting | showdown
    hand: 0,
    button: -1,
    deck: [],
    board: [],
    street: null,
    currentBet: 0,
    minRaise: BIG_BLIND,
    turn: null,
    turnAt: 0,
    order: [],
    seats: {},
    log: [],
    result: null,
    reveal: false,
  }
}

function note(state, line) {
  state.log = [...state.log.slice(-6), line]
}

function emptySeat(id, login, stack) {
  return {
    id, login, stack, cards: [], folded: false, allIn: false,
    streetBet: 0, totalBet: 0, acted: false, lastAction: null, won: 0, delta: 0,
  }
}

export function seatOf(state, id) {
  if (!state.seats[id]) state.seats[id] = emptySeat(id, '', 0)
  return state.seats[id]
}

/** Seats a player, or refreshes the chips they have between hands. */
export function join(state, player) {
  const seat = seatOf(state, player.id)
  seat.login = player.login
  if (state.phase === 'waiting') {
    seat.stack = Math.max(0, Math.round(Number(player.chips) || 0))
    seat.cards = []
    seat.folded = false
    seat.allIn = false
    seat.won = 0
    seat.delta = 0
    seat.lastAction = null
  }
  return seat
}

export function startHand(state, players) {
  if (state.phase !== 'waiting' && state.phase !== 'showdown') throw bad('Finish this hand first.')
  if (players.length !== 2) throw bad('Heads-up hold’em needs two players. Invite a friend to the table.')
  const short = players.find((p) => Math.round(Number(p.chips) || 0) < BIG_BLIND)
  if (short) throw bad(`${short.login} needs at least ${BIG_BLIND} chips to post the big blind.`)

  state.hand += 1
  state.button = (state.button + 1) % 2
  state.deck = newDeck()
  state.board = []
  state.street = 'preflop'
  state.currentBet = 0
  state.minRaise = BIG_BLIND
  state.turn = null
  state.result = null
  state.reveal = false
  state.log = []

  const seated = [state.button, (state.button + 1) % 2].map((index) => players[index])
  state.order = seated.map((p) => p.id)
  state.seats = {}
  for (const player of seated) {
    state.seats[player.id] = emptySeat(player.id, player.login, Math.round(Number(player.chips) || 0))
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const id of state.order) state.seats[id].cards.push(draw(state.deck))
  }

  const [sbId, bbId] = state.order
  commit(state, sbId, SMALL_BLIND, 'Small blind')
  commit(state, bbId, BIG_BLIND, 'Big blind')
  state.currentBet = BIG_BLIND
  state.phase = 'betting'
  state.turn = sbId // heads-up: the button posts the small blind and acts first
  state.turnAt = Date.now()
  note(state, `Hand ${state.hand}. ${state.seats[sbId].login} posts ${SMALL_BLIND}, ${state.seats[bbId].login} posts ${BIG_BLIND}.`)
  return state
}

function commit(state, id, amount, label) {
  const seat = state.seats[id]
  const paid = Math.min(Math.max(0, Math.round(amount)), seat.stack)
  seat.stack -= paid
  seat.streetBet += paid
  seat.totalBet += paid
  if (label) seat.lastAction = label
  if (seat.stack === 0) seat.allIn = true
  return paid
}

export function legalActions(state, id) {
  if (state.phase !== 'betting' || state.turn !== id) return null
  const seat = state.seats[id]
  if (!seat || seat.folded || seat.allIn) return null
  const toCall = Math.max(0, state.currentBet - seat.streetBet)
  const maxTo = seat.streetBet + seat.stack
  const othersCanAct = state.order.some((other) => {
    const s = state.seats[other]
    return other !== id && s && !s.folded && !s.allIn
  })
  return {
    toCall: Math.min(toCall, seat.stack),
    canCheck: toCall === 0,
    canCall: toCall > 0,
    canRaise: othersCanAct && maxTo > state.currentBet,
    minRaiseTo: Math.min(maxTo, Math.max(state.currentBet + state.minRaise, BIG_BLIND)),
    maxRaiseTo: maxTo,
    pot: potOf(state),
    stack: seat.stack,
    currentBet: state.currentBet,
  }
}

export function act(state, id, action) {
  const legal = legalActions(state, id)
  if (!legal) throw bad(state.phase === 'betting' ? 'Wait for your turn.' : 'No hand in play.')
  const seat = state.seats[id]
  const type = String(action?.type ?? '')

  if (type === 'fold') {
    seat.folded = true
    seat.acted = true
    seat.lastAction = 'Fold'
    note(state, `${seat.login} folds.`)
    return settleFold(state)
  }

  if (type === 'check') {
    if (!legal.canCheck) throw bad(`You are facing ${legal.toCall}. Call or fold.`)
    seat.acted = true
    seat.lastAction = 'Check'
    note(state, `${seat.login} checks.`)
  } else if (type === 'call') {
    if (legal.toCall === 0) {
      seat.acted = true
      seat.lastAction = 'Check'
      note(state, `${seat.login} checks.`)
    } else {
      const paid = commit(state, id, legal.toCall)
      seat.acted = true
      seat.lastAction = seat.allIn ? 'All in' : 'Call'
      note(state, `${seat.login} calls ${paid}.`)
    }
  } else if (type === 'raise') {
    let to = Math.round(Number(action.to))
    if (!Number.isFinite(to)) to = legal.minRaiseTo
    to = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, to))
    if (to <= state.currentBet) {
      const paid = commit(state, id, legal.toCall)
      seat.acted = true
      seat.lastAction = 'Call'
      note(state, `${seat.login} calls ${paid}.`)
    } else {
      const previous = state.currentBet
      commit(state, id, to - seat.streetBet)
      state.currentBet = to
      const size = to - previous
      if (size >= state.minRaise) state.minRaise = size
      const otherId = state.order.find((other) => other !== id)
      const other = otherId ? state.seats[otherId] : null
      if (other && !other.allIn) other.acted = false
      seat.acted = true
      seat.lastAction = previous === 0 ? `Bet ${to}` : `Raise ${to}`
      note(state, `${seat.login} ${previous === 0 ? 'bets' : 'raises to'} ${to}.`)
    }
  } else {
    throw bad('Unknown action.')
  }

  advance(state)
  return state
}

function advance(state) {
  const live = state.order.filter((id) => state.seats[id] && !state.seats[id].folded)
  if (live.length <= 1) return settleFold(state)

  const actors = live.filter((id) => !state.seats[id].allIn)
  const matched = live.every((id) => {
    const seat = state.seats[id]
    return seat.allIn || (seat.acted && seat.streetBet === state.currentBet)
  })

  if (matched || actors.length === 0) {
    if (actors.length <= 1 || state.street === 'river') return runOut(state)
    return nextStreet(state)
  }

  const next = state.order.find((id) => {
    const seat = state.seats[id]
    return seat && !seat.folded && !seat.allIn && (!seat.acted || seat.streetBet < state.currentBet)
  })
  state.turn = next ?? null
  state.turnAt = Date.now()
  if (!state.turn) runOut(state)
}

function nextStreet(state) {
  for (const id of state.order) {
    state.seats[id].streetBet = 0
    state.seats[id].acted = false
  }
  state.currentBet = 0
  state.minRaise = BIG_BLIND

  if (state.street === 'preflop') {
    state.street = 'flop'
    state.board.push(draw(state.deck), draw(state.deck), draw(state.deck))
  } else if (state.street === 'flop') {
    state.street = 'turn'
    state.board.push(draw(state.deck))
  } else {
    state.street = 'river'
    state.board.push(draw(state.deck))
  }

  const first = state.order[1] // the non-button acts first after the flop
  state.turn = first
  state.turnAt = Date.now()
  note(state, `${STREET_LABEL[state.street]}. ${state.seats[first].login} to act.`)
}

function runOut(state) {
  let guard = 0
  while (state.street !== 'river' && guard++ < 4) nextStreet(state)
  showdown(state)
}

function settleFold(state) {
  const live = state.order.filter((id) => state.seats[id] && !state.seats[id].folded)
  if (live.length !== 1) return null
  refundUncalled(state)
  const winnerId = live[0]
  const winner = state.seats[winnerId]
  const amount = potOf(state)
  winner.stack += amount
  winner.won = amount
  winner.delta = amount - winner.totalBet
  const loserId = state.order.find((id) => id !== winnerId)
  const loser = state.seats[loserId]
  loser.delta = -loser.totalBet

  state.phase = 'showdown'
  state.reveal = true // the folded hand is shown: that is the tell
  state.turn = null
  state.result = {
    type: 'fold',
    pot: amount,
    board: state.board.slice(),
    winners: [{ id: winnerId, login: winner.login, amount, detail: null }],
    hands: state.order.map((id) => {
      const seat = state.seats[id]
      return { id, login: seat.login, cards: seat.cards, folded: seat.folded, detail: null, won: seat.won }
    }),
    summary: `${winner.login} wins ${amount} — ${loser.login} folded.`,
  }
  note(state, state.result.summary)
  return state
}

function showdown(state) {
  refundUncalled(state)
  const scored = state.order
    .filter((id) => state.seats[id] && !state.seats[id].folded)
    .map((id) => ({ id, seat: state.seats[id], eval: bestOf([...state.seats[id].cards, ...state.board]) }))

  let winners = []
  if (scored.length) {
    let top = scored[0]
    for (const entry of scored) if (compareEval(entry.eval, top.eval) > 0) top = entry
    winners = scored.filter((entry) => compareEval(entry.eval, top.eval) === 0)
  }

  const amount = potOf(state)
  const share = winners.length ? Math.floor(amount / winners.length) : 0
  let extra = winners.length ? amount - share * winners.length : 0
  for (const winner of winners) {
    const payout = share + (extra > 0 ? 1 : 0)
    if (extra > 0) extra -= 1
    winner.seat.stack += payout
    winner.seat.won = payout
    winner.seat.delta = payout - winner.seat.totalBet
  }
  for (const id of state.order) {
    const seat = state.seats[id]
    if (!seat.won) seat.delta = -seat.totalBet
  }

  state.phase = 'showdown'
  state.reveal = true
  state.turn = null
  const winnerNames = winners.map((w) => w.seat.login).join(' & ')
  const detail = winners[0]?.eval.detail ?? null
  state.result = {
    type: 'showdown',
    pot: amount,
    board: state.board.slice(),
    winners: winners.map((w) => ({ id: w.id, login: w.seat.login, amount: w.seat.won, detail: w.eval.detail })),
    hands: state.order.map((id) => {
      const seat = state.seats[id]
      const entry = scored.find((s) => s.id === id)
      return { id, login: seat.login, cards: seat.cards, folded: seat.folded, detail: entry?.eval.detail ?? null, won: seat.won }
    }),
    summary: winners.length
      ? `${winnerNames} win${winners.length > 1 ? '' : 's'} ${amount} with ${detail}.`
      : 'The pot goes back to the table.',
  }
  note(state, state.result.summary)
  return state
}

/** Folds a player who walked away mid-hand, then settles if that ends it. */
export function leave(state, id) {
  const seat = state.seats[id]
  if (!seat || state.phase !== 'betting') return
  if (!seat.folded && !seat.allIn) {
    seat.folded = true
    seat.acted = true
    seat.lastAction = 'Left'
    note(state, `${seat.login} left the table.`)
    advance(state)
  }
}

/** Nobody should win by letting the clock run out. */
export function autoAct(state) {
  if (state.phase !== 'betting' || !state.turn) return false
  if (Date.now() - (state.turnAt ?? 0) < TIMEOUT_MS) return false
  const legal = legalActions(state, state.turn)
  if (!legal) return false
  try {
    act(state, state.turn, legal.canCheck ? { type: 'check' } : { type: 'fold' })
    return true
  } catch {
    return false
  }
}

export function publicState(state, viewerId) {
  const seats = {}
  for (const [id, seat] of Object.entries(state.seats)) {
    seats[id] = { id, ...hiddenSeat(seat, viewerId, state) }
  }
  const legal = state.phase === 'betting' ? legalActions(state, viewerId) : null
  const pot = potOf(state)
  return {
    poker: {
      kind: 'holdem',
      label: "Texas Hold'em",
      phase: state.phase,
      hand: state.hand,
      street: state.street,
      streetLabel: STREET_LABEL[state.street] ?? 'Waiting',
      board: state.board,
      pot,
      currentBet: state.currentBet,
      minRaise: state.minRaise,
      turn: state.turn,
      turnAt: state.turnAt,
      order: state.order,
      button: state.button,
      blinds: { small: SMALL_BLIND, big: BIG_BLIND },
      seats,
      legal,
      result: state.result,
      log: state.log,
      deckLeft: state.deck.length,
    },
  }
}

export function stackOf(state, id) {
  return state.seats[id]?.stack ?? null
}
