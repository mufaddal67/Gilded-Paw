// Five-card draw against the computer: ante, bet, one draw, bet, showdown.
import { createDeck, shuffle } from './cards.js'
import { compareEval, evaluate5 } from './evaluator.js'

export const ANTE = 20
export const MIN_BET = 20

function freshPlayer(extra = {}) {
  return {
    cards: [],
    stack: 0,
    streetBet: 0,
    totalBet: 0,
    acted: false,
    folded: false,
    allIn: false,
    drawCount: 0,
    discard: [],
    startStack: 0,
    ...extra,
  }
}

export function createDrawGame() {
  return {
    handNo: 0,
    phase: 'idle', // idle | bet1 | draw | bet2 | handover
    you: freshPlayer({ name: 'You' }),
    bot: freshPlayer({ name: 'Rusty Fox', avatar: 'fox', aggression: 1.05 }),
    botDiscard: [],
    pot: 0,
    currentBet: 0,
    toAct: null,
    deck: [],
    result: null,
    message: '',
    log: [],
  }
}

function potOf(game) {
  return game.you.totalBet + game.bot.totalBet
}

function otherKey(who) {
  return who === 'you' ? 'bot' : 'you'
}

function contribute(player, amount) {
  const paid = Math.min(amount, player.stack)
  player.stack -= paid
  player.streetBet += paid
  player.totalBet += paid
  if (player.stack === 0) player.allIn = true
  return paid
}

export function startHand(game, stack) {
  game.handNo += 1
  game.phase = 'bet1'
  game.deck = shuffle(createDeck())
  game.result = null
  game.log = []
  game.botDiscard = []
  game.message = 'Antes posted. Your bet.'
  game.currentBet = 0
  game.toAct = 'you'
  game.you = freshPlayer({ name: 'You', stack: Math.max(stack, 0) })
  // Only the fox's identity and stack carry over. Spreading the whole seat
  // kept the previous hand's cards, draw count and bets, so the bot played
  // its old five cards alongside the new deal.
  game.bot = freshPlayer({
    name: game.bot.name,
    avatar: game.bot.avatar,
    aggression: game.bot.aggression,
    stack: Math.max(game.bot.stack, 0),
  })

  // Only the fox gets a free rebuy; the player's stack is theirs to manage.
  if (game.bot.stack < ANTE + MIN_BET) game.bot.stack += 1000
  game.you.startStack = game.you.stack
  game.bot.startStack = game.bot.stack

  contribute(game.you, ANTE)
  contribute(game.bot, ANTE)

  for (let i = 0; i < 5; i++) {
    game.you.cards.push(game.deck.pop())
    game.bot.cards.push(game.deck.pop())
  }
  game.pot = potOf(game)
  game.you.acted = false
  game.bot.acted = false
  return game
}

export function drawActions(game, who = 'you') {
  if (game.phase !== 'bet1' && game.phase !== 'bet2') return null
  const player = game[who]
  if (player.folded || player.allIn || game.toAct !== who) return null
  const toCall = Math.max(0, game.currentBet - player.streetBet)
  const maxTo = player.streetBet + player.stack
  return {
    toCall: Math.min(toCall, player.stack),
    canCheck: toCall === 0,
    canCall: toCall > 0,
    canRaise: maxTo > game.currentBet,
    minRaiseTo: Math.min(maxTo, Math.max(game.currentBet + MIN_BET, MIN_BET)),
    maxRaiseTo: maxTo,
    pot: potOf(game),
    stack: player.stack,
  }
}

export function drawAct(game, who, action) {
  const legal = drawActions(game, who)
  if (!legal) return false
  const player = game[who]
  const other = game[otherKey(who)]

  if (action.type === 'fold') {
    player.folded = true
    player.acted = true
    game.log.push(`${player.name} ${who === 'you' ? 'fold' : 'folds'}.`)
    awardUncontested(game, other)
    return true
  }
  if (action.type === 'check') {
    if (!legal.canCheck) return false
    player.acted = true
  } else if (action.type === 'call') {
    if (legal.toCall === 0) {
      player.acted = true
    } else {
      contribute(player, legal.toCall)
      player.acted = true
      game.log.push(`${player.name} ${who === 'you' ? 'call' : 'calls'} ${legal.toCall}.`)
    }
  } else if (action.type === 'raise') {
    let to = Math.round(Number(action.to))
    if (!Number.isFinite(to)) to = legal.minRaiseTo
    to = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, to))
    if (to <= game.currentBet) {
      contribute(player, legal.toCall)
      player.acted = true
    } else {
      contribute(player, to - player.streetBet)
      game.currentBet = to
      player.acted = true
      other.acted = false
      game.log.push(`${player.name} ${who === 'you' ? 'raise to' : 'raises to'} ${to}.`)
    }
  } else {
    return false
  }

  game.pot = potOf(game)

  if (other.folded) {
    awardUncontested(game, player)
    return true
  }
  if (!other.allIn && (!other.acted || other.streetBet < game.currentBet)) {
    game.toAct = otherKey(who)
  } else if (!player.allIn && (!player.acted || player.streetBet < game.currentBet)) {
    game.toAct = who
  } else {
    completeRound(game)
  }
  return true
}

