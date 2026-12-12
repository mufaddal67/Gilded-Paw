// No-limit Texas Hold'em for the online table: up to five seats, with the house
// filling any chair a friend did not take. Blinds, four betting streets,
// all-ins, side pots and split pots. Hole cards stay on the server until a
// showdown or a fold; the folded hand is the one everyone gets to see.
import { bad } from './errors.js'
import { draw } from './cards.js'
import { newDeck, bestOf, compareEval, hiddenSeat, recordHand } from './poker.js'

export const GAME = 'holdem'
export const MIN_BET = 20
export const MAX_BET = 2000
export const MAX_SEATS = 5
export const SMALL_BLIND = 10
export const BIG_BLIND = 20
export const TIMEOUT_MS = 45_000
export const BOT_DELAY_MS = 400

/** The house players. They buy in fresh each hand; their chips are not real. */
export const BOTS = [
  { id: 'bot:vega', login: 'Baroness Vega', aggression: 1.15 },
  { id: 'bot:otto', login: 'Otto Otter', aggression: 0.95 },
  { id: 'bot:rusty', login: 'Rusty Fox', aggression: 1.05 },
  { id: 'bot:juniper', login: 'Juniper Jay', aggression: 0.9 },
]

const BOT_STACK = 1000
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

function emptySeat(id, login, stack, bot = false) {
  return {
    id, login, stack, bot, cards: [], folded: false, allIn: false, sittingOut: false,
    streetBet: 0, totalBet: 0, acted: false, lastAction: null, won: 0, delta: 0,
  }
}

export function seatOf(state, id) {
  if (!state.seats[id]) state.seats[id] = emptySeat(id, '', 0)
  return state.seats[id]
}

/** Adds a house player for every empty chair, so a lone host still has a game. */
function fillBots(state, humans) {
  const used = new Set(humans.map((human) => human.id))
  for (const bot of BOTS) {
    if (humans.length >= MAX_SEATS) break
    if (used.has(bot.id)) continue
    if (!state.seats[bot.id]) state.seats[bot.id] = emptySeat(bot.id, bot.login, BOT_STACK, true)
    humans.push({ id: bot.id, login: bot.login, bot: true })
  }
}

/** Seats a player between hands, and keeps the house chairs topped up. */
export function join(state, player) {
  const seat = seatOf(state, player.id)
  seat.login = player.login
  seat.bot = false
  if (state.phase === 'waiting') {
    seat.stack = Math.max(0, Math.round(Number(player.chips) || 0))
    seat.cards = []
    seat.folded = false
    seat.allIn = false
    seat.sittingOut = false
    seat.won = 0
    seat.delta = 0
    seat.lastAction = null
  }
  const humans = Object.values(state.seats).filter((s) => !s.bot)
  fillBots(state, humans)
  return seat
}

