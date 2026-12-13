import {
  BIG_BLIND, applyAction, createHoldemGame, decideBotAction, legalActions,
  lineFor, startHand, totalPot,
} from '../lib/holdem.js'
import { cardId, pluralRank, rankName } from '../lib/cards.js'
import { evaluateBest } from '../lib/evaluator.js'
import { avatarHTML } from './characters.js'
import { beatLine, grumbleLine, smallTalk, voiceFor } from '../lib/banter.js'
import { speechHTML } from './speech.js'
import { betControlsHTML, cardHTML, chipsHTML, esc, fmt, wireBetControls } from './dom.js'
import { chipStackHTML, snapChips } from '../lib/chips.js'
import { sound } from '../lib/sound.js'
import { playDeals } from './sfx.js'
import { celebrateWin } from './celebrate.js'
import { fullscreenButtonHTML } from './fullscreen.js'
import { brokePanelHTML, wireBroke } from './broke.js'

const POSITIONS = ['pos-you', 'pos-left', 'pos-right']
const ACCESSORIES = { stag: ['bowtie'], fox: ['monocle', 'flower'], otter: ['shades'] }
const VOICES = { vega: 'vega', otto: 'otto' }
// A pot is worth a fuss once it is 15 big blinds or someone shoved.
const BIG_POT = 300
// Gap between one bot's line and the other's answer, and the odds of a bit
// of idle chatter when a new hand is dealt.
const REPLY_GAP = 1700
const SMALL_TALK_ODDS = 0.3

function preflopLabel(cards) {
  if (cards.length < 2) return 'Waiting'
  const [a, b] = cards
  if (a.rank === b.rank) return `Pocket ${pluralRank(a.rank)}`
  const high = a.rank > b.rank ? a : b
  const low = a.rank > b.rank ? b : a
  return `${rankName(high.rank)}-${rankName(low.rank)}`
}