function completeRound(game) {
  game.toAct = null
  if (game.phase === 'bet1') {
    game.phase = 'draw'
    game.botDiscard = chooseBotDiscards(game.bot.cards)
    game.message = 'Click cards to discard, then draw.'
    return
  }
  if (game.phase === 'bet2') {
    showdown(game)
  }
}

export function drawCards(game, indices) {
  if (game.phase !== 'draw') return false
  const unique = [...new Set(indices)].filter((i) => i >= 0 && i < 5)
  const kept = game.you.cards.filter((_, i) => !unique.includes(i))
  const replacements = unique.map(() => game.deck.pop())
  game.you.cards = [...kept, ...replacements]
  game.you.drawCount = unique.length
  game.you.discard = unique

  const botKept = game.bot.cards.filter((_, i) => !game.botDiscard.includes(i))
  const botReplacements = game.botDiscard.map(() => game.deck.pop())
  game.bot.cards = [...botKept, ...botReplacements]
  game.bot.drawCount = game.botDiscard.length

  game.phase = 'bet2'
  game.currentBet = 0
  game.you.streetBet = 0
  game.bot.streetBet = 0
  game.you.acted = false
  game.bot.acted = false
  game.toAct = 'you'
  game.message = 'Second betting round.'
  game.log.push(`You drew ${unique.length}; ${game.bot.name} drew ${game.bot.drawCount}.`)

  if (game.you.allIn || game.bot.allIn) {
    showdown(game)
  }
  return true
}

function awardUncontested(game, winner) {
  const amount = potOf(game)
  winner.stack += amount
  game.phase = 'handover'
  game.toAct = null
  game.result = {
    type: 'fold',
    total: amount,
    winners: [{ key: otherKey(winner === game.you ? 'bot' : 'you'), amount }],
    summary: `${winner.name} wins ${amount} — the other hand folded.`,
    hands: [],
  }
  game.result.winners = [{ key: winner === game.you ? 'you' : 'bot', name: winner.name, amount, detail: null }]
  game.message = game.result.summary
}

function showdown(game) {
  const yours = evaluate5(game.you.cards)
  const theirs = evaluate5(game.bot.cards)
  const cmp = compareEval(yours, theirs)
  const pot = potOf(game)
  const result = {
    type: 'showdown',
    total: pot,
    total2: pot,
    yourHand: yours,
    botHand: theirs,
    winners: [],
    hands: [],
    summary: '',
  }

  if (cmp > 0) {
    game.you.stack += pot
    result.summary = `You win ${pot} with ${yours.detail}.`
    result.winners = [{ key: 'you', name: 'You', amount: pot, detail: yours.detail }]
  } else if (cmp < 0) {
    game.bot.stack += pot
    result.summary = `${game.bot.name} wins ${pot} with ${theirs.detail}.`
    result.winners = [{ key: 'bot', name: game.bot.name, amount: pot, detail: theirs.detail }]
  } else {
    const youShare = Math.ceil(pot / 2) // odd chip goes to the player first left of the button
    const botShare = pot - youShare
    game.you.stack += youShare
    game.bot.stack += botShare
    result.summary = `Split pot — both show ${yours.detail}.`
    result.winners = [
      { key: 'you', name: 'You', amount: youShare, detail: yours.detail },
      { key: 'bot', name: game.bot.name, amount: botShare, detail: theirs.detail },
    ]
  }

  game.phase = 'handover'
  game.toAct = null
  game.result = result
  game.message = result.summary
  game.log.push(result.summary)
}

/* ------------------------------------------------------------------ */
/* Computer draw and betting                                           */
/* ------------------------------------------------------------------ */

function hasFlushDraw(cards) {
  const counts = {}
  for (const c of cards) counts[c.suit] = (counts[c.suit] || 0) + 1
  return Object.values(counts).some((n) => n === 4)
}

function straightDraw(cards) {
  const ranks = [...new Set(cards.map((c) => c.rank))].sort((a, b) => a - b)
  if (ranks[0] === 2 && ranks.includes(14)) ranks.unshift(1)
  let best = 0
  for (let i = 0; i < ranks.length; i++) {
    let run = 1
    for (let j = i + 1; j < ranks.length; j++) {
      if (ranks[j] === ranks[j - 1] + 1) run++
      else break
    }
    best = Math.max(best, run)
  }
  return best
}

