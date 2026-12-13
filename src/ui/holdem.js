import {
  BIG_BLIND, applyAction, createHoldemGame, decideBotAction, legalActions,
  lineFor, startHand, totalPot,
} from '../lib/holdem.js'
import { cardId, pluralRank, rankName } from '../lib/cards.js'
import { evaluateBest } from '../lib/evaluator.js'
import { avatarHTML } from './characters.js'
import { voiceFor } from '../lib/banter.js'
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

    return `<div class="seat ${POSITIONS[index]} ${isTurn ? 'is-turn' : ''} ${seat.folded ? 'is-folded' : ''}">
      <div class="seat-top">
        <span class="avatar-wrap ${seat.mood}">${avatarHTML(seat.avatar, seat.mood, ACCESSORIES[seat.avatar])}</span>
        <div class="seat-id">
          <strong>${esc(seat.name)}</strong>
          <span>${fmt(seat.stack)} chips</span>
        </div>
        ${game.button === index ? '<span class="dealer-btn" title="Dealer button">D</span>' : ''}
      </div>
      <div class="seat-cards">${cards}</div>
      <div class="seat-foot">
        ${seat.streetBet > 0 ? `<span class="seat-bet">${chipStackHTML(seat.streetBet, { size: 'xs' })}<span class="bet-pill">${fmt(seat.streetBet)}</span></span>` : ''}
        ${tags.length ? `<span class="tag-row">${tags.join('')}</span>` : ''}
        ${hand && hand.won > 0 ? `<span class="tag win">+${fmt(hand.won)}</span>` : ''}
      </div>
      ${seat.line && !game.result ? `<p class="bubble">“${esc(seat.line)}”</p>` : ''}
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

  // When a hand ends, each bot that won or lost chips against you gets a line
  // in its bubble. A bot that only traded chips with the other bot stays quiet,
  // so nobody says "nice hand" to you for a pot you were not in.
  function banterForHand() {
    if (!game.result || bantered === game.handNo) return
    bantered = game.handNo
    const youNet = handNet(0)
    const shoved = game.seats.some((seat) => seat.allIn)
    for (let index = 1; index < game.seats.length; index++) {
      const seat = game.seats[index]
      seat.line = null
      const voice = VOICES[seat.id] && voiceFor(VOICES[seat.id])
      if (!voice) continue
      const net = handNet(index)
      let result = null
      if (net > 0 && youNet < 0) result = 'win'
      else if (net < 0 && youNet > 0) result = 'lose'
      if (!result) continue
      seat.line = voice.react({
        result,
        amount: Math.abs(net),
        big: shoved || Math.abs(net) >= BIG_POT,
        folded: game.seats[0].folded ? 'you' : seat.folded ? 'bot' : null,
      })
    }
  }

  function banterHTML() {
    const quotes = game.seats.filter((seat) => !seat.isYou && seat.line)
    if (!quotes.length) return ''
    return `<div class="banter">${quotes.map((seat) => `<p class="banter-line">
      <span class="banter-face">${avatarHTML(seat.avatar, seat.mood, ACCESSORIES[seat.avatar])}</span>
      <span><strong>${esc(seat.name)}</strong> “${esc(seat.line)}”</span>
    </p>`).join('')}</div>`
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
        ${banterHTML()}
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
      seat.line = lineFor(game, index, kinds[action.type] ?? 'check')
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
    for (const seat of game.seats) seat.line = null
    startHand(game)
    commitWallet()
    raiseKey = ''
    render()
  }

  if (!broke) {
    startHand(game)
    commitWallet()
  }
  render()

  return () => {
    disposed = true
    clearTimeout(timer)
    turnToken++
  }
}
