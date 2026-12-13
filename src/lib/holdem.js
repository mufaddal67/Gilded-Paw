// No-limit Texas Hold'em, three handed, with correct betting rounds, all-ins,
// uncalled-bet returns, side pots and split pots.
import { createDeck, shuffle } from './cards.js'
import { compareEval, evaluateBest } from './evaluator.js'
import { estimateEquity } from './equity.js'

export const SMALL_BLIND = 10
export const BIG_BLIND = 20
export const BUY_IN = 1000

export const PERSONAS = {
  fox: {
    name: 'Baroness Vega',
    avatar: 'fox',
    aggression: 1.18,
    lines: {
      raise: ['I raise. Do keep up.', 'More chips, darling.', 'Let us make this interesting.'],
      call: ['I suppose I can afford you.', 'Calling. For now.', 'Curious. I call.'],
      check: ['Your move, pet.', 'Check. Surprise me.', 'I shall wait.'],
      fold: ['Keep the pennies.', 'Not this hand, darling.', 'I fold. Reluctantly.'],
    },
  },
  otter: {
    name: 'Otto Otter',
    avatar: 'otter',
    aggression: 0.92,
    lines: {
      raise: ['Raise! Chip chip hooray.', 'Adding a few shells.', 'I like these cards.'],
      call: ['Yeah, alright.', 'I will float along.', 'Call. Splash.'],
      check: ['Check, check.', 'Your turn, friend.', 'Nothing from me.'],
      fold: ['Too rich for my fur.', 'Fold. I need a snack.', 'Nope, nope.'],
    },
  },
}

function freshSeat(seat) {
  return {
    ...seat,
    cards: [],
    folded: false,
    allIn: false,
    streetBet: 0,
    totalBet: 0,
    acted: false,
    lastAction: null,
    mood: 'neutral',
    rebuy: false,
    startStack: 0,
  }
}

export function createHoldemGame({ stack = BUY_IN } = {}) {
  return {
    seats: [
      freshSeat({ id: 'you', name: 'You', avatar: 'stag', isYou: true, stack }),
      freshSeat({ ...PERSONAS.fox, id: 'vega', isYou: false, stack: BUY_IN }),
      freshSeat({ ...PERSONAS.otter, id: 'otto', isYou: false, stack: BUY_IN }),
    ],
    button: -1,
    handNo: 0,
    street: 'preflop',
    board: [],
    deck: [],
    phase: 'idle', // idle | betting | handover
    currentBet: 0,
    minRaise: BIG_BLIND,
    toAct: null,
    result: null,
    log: [],
    noRaiseFor: new Set(),
  }
}

export function seatOf(game, id) {
  return game.seats.findIndex((s) => s.id === id)
}

export function totalPot(game) {
  return game.seats.reduce((sum, s) => sum + s.totalBet, 0)
}

function contribute(game, index, amount, label) {
  const seat = game.seats[index]
  const paid = Math.min(amount, seat.stack)
  seat.stack -= paid
  seat.streetBet += paid
  seat.totalBet += paid
  if (seat.stack === 0) seat.allIn = true
  if (label) seat.lastAction = label
  return paid
}

export function startHand(game) {
  game.handNo += 1
  game.button = (game.button + 1) % game.seats.length
  game.street = 'preflop'
  game.board = []
  game.deck = shuffle(createDeck())
  game.phase = 'betting'
  game.currentBet = 0
  game.minRaise = BIG_BLIND
  game.toAct = null
  game.result = null
  game.log = []
  game.noRaiseFor = new Set()

  for (const seat of game.seats) {
    // Bots top themselves up; a human short stack goes all-in instead, so
    // chips only ever come from the chip cage or a win.
    const rebuy = !seat.isYou && seat.stack < BIG_BLIND
    if (rebuy) seat.stack += BUY_IN
    Object.assign(seat, {
      cards: [], folded: false, allIn: false, streetBet: 0, totalBet: 0,
      acted: false, lastAction: null, mood: 'neutral', rebuy,
    })
    seat.startStack = seat.stack
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const seat of game.seats) seat.cards.push(game.deck.pop())
  }

  const sb = (game.button + 1) % game.seats.length
  const bb = (game.button + 2) % game.seats.length
  contribute(game, sb, SMALL_BLIND, 'Small blind')
  contribute(game, bb, BIG_BLIND, 'Big blind')
  game.currentBet = Math.max(...game.seats.map((s) => s.streetBet))

  advance(game, (bb + 1) % game.seats.length)
  return game
}