export function startHand(state, players) {
  if (state.phase !== 'waiting' && state.phase !== 'showdown') throw bad('Finish this hand first.')
  const humans = players
    .map((player) => ({
      id: player.id,
      login: player.login,
      chips: Math.max(0, Math.round(Number(player.chips) || 0)),
    }))
    .slice(0, MAX_SEATS)
  if (!humans.length) throw bad('Somebody has to sit down first.')

  state.hand += 1
  state.deck = newDeck()
  state.board = []
  state.street = 'preflop'
  state.currentBet = 0
  state.minRaise = BIG_BLIND
  state.turn = null
  state.result = null
  state.reveal = false
  state.log = []

  // Everybody keeps their chair in the display, even when they sit a hand out.
  state.seats = {}
  const active = []
  for (const human of humans) {
    const seat = emptySeat(human.id, human.login, human.chips)
    if (human.chips < BIG_BLIND || isAway(state, human.id)) {
      seat.sittingOut = true
      seat.folded = true
      seat.lastAction = isAway(state, human.id) ? 'Away' : 'Sitting out'
      state.seats[human.id] = seat
      continue
    }
    state.seats[human.id] = seat
    active.push(human.id)
  }

  if (!active.length) throw bad('Everyone is sitting out. Someone has to come back to deal.')

  // The house fills every other chair.
  for (const bot of BOTS) {
    if (active.length >= MAX_SEATS) break
    state.seats[bot.id] = emptySeat(bot.id, bot.login, BOT_STACK, true)
    active.push(bot.id)
  }

  if (active.length < 2) throw bad(`Two players are needed to deal. Someone needs ${BIG_BLIND} chips.`)

  const size = active.length
  state.button = (state.button + 1) % size
  state.order = Array.from({ length: size }, (_, offset) => active[(state.button + offset) % size])

  for (let pass = 0; pass < 2; pass++) {
    for (const id of state.order) state.seats[id].cards.push(draw(state.deck))
  }

  // Heads-up the button posts the small blind; with more seats the blinds sit
  // one and two chairs to its left and the action opens under the gun.
  const smallIndex = size === 2 ? 0 : 1
  const bigIndex = size === 2 ? 1 : 2
  const smallId = state.order[smallIndex]
  const bigId = state.order[bigIndex]
  commit(state, smallId, SMALL_BLIND, 'Small blind')
  commit(state, bigId, BIG_BLIND, 'Big blind')
  state.currentBet = BIG_BLIND
  state.phase = 'betting'
  state.turn = firstToAct(state, size === 2 ? 0 : 3)
  state.turnAt = Date.now()
  if (!state.turn) return runOut(state)
  note(state, `Hand ${state.hand}. ${state.seats[smallId].login} posts ${SMALL_BLIND}, ${state.seats[bigId].login} posts ${BIG_BLIND}.`)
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

const potOf = (state) => state.order.reduce((sum, id) => sum + (state.seats[id]?.totalBet ?? 0), 0)

function firstToAct(state, from) {
  const size = state.order.length
  for (let offset = 0; offset < size; offset++) {
    const seat = state.seats[state.order[(from + offset) % size]]
    if (seat && !seat.folded && !seat.allIn) return seat.id
  }
  return null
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

// A player the clock has acted for this many hands in a row is taken out of
// the next deal, so a closed tab stops paying blinds and stops making the
// table wait 45 seconds a street. Any action or "I'm back" clears it.
export const IDLE_SIT_OUT = 2

export function isAway(state, id) {
  return Boolean(state.away?.[id]) || (state.idle?.[id] ?? 0) >= IDLE_SIT_OUT
}

/** "Sit out next hand" and "I'm back". Takes effect at the next deal. */
export function setAway(state, id, away) {
  state.away = { ...(state.away ?? {}) }
  state.idle = { ...(state.idle ?? {}) }
  if (away) state.away[id] = true
  else {
    delete state.away[id]
    delete state.idle[id]
  }
  return state
}

export function act(state, id, action) {
  const legal = legalActions(state, id)
  if (!legal) throw bad(state.phase === 'betting' ? 'Wait for your turn.' : 'No hand in play.')
  const seat = state.seats[id]
  if (seat.bot) throw bad('That seat is played by the house.')
  applyAction(state, id, action, legal)
  if (state.idle?.[id]) delete state.idle[id]
  return state
}

function applyAction(state, id, action, legal) {
  const seat = state.seats[id]
  const type = String(action?.type ?? '')

  if (type === 'fold') {
    seat.folded = true
    seat.acted = true
    seat.lastAction = 'Fold'
    note(state, `${seat.login} folds.`)
    advance(state)
    return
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
      for (const otherId of state.order) {
        const other = state.seats[otherId]
        if (otherId !== id && other && !other.allIn) other.acted = false
      }
      seat.acted = true
      seat.lastAction = previous === 0 ? `Bet ${to}` : `Raise ${to}`
      note(state, `${seat.login} ${previous === 0 ? 'bets' : 'raises to'} ${to}.`)
    }
  } else {
    throw bad('Unknown action.')
  }

  advance(state)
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
    if (state.street === 'river' || actors.length <= 1) return runOut(state)
    return nextStreet(state)
  }

  const from = state.order.indexOf(state.turn)
  state.turn = firstToAct(state, (from + 1) % state.order.length)
  state.turnAt = Date.now()
  if (!state.turn) runOut(state)
}

