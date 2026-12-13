// Heads-up five-card draw for the online table. Ante, one draw, two betting
// streets. Each player only ever sends the indices of the cards they throw
// away; the replacements come off the server's deck.
import { bad } from './errors.js'
import { draw } from './cards.js'
import { newDeck, fiveOf, compareEval, potOf, refundUncalled, hiddenSeat, recordHand } from './poker.js'

export const GAME = 'draw'
export const ANTE = 20
export const MIN_BET = 20
export const MAX_BET = 500
export const MAX_SEATS = 2
export const TIMEOUT_MS = 45_000

export function freshState() {
  return {
    phase: 'waiting', // waiting | betting | draw | showdown
    hand: 0,
    button: -1,
    deck: [],
    street: 1,
    currentBet: 0,
    minRaise: MIN_BET,
    turn: null,
    turnAt: 0,
    order: [],
    seats: {},
    draw: { pending: [], done: {} },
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
    discard: [], discardCount: 0, drawn: false,
  }
}

export function seatOf(state, id) {
  if (!state.seats[id]) state.seats[id] = emptySeat(id, '', 0)
  return state.seats[id]
}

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
    seat.discard = []
    seat.discardCount = 0
    seat.drawn = false
    seat.lastAction = null
  }
  return seat
}

export function startHand(state, players) {
  if (state.phase !== 'waiting' && state.phase !== 'showdown') throw bad('Finish this hand first.')
  if (players.length !== 2) throw bad('Heads-up draw needs two players. Invite a friend to the table.')
  const short = players.find((p) => Math.round(Number(p.chips) || 0) < ANTE)
  if (short) throw bad(`${short.login} needs at least ${ANTE} chips to post the ante.`)

  state.hand += 1
  state.button = (state.button + 1) % 2
  state.deck = newDeck()
  state.street = 1
  state.currentBet = 0
  state.minRaise = MIN_BET
  state.turn = null
  state.result = null
  state.reveal = false
  state.log = []
  state.draw = { pending: [], done: {} }

  const seated = [state.button, (state.button + 1) % 2].map((index) => players[index])
  state.order = seated.map((p) => p.id)
  state.seats = {}
  for (const player of seated) {
    state.seats[player.id] = emptySeat(player.id, player.login, Math.round(Number(player.chips) || 0))
  }

  for (let i = 0; i < 5; i++) {
    for (const id of state.order) state.seats[id].cards.push(draw(state.deck))
  }

  for (const id of state.order) commit(state, id, ANTE, 'Ante')

  note(state, `Hand ${state.hand}. Antes of ${ANTE} posted, five cards each.`)
  // A stack of exactly the ante is all in before the first bet, and an all-in
  // seat has no legal action: handing it the turn froze the table for good.
  // Nobody can bet against it, so go straight to the draw.
  if (state.order.some((id) => state.seats[id].allIn)) return beginDraw(state)
  state.phase = 'betting'
  state.turn = state.order[1] // the non-dealer bets first
  state.turnAt = Date.now()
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
    minRaiseTo: Math.min(maxTo, Math.max(state.currentBet + state.minRaise, MIN_BET)),
    maxRaiseTo: maxTo,
    pot: potOf(state),
    stack: seat.stack,
    currentBet: state.currentBet,
  }
}

export function act(state, id, action) {
  const legal = legalActions(state, id)
  if (!legal) throw bad(state.phase === 'betting' ? 'Wait for your turn.' : state.phase === 'draw' ? 'Choose your discards first.' : 'No hand in play.')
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
    if (state.street === 1) return beginDraw(state)
    return showdown(state)
  }

  // Walk the seats in turn order instead of scanning from the front of the
  // array, so a raise by the second player cannot make the first player's turn
  // get skipped (the old scan restarted at seat 0 every time).
  const start = state.turn ? state.order.indexOf(state.turn) : -1
  let next = null
  for (let i = 1; i <= state.order.length; i++) {
    const id = state.order[(start + i) % state.order.length]
    const seat = state.seats[id]
    if (seat && !seat.folded && !seat.allIn && (!seat.acted || seat.streetBet < state.currentBet)) {
      next = id
      break
    }
  }
  state.turn = next
  state.turnAt = Date.now()
  if (!state.turn) {
    if (state.street === 1) beginDraw(state)
    else showdown(state)
  }
}

function beginDraw(state) {
  state.phase = 'draw'
  state.turn = null
  state.turnAt = Date.now()
  state.currentBet = 0
  state.minRaise = MIN_BET
  for (const id of state.order) {
    const seat = state.seats[id]
    seat.streetBet = 0
    seat.acted = false
  }
  state.draw = {
    pending: state.order.filter((id) => state.seats[id] && !state.seats[id].folded),
    done: {},
  }
  note(state, 'The draw. Pick the cards you want to trade.')
  return state
}