export function legalActions(game, index) {
  if (game.phase !== 'betting' || game.toAct !== index) return null
  const seat = game.seats[index]
  if (!seat || seat.folded || seat.allIn) return null

  const toCall = Math.max(0, game.currentBet - seat.streetBet)
  const maxTo = seat.streetBet + seat.stack
  const othersCanAct = game.seats.some(
    (other, i) => i !== index && !other.folded && !other.allIn,
  )
  const canRaise = othersCanAct && !game.noRaiseFor.has(index) && maxTo > game.currentBet
  const minRaiseTo = Math.min(maxTo, Math.max(game.currentBet + game.minRaise, BIG_BLIND))

  return {
    toCall: Math.min(toCall, seat.stack),
    canCheck: toCall === 0,
    canCall: toCall > 0,
    canRaise,
    minRaiseTo,
    maxRaiseTo: maxTo,
    pot: totalPot(game),
    stack: seat.stack,
  }
}

export function applyAction(game, index, action) {
  const legal = legalActions(game, index)
  if (!legal) return false
  const seat = game.seats[index]

  if (action.type === 'fold') {
    seat.folded = true
    seat.acted = true
    seat.lastAction = 'Fold'
    seat.mood = 'sad'
    game.log.push(`${seat.name} ${seat.isYou ? 'fold' : 'folds'}.`)
  } else if (action.type === 'check') {
    if (!legal.canCheck) return false
    seat.acted = true
    seat.lastAction = 'Check'
    game.log.push(`${seat.name} ${seat.isYou ? 'check' : 'checks'}.`)
  } else if (action.type === 'call') {
    if (legal.toCall === 0) {
      seat.acted = true
      seat.lastAction = 'Check'
      game.log.push(`${seat.name} ${seat.isYou ? 'check' : 'checks'}.`)
    } else {
      const paid = contribute(game, index, legal.toCall)
      seat.acted = true
      seat.lastAction = seat.allIn ? `All in ${paid}` : `Call ${paid}`
      game.log.push(`${seat.name} ${seat.isYou ? 'call' : 'calls'} ${paid}.`)
    }
  } else if (action.type === 'raise') {
    let to = Math.round(Number(action.to))
    if (!Number.isFinite(to)) to = legal.minRaiseTo
    to = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, to))
    if (to <= game.currentBet) return applyAction(game, index, { type: 'call' })

    const previousBet = game.currentBet
    const previouslyActed = game.seats.filter((s) => s.acted && s !== seat && !s.folded && !s.allIn)
    contribute(game, index, to - seat.streetBet)
    const raiseSize = to - previousBet
    const fullRaise = raiseSize >= game.minRaise
    game.currentBet = to

    if (fullRaise) {
      game.minRaise = raiseSize
      game.noRaiseFor.clear()
    } else {
      // A short all-in raise does not reopen the betting for players who
      // already acted; they may only call or fold.
      for (const s of previouslyActed) game.noRaiseFor.add(game.seats.indexOf(s))
    }

    seat.acted = true
    for (const other of game.seats) {
      if (other !== seat && !other.folded && !other.allIn) other.acted = false
    }
    seat.lastAction = seat.allIn ? `All in ${to}` : previousBet === 0 ? `Bet ${to}` : `Raise ${to}`
    game.log.push(`${seat.name} ${previousBet === 0 ? (seat.isYou ? 'bet' : 'bets') : (seat.isYou ? 'raise to' : 'raises to')} ${to}.`)
  } else {
    return false
  }

  advance(game, (index + 1) % game.seats.length)
  return true
}

function needsAction(game, seat) {
  return !seat.folded && !seat.allIn && (!seat.acted || seat.streetBet < game.currentBet)
}

function advance(game, from) {
  const n = game.seats.length
  for (let guard = 0; guard < 40; guard++) {
    const live = game.seats.filter((s) => !s.folded)
    if (live.length === 1) {
      endByFold(game, live[0])
      return
    }

    const actors = game.seats.filter((s) => !s.folded && !s.allIn)
    if (actors.length <= 1) {
      const sole = actors[0]
      const soleNeeds = sole && (!sole.acted || sole.streetBet < game.currentBet)
      if (!soleNeeds && game.street !== 'preflop') {
        runOutBoard(game)
        return
      }
      if (!soleNeeds && game.street === 'preflop' && game.currentBet === 0) {
        runOutBoard(game)
        return
      }
    }

    let next = -1
    for (let k = 0; k < n; k++) {
      const idx = (from + k) % n
      if (needsAction(game, game.seats[idx])) {
        next = idx
        break
      }
    }
    if (next !== -1) {
      game.toAct = next
      game.phase = 'betting'
      return
    }

    if (game.street === 'river') {
      resolveShowdown(game)
      return
    }
    dealNextStreet(game)
    from = (game.button + 1) % n
  }
  resolveShowdown(game)
}