function nextStreet(state) {
  for (const id of state.order) {
    const seat = state.seats[id]
    seat.streetBet = 0
    seat.acted = false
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

  const first = firstToAct(state, 1)
  state.turn = first
  state.turnAt = Date.now()
  if (first) note(state, `${STREET_LABEL[state.street]}. ${state.seats[first].login} to act.`)
}

function runOut(state) {
  let guard = 0
  while (state.street !== 'river' && guard++ < 4) nextStreet(state)
  showdown(state)
}

/** Gives back whatever the top bet had that nobody else could match. */
function refundUncalled(state) {
  const bets = state.order.map((id) => state.seats[id].totalBet).sort((a, b) => b - a)
  if (bets.length < 2 || bets[0] === bets[1]) return
  const top = state.order.find((id) => state.seats[id].totalBet === bets[0])
  if (!top) return
  const refund = bets[0] - bets[1]
  state.seats[top].stack += refund
  state.seats[top].totalBet -= refund
}

function buildPots(state) {
  const seats = state.order.map((id) => state.seats[id])
  const levels = [...new Set(seats.map((seat) => seat.totalBet).filter((value) => value > 0))].sort((a, b) => a - b)
  const pots = []
  let previous = 0
  for (const level of levels) {
    let amount = 0
    for (const seat of seats) amount += Math.max(0, Math.min(seat.totalBet, level) - previous)
    const eligible = state.order.filter((id) => !state.seats[id].folded && state.seats[id].totalBet >= level)
    if (amount > 0) pots.push({ amount, eligible, level })
    previous = level
  }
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
    if (last && last.eligible.length === pot.eligible.length && last.eligible.every((id) => pot.eligible.includes(id))) {
      last.amount += pot.amount
    } else {
      merged.push({ ...pot, eligible: pot.eligible.slice() })
    }
  }
  return merged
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
  for (const id of state.order) {
    const seat = state.seats[id]
    if (!seat.won) seat.delta = -seat.totalBet
    if (!seat.folded) seat.lastAction = seat.lastAction ?? 'Won without a showdown'
  }

  state.phase = 'showdown'
  state.reveal = true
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
    summary: `${winner.login} wins ${amount} — everyone else folded.`,
  }
  note(state, state.result.summary)
  recordHand(state)
  return state
}