export function chooseBotDiscards(cards) {
  const ev = evaluate5(cards)
  const keep = (predicate) => cards.map((c, i) => (predicate(c, i) ? -1 : i)).filter((i) => i >= 0)

  if (ev.cat >= 4) return [] // straight or better is pat
  if (ev.cat === 3) {
    const trip = ev.tie[0]
    return keep((c) => c.rank === trip)
  }
  if (ev.cat === 2) {
    const pairs = [ev.tie[0], ev.tie[1]]
    return keep((c) => pairs.includes(c.rank))
  }
  if (ev.cat === 1) {
    const pair = ev.tie[0]
    const kickers = cards.filter((c) => c.rank !== pair).sort((a, b) => b.rank - a.rank)
    const useKicker = pair <= 10 && kickers[0] && kickers[0].rank >= 11
    return keep((c) => c.rank === pair || (useKicker && c === kickers[0]))
  }
  if (hasFlushDraw(cards)) {
    const counts = {}
    for (const c of cards) counts[c.suit] = (counts[c.suit] || 0) + 1
    const suit = Object.keys(counts).find((s) => counts[s] === 4)
    return keep((c) => c.suit !== suit)
  }
  if (straightDraw(cards) === 4) {
    const ranks = cards.map((c) => c.rank)
    // Discard the card that is not part of any four-card run.
    for (let drop = 0; drop < cards.length; drop++) {
      const rest = ranks.filter((_, i) => i !== drop)
      if (straightDraw(rest.map((rank) => ({ rank }))) === 4 || fourRun(rest)) return [drop]
    }
  }
  const sorted = cards.map((c, i) => ({ c, i })).sort((a, b) => b.c.rank - a.c.rank)
  const keepCount = sorted[1] && sorted[1].c.rank >= 10 ? 2 : 1
  const keepSet = new Set(sorted.slice(0, keepCount).map((x) => x.i))
  return cards.map((_, i) => i).filter((i) => !keepSet.has(i))
}

function fourRun(ranks) {
  const unique = [...new Set(ranks)].sort((a, b) => a - b)
  if (unique[0] === 2 && unique.includes(14)) unique.unshift(1)
  for (let i = 0; i + 3 < unique.length; i++) {
    if (unique[i + 3] - unique[i] <= 4 && unique[i + 3] - unique[i] >= 3) return true
  }
  return false
}

export function drawStrength(cards) {
  const ev = evaluate5(cards)
  let strength
  if (ev.cat === 0) strength = 0.16 + ((ev.tie[0] - 2) / 12) * 0.14
  else if (ev.cat === 1) strength = 0.46 + ((ev.tie[0] - 2) / 12) * 0.1
  else if (ev.cat === 2) strength = 0.68
  else if (ev.cat === 3) strength = 0.84
  else if (ev.cat === 4) strength = 0.9
  else if (ev.cat === 5) strength = 0.92
  else if (ev.cat === 6) strength = 0.97
  else strength = 0.99
  if (ev.cat <= 1 && hasFlushDraw(cards)) strength += 0.1
  if (ev.cat <= 1 && straightDraw(cards) === 4) strength += 0.06
  return Math.min(0.99, strength)
}

export function chooseBotDrawAction(game) {
  const legal = drawActions(game, 'bot')
  if (!legal) return { type: 'check' }
  const strength = drawStrength(game.bot.cards)
  const pot = potOf(game)
  const potOdds = legal.toCall > 0 ? legal.toCall / (pot + legal.toCall) : 0
  const noise = (Math.random() - 0.5) * 0.05
  const s = strength + noise

  if (!legal.canRaise) {
    if (legal.toCall === 0) return { type: 'check' }
    return s >= potOdds ? { type: 'call' } : { type: 'fold' }
  }
  if (legal.toCall === 0) {
    if (s > 0.8) return { type: 'raise', to: Math.min(legal.maxRaiseTo, 60) }
    if (s > 0.62) return { type: 'raise', to: legal.minRaiseTo }
    if (s > 0.45 && Math.random() < 0.12) return { type: 'raise', to: legal.minRaiseTo }
    return { type: 'check' }
  }
  if (s > 0.85) return { type: 'raise', to: Math.min(legal.maxRaiseTo, game.currentBet + 40) }
  if (s >= potOdds + 0.05) return { type: 'call' }
  if (s >= potOdds - 0.04 && Math.random() < 0.3) return { type: 'call' }
  return { type: 'fold' }
}