/** Replaces the cards a player chose to throw away. */
export function discard(state, id, indices) {
  if (state.phase !== 'draw') throw bad('The draw is closed.')
  if (!state.draw.pending.includes(id)) throw bad('You already drew.')
  const seat = state.seats[id]
  if (!seat || seat.folded) throw bad('You are not in this hand.')

  const unique = [...new Set((Array.isArray(indices) ? indices : [])
    .map(Number)
    .filter((i) => Number.isInteger(i) && i >= 0 && i < seat.cards.length))]

  const kept = seat.cards.filter((_, index) => !unique.includes(index))
  const replacements = unique.map(() => draw(state.deck))
  seat.cards = [...kept, ...replacements]
  seat.discard = unique
  seat.discardCount = unique.length
  seat.drawn = true
  state.draw.done[id] = unique.length
  state.draw.pending = state.draw.pending.filter((pending) => pending !== id)
  note(state, `${seat.login} ${unique.length === 0 ? 'stands pat' : `draws ${unique.length}`}.`)
  if (!state.draw.pending.length) finishDraw(state)
  return state
}

function finishDraw(state) {
  state.street = 2
  state.currentBet = 0
  state.minRaise = MIN_BET
  for (const id of state.order) {
    const seat = state.seats[id]
    seat.streetBet = 0
    seat.acted = false
  }
  const allIn = state.order.some((id) => state.seats[id] && !state.seats[id].folded && state.seats[id].allIn)
  if (allIn) return showdown(state)
  state.phase = 'betting'
  state.turn = state.order[1]
  state.turnAt = Date.now()
  note(state, 'Second betting round.')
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
  state.reveal = true
  state.turn = null
  state.result = {
    type: 'fold',
    pot: amount,
    board: [],
    winners: [{ id: winnerId, login: winner.login, amount, detail: null }],
    hands: state.order.map((id) => {
      const seat = state.seats[id]
      return { id, login: seat.login, cards: seat.cards, folded: seat.folded, detail: null, won: seat.won }
    }),
    summary: `${winner.login} wins ${amount} — ${loser.login} folded.`,
  }
  note(state, state.result.summary)
  recordHand(state)
  return state
}

function showdown(state) {
  refundUncalled(state)
  const scored = state.order
    .filter((id) => state.seats[id] && !state.seats[id].folded)
    .map((id) => ({ id, seat: state.seats[id], eval: fiveOf(state.seats[id].cards) }))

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
  const detail = winners[0]?.eval.detail ?? null
  state.result = {
    type: 'showdown',
    pot: amount,
    board: [],
    winners: winners.map((w) => ({ id: w.id, login: w.seat.login, amount: w.seat.won, detail: w.eval.detail })),
    hands: state.order.map((id) => {
      const seat = state.seats[id]
      const entry = scored.find((s) => s.id === id)
      return { id, login: seat.login, cards: seat.cards, folded: seat.folded, detail: entry?.eval.detail ?? null, won: seat.won }
    }),
    summary: winners.length
      ? `${winners.map((w) => w.seat.login).join(' & ')} win${winners.length > 1 ? '' : 's'} ${amount} with ${detail}.`
      : 'The pot goes back to the table.',
  }
  note(state, state.result.summary)
  recordHand(state)
  return state
}

export function leave(state, id) {
  const seat = state.seats[id]
  if (!seat || (state.phase !== 'betting' && state.phase !== 'draw')) return
  if (seat.folded) return
  seat.folded = true
  seat.acted = true
  seat.lastAction = 'Left'
  note(state, `${seat.login} left the table.`)
  // Heads-up, a leaver always hands the pot to the other player. Leaving in
  // the draw used to wait for the stayer to draw, then open a betting round
  // on the leaver's turn, which nobody could ever take.
  state.draw.pending = state.draw.pending.filter((pending) => pending !== id)
  settleFold(state)
}

export function autoAct(state) {
  if (state.phase === 'draw') {
    if (!state.turnAt) state.turnAt = Date.now()
    if (!state.draw.pending.length) return false
    if (Date.now() - state.turnAt < TIMEOUT_MS) return false
    for (const id of state.draw.pending.slice()) {
      try {
        discard(state, id, [])
      } catch {
        /* the hand may have ended under us */
      }
    }
    return true
  }
  if (Date.now() - (state.turnAt ?? 0) < TIMEOUT_MS) return false
  if (state.phase !== 'betting' || !state.turn) return false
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
    const shown = hiddenSeat(seat, viewerId, state)
    seats[id] = {
      id,
      ...shown,
      discardCount: state.phase === 'draw' ? 0 : seat.discardCount,
      drewPat: seat.drawn && seat.discardCount === 0,
      drawSubmitted: state.phase === 'draw' ? !state.draw.pending.includes(id) : false,
    }
  }
  const legal = state.phase === 'betting' ? legalActions(state, viewerId) : null
  return {
    poker: {
      kind: 'draw',
      label: 'Five-Card Draw',
      phase: state.phase,
      hand: state.hand,
      street: state.street,
      streetLabel: state.phase === 'draw' ? 'The draw' : state.street === 1 ? 'First betting round' : 'Second betting round',
      board: [],
      pot: potOf(state),
      currentBet: state.currentBet,
      minRaise: state.minRaise,
      turn: state.turn,
      turnAt: state.turnAt,
      order: state.order,
      button: state.button,
      ante: ANTE,
      seats,
      legal,
      result: state.result,
      history: state.history ?? [],
      log: state.log,
      deckLeft: state.deck.length,
      drawPending: state.phase === 'draw' ? state.draw.pending : [],
    },
  }
}