function dealNextStreet(game) {
  for (const seat of game.seats) {
    seat.streetBet = 0
    seat.acted = false
  }
  game.noRaiseFor.clear()
  game.currentBet = 0
  game.minRaise = BIG_BLIND
  game.toAct = null

  if (game.street === 'preflop') {
    game.street = 'flop'
    game.board.push(game.deck.pop(), game.deck.pop(), game.deck.pop())
  } else if (game.street === 'flop') {
    game.street = 'turn'
    game.board.push(game.deck.pop())
  } else if (game.street === 'turn') {
    game.street = 'river'
    game.board.push(game.deck.pop())
  }
}

function runOutBoard(game) {
  let guard = 0
  while (game.street !== 'river' && guard++ < 5) dealNextStreet(game)
  resolveShowdown(game)
}

function endByFold(game, winner) {
  const amount = totalPot(game)
  winner.stack += amount
  winner.mood = 'happy'
  game.phase = 'handover'
  game.toAct = null
  const index = game.seats.indexOf(winner)
  game.result = {
    type: 'fold',
    total: amount,
    board: game.board.slice(),
    winners: [{ index, name: winner.name, amount, detail: null }],
    hands: [],
    pots: [{ amount, winners: [index] }],
    summary: `${winner.name} wins ${amount} — everyone else folded.`,
  }
  game.log.push(`${winner.name} wins ${amount}.`)
}

function buildPots(seats) {
  const levels = [...new Set(seats.map((s) => s.totalBet).filter((v) => v > 0))].sort((a, b) => a - b)
  const pots = []
  let previous = 0
  for (const level of levels) {
    let amount = 0
    seats.forEach((seat) => {
      amount += Math.max(0, Math.min(seat.totalBet, level) - previous)
    })
    const eligible = seats
      .map((seat, index) => ({ seat, index }))
      .filter(({ seat }) => !seat.folded && seat.totalBet >= level)
      .map(({ index }) => index)
    if (amount > 0) pots.push({ amount, eligible, level })
    previous = level
  }

  // Pots with identical eligibility are one pot as far as the table is
  // concerned; show them merged so the display reads "Main" rather than
  // inventing a side pot that nobody can win separately.
  const merged = []
  for (const pot of pots) {
    const last = merged[merged.length - 1]
    // Money above every live hand's commitment (players who bet past the
    // all-ins and then folded) has nobody left to win it. It is dead money and
    // joins the highest pot a live hand can win; skipping it used to make
    // those chips vanish from the table.
    if (!pot.eligible.length && last) {
      last.amount += pot.amount
      continue
    }
    if (last && last.eligible.length === pot.eligible.length && last.eligible.every((i) => pot.eligible.includes(i))) {
      last.amount += pot.amount
    } else {
      merged.push({ ...pot, eligible: pot.eligible.slice() })
    }
  }
  return merged
}

function orderFromButton(index, button, n) {
  return (index - button - 1 + n) % n
}