function showdown(state) {
  refundUncalled(state)
  const scored = new Map()
  for (const id of state.order) {
    const seat = state.seats[id]
    if (!seat || seat.folded) continue
    scored.set(id, bestOf([...seat.cards, ...state.board]))
  }

  const amount = potOf(state)
  const winnings = new Map()
  const potDetails = []

  for (const pot of buildPots(state)) {
    const entries = pot.eligible
      .filter((id) => scored.has(id))
      .map((id) => ({ id, ev: scored.get(id) }))
    if (!entries.length) continue
    let best = entries[0]
    for (const entry of entries) if (compareEval(entry.ev, best.ev) > 0) best = entry
    // The odd chip goes to the first winner left of the button, as at the
    // single-player table; order[0] is the button itself, so it comes last.
    const size = state.order.length
    const fromButton = (id) => (state.order.indexOf(id) - 1 + size) % size
    const winners = entries
      .filter((entry) => compareEval(entry.ev, best.ev) === 0)
      .sort((a, b) => fromButton(a.id) - fromButton(b.id))
    const share = Math.floor(pot.amount / winners.length)
    let extra = pot.amount - share * winners.length
    for (const winner of winners) {
      const payout = share + (extra > 0 ? 1 : 0)
      if (extra > 0) extra -= 1
      winnings.set(winner.id, (winnings.get(winner.id) ?? 0) + payout)
    }
    potDetails.push({ amount: pot.amount, winners: winners.map((w) => w.id), detail: best.ev.detail })
  }

  for (const [id, payout] of winnings) {
    const seat = state.seats[id]
    seat.stack += payout
    seat.won = payout
    seat.delta = payout - seat.totalBet
  }
  for (const id of state.order) {
    const seat = state.seats[id]
    if (!seat.won) seat.delta = -seat.totalBet
  }

  state.phase = 'showdown'
  state.reveal = true
  state.turn = null
  const winnerIds = [...winnings.keys()]
  const detail = winnerIds.length ? scored.get(winnerIds[0])?.detail ?? null : null
  const names = winnerIds.map((id) => state.seats[id].login)
  state.result = {
    type: 'showdown',
    pot: amount,
    board: state.board.slice(),
    winners: winnerIds.map((id) => ({
      id,
      login: state.seats[id].login,
      amount: winnings.get(id),
      detail: scored.get(id)?.detail ?? null,
    })),
    hands: state.order.map((id) => {
      const seat = state.seats[id]
      return {
        id,
        login: seat.login,
        cards: seat.cards,
        folded: seat.folded,
        detail: scored.get(id)?.detail ?? null,
        won: seat.won,
      }
    }),
    summary: winnerIds.length
      ? `${names.join(' & ')} win${winnerIds.length > 1 ? '' : 's'} ${amount} with ${detail}.`
      : 'The pot goes back to the table.',
  }
  note(state, state.result.summary)
  recordHand(state)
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
    // advance() moves the turn on from whoever holds it, which is only right
    // when the leaver held it. Someone leaving out of turn must not skip the
    // player who is thinking; it can only end the hand by leaving one seat.
    if (state.turn === id) advance(state)
    else settleFold(state)
  }
}

/* -------------------------------------------------------------------------- */
/* The house players                                                          */
/* -------------------------------------------------------------------------- */

function preflopStrength(cards) {
  const [a, b] = cards.map((card) => card.r).sort((x, y) => y - x)
  const suited = cards[0].s === cards[1].s
  if (a === b) return a >= 10 ? 0.82 : a >= 7 ? 0.66 : 0.54
  let strength = 0.24 + (a - 2) / 12 * 0.2 + (b - 2) / 12 * 0.12
  if (a === 14 && b >= 10) strength += 0.12
  if (suited) strength += 0.05
  if (a - b === 1) strength += 0.04
  return Math.min(0.86, strength)
}

function handStrength(state, seat) {
  if (state.board.length < 3) return preflopStrength(seat.cards)
  const ev = bestOf([...seat.cards, ...state.board])
  const byCategory = [0.2, 0.45, 0.62, 0.78, 0.86, 0.9, 0.95, 0.98, 0.99]
  return byCategory[ev.cat] ?? 0.5
}