export function mountHoldem(root, ctx) {
  const game = createHoldemGame({ stack: ctx.wallet.balance })
  let raiseTo = BIG_BLIND
  let raiseKey = ''
  let timer = null
  let turnToken = 0
  let disposed = false
  let seen = new Set()
  let seenBacks = new Set()
  let dealCursor = 0
  let celebrated = -1
  let bantered = -1
  const speechTimers = new Set()
  let chatterUntil = 0
  const MIN_STACK = BIG_BLIND
  let broke = ctx.wallet.balance < MIN_STACK

  const verb = () => (game.currentBet > 0 ? 'Raise to' : 'Bet')

  function commitWallet() {
    if (ctx.wallet.balance !== game.seats[0].stack) ctx.wallet.set(game.seats[0].stack)
  }

  function cardFor(card, options = {}) {
    const id = cardId(card)
    const enter = !seen.has(id)
    seen.add(id)
    const delay = enter ? dealCursor++ * 90 : 0
    return cardHTML(card, { ...options, enter, delay, flip: enter })
  }

  function winningIds() {
    const ids = new Set()
    if (game.result?.type === 'showdown') {
      for (const hand of game.result.hands) {
        if (hand.won > 0) for (const id of hand.best) ids.add(id)
      }
    }
    return ids
  }

  function seatHTML(index) {
    const seat = game.seats[index]
    const isTurn = game.phase === 'betting' && game.toAct === index
    const reveal = !!game.result && !seat.folded
    const hand = game.result?.hands?.find((h) => h.index === index)
    const best = new Set(hand?.best ?? [])
    const winIds = winningIds()
    const backKey = `${game.handNo}:${index}`
    const freshBack = !seenBacks.has(backKey)
    const cards = seat.cards.map((card) => {
      const show = seat.isYou || reveal
      if (!show) {
        return cardHTML(null, {
          back: true,
          size: seat.isYou ? 'md' : 'sm',
          dim: seat.folded,
          enter: freshBack,
          flip: freshBack,
          delay: freshBack ? dealCursor++ * 90 : 0,
        })
      }
      return cardFor(card, {
        size: seat.isYou ? 'md' : 'sm',
        dim: seat.folded,
        win: winIds.has(cardId(card)),
      })
    }).join('')
    if (freshBack) seenBacks.add(backKey)

    const tags = []
    if (seat.folded) tags.push('<span class="tag">folded</span>')
    if (seat.allIn) tags.push('<span class="tag gold">all in</span>')
    if (seat.isYou && game.board.length >= 3 && !seat.folded) {
      tags.push(`<span class="tag">${esc(evaluateBest([...seat.cards, ...game.board]).detail)}</span>`)
    }

    return `<div class="seat ${POSITIONS[index]} ${isTurn ? 'is-turn' : ''} ${seat.folded ? 'is-folded' : ''}" data-seat="${index}">
      <div class="seat-top">
        <span class="avatar-wrap ${seat.mood}">${avatarHTML(seat.avatar, seat.mood, ACCESSORIES[seat.avatar])}</span>
        <div class="seat-id">
          <strong>${esc(seat.name)}</strong>
          <span>${fmt(seat.stack)} chips</span>
        </div>
        ${game.button === index ? '<span class="dealer-btn" title="Dealer button">D</span>' : ''}
        ${seat.isYou ? '' : speechHTML(seat.line, seat.lineAt)}
      </div>
      <div class="seat-cards">${cards}</div>
      <div class="seat-foot">
        ${seat.streetBet > 0 ? `<span class="seat-bet">${chipStackHTML(seat.streetBet, { size: 'xs' })}<span class="bet-pill">${fmt(seat.streetBet)}</span></span>` : ''}
        ${tags.length ? `<span class="tag-row">${tags.join('')}</span>` : ''}
        ${hand && hand.won > 0 ? `<span class="tag win">+${fmt(hand.won)}</span>` : ''}
      </div>
    </div>`
  }

  function boardHTML() {
    const winIds = winningIds()
    let out = ''
    for (let i = 0; i < 5; i++) {
      const card = game.board[i]
      if (card) {
        out += `<div class="board-slot">${cardFor(card, { win: winIds.has(cardId(card)), flip: true })}</div>`
      } else {
        out += '<div class="board-slot empty-slot" aria-hidden="true"></div>'
      }
    }
    return out
  }

  function handNet(index) {
    const seat = game.seats[index]
    return seat.stack - (seat.startStack ?? seat.stack)
  }

  function netLine(net) {
    if (net > 0) return `You made ${fmt(net)} this hand`
    if (net < 0) return `You lost ${fmt(-net)} this hand`
    return 'You broke even this hand'
  }

  // Bots talk in speech bubbles above their avatars. `say` puts a line up
  // after a delay and repaints just that bubble, so a reply can land a beat
  // later without re-rendering the table under the player's fingers.
  function say(index, text, delay = 0) {
    if (!text) return
    const id = setTimeout(() => {
      speechTimers.delete(id)
      if (disposed) return
      const seat = game.seats[index]
      seat.line = text
      seat.lineAt = Date.now()
      const top = root.querySelector(`[data-seat="${index}"] .seat-top`)
      if (!top) return
      top.querySelector('.speech')?.remove()
      top.insertAdjacentHTML('beforeend', speechHTML(seat.line, seat.lineAt))
    }, delay)
    speechTimers.add(id)
  }

  function hush() {
    for (const id of speechTimers) clearTimeout(id)
    speechTimers.clear()
    chatterUntil = 0
    for (const seat of game.seats) seat.line = null
  }

  // Lines spoken one after another, each answering the last.
  function exchange(lines, start = 350) {
    const spoken = lines.filter(([, text]) => text)
    spoken.forEach(([index, text], k) => say(index, text, start + k * REPLY_GAP))
    if (spoken.length > 1) chatterUntil = Date.now() + start + spoken.length * REPLY_GAP + 800
  }

  // When a hand ends: if you won, the bots you beat react to you. If a bot
  // beat you, it gloats and the other bot may grumble at it. If the bots only
  // fought each other, the winner teases the loser and the loser answers.
  function banterForHand() {
    if (!game.result || bantered === game.handNo) return
    bantered = game.handNo
    const youNet = handNet(0)
    const shoved = game.seats.some((seat) => seat.allIn)
    const bots = [1, 2].map((index) => ({ index, seat: game.seats[index], net: handNet(index) }))
    const react = ({ index, seat, net }, result) => [index, voiceFor(seat.id).react({
      result,
      amount: Math.abs(net),
      big: shoved || Math.abs(net) >= BIG_POT,
      folded: game.seats[0].folded ? 'you' : seat.folded ? 'bot' : null,
    })]
    for (const bot of bots) bot.seat.line = null

    const winner = bots.find((bot) => bot.net > 0)
    const loser = bots.find((bot) => bot.net < 0)
    if (youNet > 0) {
      exchange(bots.filter((bot) => bot.net < 0).map((bot) => react(bot, 'lose')))
    } else if (youNet < 0 && winner) {
      const lines = [react(winner, 'win')]
      if (loser && Math.random() < 0.6) lines.push([loser.index, grumbleLine(loser.seat.id)])
      exchange(lines)
    } else if (winner && loser) {
      const pair = beatLine(winner.seat.id)
      if (pair) exchange([[winner.index, pair[0]], [loser.index, pair[1]]])
    }
  }

  function maybeSmallTalk(odds = SMALL_TALK_ODDS) {
    if (Math.random() >= odds) return
    const talk = smallTalk()
    if (!talk) return
    const [opener, line, reply] = talk
    const first = game.seats.findIndex((seat) => seat.id === opener)
    const second = game.seats.findIndex((seat) => !seat.isYou && seat.id !== opener)
    if (first < 0 || second < 0) return
    exchange([[first, line], [second, reply]], 500)
  }

  function resultPanel() {
    const result = game.result
    if (!result) return ''
    const net = handNet(0)
    const tone = net > 0 ? 'good' : net < 0 ? 'bad' : 'even'
    const handRows = game.seats.map((seat, index) => {
      const hand = result.hands?.find((h) => h.index === index)
      const detail = seat.folded
        ? 'Folded'
        : hand?.detail ?? (result.winners?.some((w) => w.index === index) ? 'Won without showdown' : '—')
      const seatNet = handNet(index)
      const amount = seatNet > 0 ? `+${fmt(seatNet)}` : seatNet < 0 ? `-${fmt(-seatNet)}` : '—'
      return `<div class="result-row ${seatNet > 0 ? 'won' : ''} ${seatNet < 0 ? 'lost' : ''} ${seat.folded ? 'folded' : ''}">
        <span>${esc(seat.name)}</span>
        <em>${esc(detail)}</em>
        <strong>${amount}</strong>
      </div>`
    }).join('')
    const sidePots = result.pots?.length > 1
      ? `<p class="side-pots">${result.pots.map((pot, i) => `${i === 0 ? 'Main' : `Side ${i}`}: ${fmt(pot.amount)}`).join(' · ')}</p>`
      : ''

    return `<div class="result-banner ${tone}">
      <div class="result-copy">
        <p class="kicker">${result.type === 'fold' ? 'Hand over' : 'Showdown'}</p>
        <h2>${netLine(net)}</h2>
        <p class="result-summary">${esc(result.summary)}</p>
        ${sidePots}
        <div class="result-list">${handRows}</div>
      </div>
      <button class="btn gold" id="next-hand">Deal next hand</button>
    </div>`
  }

  function renderBroke() {
    root.innerHTML = `<section class="screen game-screen">
      <header class="game-head">
        <div>
          <p class="kicker">Table 3 · No-limit · Blinds ${fmt(10)}/${fmt(20)}</p>
          <h1>Texas Hold'em</h1>
        </div>
        <div class="game-head-side">
          <span class="chip-counter">${chipsHTML(ctx.wallet.balance)}</span>
          <button class="btn ghost" id="leave">Leave table</button>
        </div>
      </header>
      ${brokePanelHTML({ balance: ctx.wallet.balance, minimum: MIN_STACK })}
      <p class="table-log">The felt will wait. The cat will not.</p>
    </section>`

    root.querySelector('#leave')?.addEventListener('click', () => ctx.navigate('lobby'))
    root.querySelector('[data-retry]')?.addEventListener('click', () => ctx.navigate('holdem'))
    wireBroke(root, ctx)
  }

  function render() {
    if (broke) {
      renderBroke()
      return
    }
    dealCursor = 0
    const legal = legalActions(game, 0)
    if (legal) {
      const key = `${game.handNo}:${game.street}:${game.currentBet}`
      if (key !== raiseKey) {
        raiseKey = key
        const target = game.currentBet + Math.max(Math.round(legal.pot * 0.66), BIG_BLIND)
        raiseTo = Math.round(target / 5) * 5
      }
      raiseTo = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, raiseTo))
    }

    const you = game.seats[0]
    const handLabel = game.board.length >= 3 && you.cards.length === 2
      ? evaluateBest([...you.cards, ...game.board]).detail
      : preflopLabel(you.cards)
    const thinkingSeat = game.phase === 'betting' && game.toAct !== null && game.toAct !== 0
      ? game.seats[game.toAct]
      : null
    banterForHand()
    const result = resultPanel()
    if (result && handNet(0) > 0 && celebrated !== game.handNo) {
      celebrated = game.handNo
      celebrateWin()
    }

    root.innerHTML = `<section class="screen game-screen">
      <header class="game-head">
        <div>
          <p class="kicker">Table 3 · No-limit · Blinds ${fmt(10)}/${fmt(20)}</p>
          <h1>Texas Hold'em</h1>
        </div>
        <div class="game-head-side">
          <span class="chip-counter">${chipsHTML(you.stack)}</span>
          ${fullscreenButtonHTML()}
          <button class="btn ghost" id="leave">Leave table</button>
        </div>
      </header>

      <div class="felt holdem-felt">
        ${seatHTML(1)}
        ${seatHTML(2)}
        ${seatHTML(0)}
        <div class="board-zone">
          <div class="pot">
            <span class="pot-label">Pot</span>
            <span class="pot-amount">${fmt(totalPot(game))}</span>
          </div>
          <div class="pot-chips">${chipStackHTML(totalPot(game), { size: 'sm' })}</div>
          <div class="board">${boardHTML()}</div>
          <div class="street-row">
            <span class="street">${game.street === 'preflop' ? 'Pre-flop' : game.street}</span>
            <span class="you-hand">${you.folded ? 'You folded' : esc(handLabel)}</span>
          </div>
        </div>
      </div>

      ${result || `<div class="action-zone">
        ${legal ? `<div class="hand-read">
            <span class="kicker">Your read</span>
            <strong>${esc(handLabel)}</strong>
            <span class="muted">${fmt(you.stack)} behind</span>
          </div>
          ${betControlsHTML({
            callAmount: legal.toCall,
            canCheck: legal.canCheck,
            canRaise: legal.canRaise,
            minRaiseTo: legal.minRaiseTo,
            maxRaiseTo: legal.maxRaiseTo,
            raiseTo,
            verb: verb(),
          })}` : `<div class="thinking">
            <span class="dots"><i></i><i></i><i></i></span>
            ${thinkingSeat ? `${esc(thinkingSeat.name)} is thinking` : 'Dealing…'}
          </div>`}
      </div>`}

      <p class="table-log">${esc(game.log.slice(-2).join(' ') || 'Fresh felt, fresh hand.')}</p>
    </section>`

    playDeals(root)

    root.querySelector('#leave')?.addEventListener('click', () => ctx.navigate('lobby'))
    root.querySelector('#next-hand')?.addEventListener('click', nextHand)

    if (legal) {
      wireBetControls(
        root,
        (kind, preset) => onAction(kind, preset),
        () => raiseTo,
        (value) => {
          raiseTo = snapChips(value, { min: legal.minRaiseTo, max: legal.maxRaiseTo })
          const range = root.querySelector('[data-raise-range]')
          if (range) range.value = String(raiseTo)
        },
        verb(),
      )
    }
    scheduleBot()
  }

  function onAction(kind, preset) {
    const legal = legalActions(game, 0)
    if (!legal || game.phase !== 'betting') return
    if (kind === 'preset') {
      const fraction = preset === 'max' ? null : Number(preset)
      const target = fraction === null
        ? legal.maxRaiseTo
        : game.currentBet + Math.max(Math.round(legal.pot * fraction), BIG_BLIND)
      raiseTo = snapChips(target, { min: legal.minRaiseTo, max: legal.maxRaiseTo })
      const range = root.querySelector('[data-raise-range]')
      if (range) range.value = String(raiseTo)
      const button = root.querySelector('[data-raise-btn]')
      if (button) button.textContent = `${verb()} ${fmt(raiseTo)}`
      return
    }

    if (kind === 'fold') applyAction(game, 0, { type: 'fold' })
    else if (kind === 'call') applyAction(game, 0, { type: legal.canCheck ? 'check' : 'call' })
    else if (kind === 'raise') applyAction(game, 0, { type: 'raise', to: raiseTo })
    if (kind === 'raise' || (kind === 'call' && !legal.canCheck)) sound.chip()

    afterAction()
  }

  function afterAction() {
    commitWallet()
    render()
  }

  function scheduleBot() {
    if (disposed) return
    if (game.phase !== 'betting' || game.toAct === null || game.toAct === 0) return
    const index = game.toAct
    const token = ++turnToken
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (disposed || token !== turnToken) return
      if (game.phase !== 'betting' || game.toAct !== index) return
      const seat = game.seats[index]
      const action = decideBotAction(game, index)
      const kinds = { raise: 'raise', fold: 'fold', check: 'check', call: 'call' }
      // Action quips stay quiet while two bots are mid-conversation.
      if (Date.now() > chatterUntil) {
        seat.line = lineFor(game, index, kinds[action.type] ?? 'check')
        seat.lineAt = Date.now()
      }
      applyAction(game, index, action)
      if (action.type === 'raise' || action.type === 'call') sound.chip()
      if (game.phase !== 'betting') seat.line = null
      commitWallet()
      render()
    }, 900 + Math.random() * 300)
  }

  function nextHand() {
    clearTimeout(timer)
    turnToken++
    if (game.seats[0].stack < MIN_STACK) {
      broke = true
      render()
      return
    }
    seen = new Set()
    seenBacks = new Set()
    hush()
    startHand(game)
    commitWallet()
    raiseKey = ''
    render()
    maybeSmallTalk()
  }

  if (!broke) {
    startHand(game)
    commitWallet()
  }
  render()
  if (!broke) maybeSmallTalk(0.6)

  return () => {
    disposed = true
    clearTimeout(timer)
    hush()
    turnToken++
  }
}