export function resolveShowdown(game) {
  const n = game.seats.length
  const totalCommitted = totalPot(game)

  // Return the uncalled part of the largest bet before building pots.
  const contributions = game.seats.map((s) => s.totalBet)
  const sorted = [...contributions].sort((a, b) => b - a)
  if (sorted[0] > sorted[1]) {
    const topIndex = contributions.indexOf(sorted[0])
    const refund = sorted[0] - sorted[1]
    game.seats[topIndex].stack += refund
    game.seats[topIndex].totalBet -= refund
  }

  const scored = []
  game.seats.forEach((seat, index) => {
    if (seat.folded) return
    scored.push({
      index,
      seat,
      eval: evaluateBest([...seat.cards, ...game.board]),
    })
  })

  const pots = buildPots(game.seats)
  const winnings = new Map()
  const potDetails = []

  for (const pot of pots) {
    const eligible = scored.filter((entry) => pot.eligible.includes(entry.index))
    if (eligible.length === 0) continue
    let best = eligible[0]
    for (const entry of eligible) {
      if (compareEval(entry.eval, best.eval) > 0) best = entry
    }
    const winners = eligible
      .filter((entry) => compareEval(entry.eval, best.eval) === 0)
      .sort((a, b) => orderFromButton(a.index, game.button, n) - orderFromButton(b.index, game.button, n))
    const share = Math.floor(pot.amount / winners.length)
    let remainder = pot.amount - share * winners.length
    for (const winner of winners) {
      const amount = share + (remainder > 0 ? 1 : 0)
      if (remainder > 0) remainder--
      winnings.set(winner.index, (winnings.get(winner.index) || 0) + amount)
    }
    potDetails.push({
      amount: pot.amount,
      winners: winners.map((w) => w.index),
      detail: best.eval.detail,
    })
  }

  for (const [index, amount] of winnings) {
    game.seats[index].stack += amount
    game.seats[index].mood = 'happy'
  }
  for (const seat of game.seats) {
    if (!seat.folded && !winnings.has(game.seats.indexOf(seat))) seat.mood = 'sad'
  }

  const hands = scored.map((entry) => ({
    index: entry.index,
    name: entry.seat.name,
    cards: entry.seat.cards.slice(),
    detail: entry.eval.detail,
    catName: entry.eval.catName,
    best: entry.eval.cards.map((c) => `${c.rank}${c.suit}`),
    won: winnings.get(entry.index) || 0,
    folded: false,
  }))

  const winnerLines = [...winnings.entries()].map(([index, amount]) => ({
    index,
    name: game.seats[index].name,
    amount,
    detail: hands.find((h) => h.index === index)?.detail ?? null,
  }))

  const summary = winnings.size > 1
    ? `Split pot: ${winnerLines.map((w) => `${w.name} ${w.amount}`).join(', ')}`
    : `${winnerLines[0].name} wins ${winnerLines[0].amount} with ${winnerLines[0].detail}`

  game.phase = 'handover'
  game.toAct = null
  game.result = {
    type: 'showdown',
    total: totalCommitted,
    board: game.board.slice(),
    hands,
    pots: potDetails,
    winners: winnerLines,
    summary,
  }
  game.log.push(summary)
}

/* ------------------------------------------------------------------ */
/* The computer's table brain                                          */
/* ------------------------------------------------------------------ */

function clampRaise(game, legal, target) {
  return Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(target / 5) * 5))
}

export function decideBotAction(game, index) {
  const seat = game.seats[index]
  const legal = legalActions(game, index)
  if (!legal) return { type: 'check' }

  const opponents = game.seats.filter((s) => !s.folded && s !== seat).length
  if (opponents === 0) return { type: 'check' }

  const iterations = game.board.length === 0 ? 130 : 190
  const equity = estimateEquity(seat.cards, game.board, opponents, iterations)
  const aggression = seat.aggression ?? 1
  const noise = (Math.random() - 0.5) * 0.05
  const strength = equity + noise
  const pot = totalPot(game)
  const potOdds = legal.toCall > 0 ? legal.toCall / (pot + legal.toCall) : 0

  if (!legal.canRaise) {
    if (legal.toCall === 0) return { type: 'check' }
    return strength >= potOdds - 0.03 ? { type: 'call' } : { type: 'fold' }
  }

  if (legal.toCall === 0) {
    const potBet = Math.max(BIG_BLIND, Math.round(pot * 0.65))
    if (strength > 0.8) return { type: 'raise', to: clampRaise(game, legal, potBet) }
    if (strength > 0.62) return { type: 'raise', to: clampRaise(game, legal, potBet * 0.6) }
    if (strength > 0.4 && Math.random() < 0.16 * aggression) {
      return { type: 'raise', to: clampRaise(game, legal, BIG_BLIND * 2) }
    }
    return { type: 'check' }
  }

  if (strength > 0.82) return { type: 'raise', to: clampRaise(game, legal, game.currentBet + pot * 0.75) }
  if (strength >= potOdds + 0.05) {
    if (Math.random() < 0.18 * aggression) {
      return { type: 'raise', to: clampRaise(game, legal, game.currentBet + pot * 0.5) }
    }
    return { type: 'call' }
  }
  if (strength >= potOdds - 0.04 && Math.random() < 0.35) return { type: 'call' }
  if (Math.random() < 0.04 * aggression) return { type: 'raise', to: clampRaise(game, legal, game.currentBet + BIG_BLIND * 2) }
  return { type: 'fold' }
}

export function lineFor(game, index, actionType) {
  const seat = game.seats[index]
  const lines = seat.lines?.[actionType]
  if (!lines || lines.length === 0) return null
  return lines[Math.floor(Math.random() * lines.length)]
}