function botAction(state, id) {
  const seat = state.seats[id]
  const legal = legalActions(state, id)
  if (!legal) return { type: 'check' }
  const live = state.order.filter((other) => !state.seats[other].folded).length
  const strength = Math.min(0.99, handStrength(state, seat) + (Math.random() - 0.5) * 0.06)
  const potOdds = legal.toCall > 0 ? legal.toCall / (legal.pot + legal.toCall) : 0
  const aggression = BOTS.find((bot) => bot.id === id)?.aggression ?? 1

  if (!legal.canRaise) {
    if (legal.toCall === 0) return { type: 'check' }
    return strength >= potOdds - 0.02 ? { type: 'call' } : { type: 'fold' }
  }
  const raiseTo = (target) => ({
    type: 'raise',
    to: Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(target / 5) * 5)),
  })

  if (legal.toCall === 0) {
    if (strength > 0.78) return raiseTo(Math.round(legal.pot * 0.7))
    if (strength > 0.58) return raiseTo(Math.max(BIG_BLIND * 2, Math.round(legal.pot * 0.45)))
    if (strength > 0.4 && Math.random() < 0.14 * aggression) return raiseTo(BIG_BLIND * 2)
    return { type: 'check' }
  }

  if (strength > 0.85 && Math.random() < 0.7) return raiseTo(state.currentBet + Math.round(legal.pot * 0.6))
  if (strength >= potOdds + 0.04) {
    if (live === 2 && Math.random() < 0.12 * aggression) return raiseTo(state.currentBet + Math.round(legal.pot * 0.5))
    return { type: 'call' }
  }
  if (strength >= potOdds - 0.03 && Math.random() < 0.3) return { type: 'call' }
  if (Math.random() < 0.03 * aggression) return raiseTo(state.currentBet + BIG_BLIND * 3)
  return { type: 'fold' }
}

/**
 * Lets the house act, one chair per call and only after a short beat, so the
 * clients see each house move instead of a whole street at once.
 */
export function tick(state, now = Date.now()) {
  if (state.phase !== 'betting' || !state.turn) return false
  const seat = state.seats[state.turn]
  if (!seat?.bot) return false
  if (now - (state.turnAt ?? 0) < BOT_DELAY_MS) return false
  const legal = legalActions(state, state.turn)
  if (!legal) return false
  try {
    applyAction(state, state.turn, botAction(state, state.turn), legal)
    return true
  } catch {
    return false
  }
}

/** Nobody wins by letting the clock run out. */
export function autoAct(state) {
  if (state.phase !== 'betting' || !state.turn) return false
  if (state.seats[state.turn]?.bot) return false
  if (Date.now() - (state.turnAt ?? 0) < TIMEOUT_MS) return false
  const legal = legalActions(state, state.turn)
  if (!legal) return false
  const id = state.turn
  try {
    applyAction(state, state.turn, legal.canCheck ? { type: 'check' } : { type: 'fold' }, legal)
    // Count hands, not streets: one idle hand can time out on every street.
    state.idle = { ...(state.idle ?? {}) }
    if (state.idleHand?.[id] !== state.hand) {
      state.idle[id] = (state.idle[id] ?? 0) + 1
      state.idleHand = { ...(state.idleHand ?? {}), [id]: state.hand }
    }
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
  const players = Object.values(state.seats)
    .map((seat) => ({
      id: seat.id,
      login: seat.login,
      seat: state.order.indexOf(seat.id) === -1 ? Number.MAX_SAFE_INTEGER : state.order.indexOf(seat.id),
      bot: Boolean(seat.bot),
      stack: seat.stack,
      chips: seat.stack,
      sittingOut: Boolean(seat.sittingOut),
    }))
    .sort((a, b) => a.seat - b.seat || a.login.localeCompare(b.login))

  const legal = state.phase === 'betting' ? legalActions(state, viewerId) : null
  return {
    players,
    poker: {
      kind: 'holdem',
      label: "Texas Hold'em",
      phase: state.phase,
      hand: state.hand,
      street: state.street,
      streetLabel: STREET_LABEL[state.street] ?? 'Waiting',
      board: state.board,
      pot: potOf(state),
      currentBet: state.currentBet,
      minRaise: state.minRaise,
      turn: state.turn,
      turnAt: state.turnAt,
      order: state.order,
      button: state.button,
      blinds: { small: SMALL_BLIND, big: BIG_BLIND },
      away: isAway(state, viewerId),
      awayIdle: !state.away?.[viewerId] && isAway(state, viewerId),
      seats,
      legal,
      result: state.result,
      history: state.history ?? [],
      log: state.log,
      deckLeft: state.deck.length,
      maxSeats: MAX_SEATS,
      botSeats: Object.values(state.seats).filter((seat) => seat.bot).length,
    },
  }
}
