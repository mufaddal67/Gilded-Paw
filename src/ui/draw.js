import {
  ANTE, MIN_BET, chooseBotDrawAction, createDrawGame, drawAct, drawActions,
  startHand, drawCards,
} from '../lib/draw.js'
import { cardId } from '../lib/cards.js'
import { avatarHTML } from './characters.js'
import { voiceFor } from '../lib/banter.js'
import { betControlsHTML, cardHTML, chipsHTML, esc, fmt, wireBetControls } from './dom.js'
import { chipStackHTML, snapChips } from '../lib/chips.js'
import { sound } from '../lib/sound.js'
import { playDeals } from './sfx.js'
import { celebrateWin } from './celebrate.js'
import { fullscreenButtonHTML } from './fullscreen.js'
import { brokePanelHTML, wireBroke } from './broke.js'

export function mountDraw(root, ctx) {
  const game = createDrawGame()
  let raiseTo = MIN_BET
  let raiseKey = ''
  let marked = new Set()
  let timer = null
  let token = 0
  let disposed = false
  let seen = new Set()
  let seenBacks = new Set()
  let dealCursor = 0
  let celebrated = -1
  let bantered = -1
  let botLine = null
  const MIN_STACK = ANTE + MIN_BET
  let broke = ctx.wallet.balance < MIN_STACK

  const verb = () => (game.currentBet > 0 ? 'Raise to' : 'Bet')

  function commitWallet() {
    if (ctx.wallet.balance !== game.you.stack) ctx.wallet.set(game.you.stack)
  }

  function cardFor(card, options = {}) {
    const id = cardId(card)
    const enter = !seen.has(id)
    seen.add(id)
    const delay = enter ? dealCursor++ * 65 : 0
    return cardHTML(card, { ...options, enter, delay, flip: enter })
  }

  function yourHandHTML() {
    const canPick = game.phase === 'draw'
    return game.you.cards.map((card, index) => {
      const piece = cardFor(card, { marked: marked.has(index) })
      if (!canPick) return `<div class="card-slot">${piece}</div>`
      return `<button type="button" class="card-slot selectable${marked.has(index) ? ' is-marked' : ''}"
        data-card-index="${index}" aria-pressed="${marked.has(index)}"
        aria-label="Toggle discard for card ${index + 1}">
        ${piece}
        <span class="discard-mark">✕</span>
      </button>`
    }).join('')
  }

  // Rusty's line for the hand that just ended, picked once per hand so a
  // re-render does not swap it out from under the player.
  function banterForHand() {
    if (!game.result || bantered === game.handNo) return
    bantered = game.handNo
    const net = game.you.stack - (game.you.startStack ?? game.you.stack)
    const split = game.result.winners?.length > 1
    const result = split ? 'push' : net < 0 ? 'win' : net > 0 ? 'lose' : null
    botLine = result
      ? voiceFor('rusty').react({
        result,
        amount: Math.abs(net),
        big: Math.abs(net) >= 200 || game.you.allIn || game.bot.allIn,
        folded: game.you.folded ? 'you' : game.bot.folded ? 'bot' : null,
      })
      : null
  }

  function resultPanel() {
    const result = game.result
    if (!result) return ''
    const net = game.you.stack - (game.you.startStack ?? game.you.stack)
    const botWon = result.winners?.some((w) => w.key === 'bot')
    const banter = botLine
      ? `<div class="banter"><p class="banter-line">
          <span class="banter-face">${avatarHTML('fox', botWon ? 'happy' : 'sad', ['monocle'])}</span>
          <span><strong>${esc(game.bot.name)}</strong> “${esc(botLine)}”</span>
        </p></div>`
      : ''
    const tone = net > 0 ? 'good' : net < 0 ? 'bad' : 'even'
    const headline = net > 0
      ? `You made ${fmt(net)} this hand`
      : net < 0 ? `You lost ${fmt(-net)} this hand` : 'You broke even this hand'
    const detail = result.yourHand
      ? `<div class="showdown-hands">
          <div><span>You</span><strong>${esc(result.yourHand.detail)}</strong></div>
          <div><span>${esc(game.bot.name)}</span><strong>${esc(result.botHand.detail)}</strong></div>
        </div>`
      : ''

    return `<div class="result-banner ${tone}">
      <div class="result-copy">
        <p class="kicker">${result.type === 'fold' ? 'Hand over' : 'Showdown'}</p>
        <h2>${headline}</h2>
        <p class="result-summary">${esc(result.summary)}</p>
        ${banter}
        ${detail}
      </div>
      <button class="btn gold" id="next-hand">Next hand</button>
    </div>`
  }

  function renderBroke() {
    root.innerHTML = `<section class="screen game-screen">
      <header class="game-head">
        <div>
          <p class="kicker">Table 5 · Single draw · Ante ${fmt(ANTE)}</p>
          <h1>Five-Card Draw</h1>
        </div>
        <div class="game-head-side">
          <span class="chip-counter">${chipsHTML(ctx.wallet.balance)}</span>
          <button class="btn ghost" id="leave">Leave table</button>
        </div>
      </header>
      ${brokePanelHTML({ balance: ctx.wallet.balance, minimum: MIN_STACK })}
      <p class="table-log">Antes are due. The fox is already shuffling.</p>
    </section>`

    root.querySelector('#leave')?.addEventListener('click', () => ctx.navigate('lobby'))
    root.querySelector('[data-retry]')?.addEventListener('click', () => ctx.navigate('draw'))
    wireBroke(root, ctx)
  }

  function render() {
    if (broke) {
      renderBroke()
      return
    }
    dealCursor = 0
    const legal = game.you.folded || game.phase === 'draw' || game.phase === 'handover'
      ? null
      : drawActions(game, 'you')
    if (legal) {
      const key = `${game.handNo}:${game.phase}:${game.currentBet}`
      if (key !== raiseKey) {
        raiseKey = key
        raiseTo = game.currentBet + MIN_BET
      }
      raiseTo = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, raiseTo))
    }

    banterForHand()
    if (game.result && game.you.stack - (game.you.startStack ?? game.you.stack) > 0 && celebrated !== game.handNo) {
      celebrated = game.handNo
      celebrateWin()
    }

    const showBot = !!game.result
    const botBackKey = `${game.handNo}:bot`
    const freshBotBacks = !showBot && !seenBacks.has(botBackKey)
    const botCards = game.bot.cards.map((card) => (
      showBot
        ? cardFor(card, { size: 'sm' })
        : cardHTML(null, {
          back: true,
          size: 'sm',
          enter: freshBotBacks,
          flip: freshBotBacks,
          delay: freshBotBacks ? dealCursor++ * 65 : 0,
        })
    )).join('')
    if (freshBotBacks) seenBacks.add(botBackKey)

    const drawPhase = game.phase === 'draw'

    root.innerHTML = `<section class="screen game-screen">
      <header class="game-head">
        <div>
          <p class="kicker">Table 5 · Single draw · Ante ${fmt(ANTE)}</p>
          <h1>Five-Card Draw</h1>
        </div>
        <div class="game-head-side">
          <span class="chip-counter">${chipsHTML(game.you.stack)}</span>
          ${fullscreenButtonHTML()}
          <button class="btn ghost" id="leave">Leave table</button>
        </div>
      </header>

      <div class="felt draw-felt">
        <div class="opponent-row">
          <span class="avatar-wrap ${showBot ? (game.result.winners?.some((w) => w.key === 'bot') ? 'happy' : 'sad') : 'neutral'}">
            ${avatarHTML('fox', showBot ? (game.result.winners?.some((w) => w.key === 'bot') ? 'happy' : 'sad') : 'smug', ['monocle'])}
          </span>
          <div class="opponent-id">
            <strong>${esc(game.bot.name)}</strong>
            <span>${fmt(game.bot.stack)} chips</span>
          </div>
          <span class="seat-bet">${chipStackHTML(game.bot.streetBet, { size: 'sm' })}${
            game.bot.streetBet > 0 ? `<span class="bet-pill">${fmt(game.bot.streetBet)}</span>` : ''
          }</span>
          ${game.bot.drawCount ? `<span class="tag">drew ${game.bot.drawCount}</span>` : ''}
        </div>
        <div class="opponent-cards">${botCards}</div>

        <div class="draw-center">
          <div class="pot">
            <span class="pot-label">Pot</span>
            <span class="pot-amount">${fmt(game.you.totalBet + game.bot.totalBet)}</span>
          </div>
          <div class="pot-chips">${chipStackHTML(game.you.totalBet + game.bot.totalBet, { size: 'sm' })}</div>
          <p class="draw-message">${esc(game.message)}</p>
          ${game.phase === 'bet2' && game.bot.drawCount !== null ? `<p class="muted">You drew ${game.you.drawCount} · ${esc(game.bot.name)} drew ${game.bot.drawCount}</p>` : ''}
        </div>

        <div class="your-row">
          <div class="your-hand" id="your-hand">${yourHandHTML()}</div>
          <div class="your-id">
            <span class="avatar-wrap neutral">${avatarHTML('stag', 'neutral', ['bowtie'])}</span>
            <div><strong>You</strong><span>${fmt(game.you.stack)} chips</span></div>
            <span class="seat-bet">${chipStackHTML(game.you.streetBet, { size: 'sm' })}${
              game.you.streetBet > 0 ? `<span class="bet-pill">${fmt(game.you.streetBet)}</span>` : ''
            }</span>
          </div>
        </div>
      </div>

      ${game.phase === 'handover' ? resultPanel() : `<div class="action-zone">
        ${drawPhase ? `<div class="draw-bar">
            <div>
              <p class="kicker">The draw</p>
              <p>Click cards to throw them away. <strong data-draw-count>${marked.size}</strong> marked.</p>
            </div>
            <button class="btn gold" data-act="draw" ${disposed ? 'disabled' : ''}>${marked.size ? `Draw ${marked.size}` : 'Stand pat'}</button>
          </div>`
          : legal ? `<div class="hand-read">
              <span class="kicker">Your read</span>
              <strong>${esc(game.phase === 'bet1' ? 'Five cards, one draw' : 'Final betting round')}</strong>
              <span class="muted">${fmt(game.you.stack)} behind</span>
            </div>
            ${betControlsHTML({
              callAmount: legal.toCall,
              canCheck: legal.canCheck,
              canRaise: legal.canRaise,
              minRaiseTo: legal.minRaiseTo,
              maxRaiseTo: legal.maxRaiseTo,
              raiseTo,
              verb: verb(),
            })}` : `<div class="thinking"><span class="dots"><i></i><i></i><i></i></span>${esc(game.bot.name)} is thinking</div>`}
      </div>`}

      <p class="table-log">${esc(game.log.slice(-2).join(' ') || 'Antes in. Cards coming.')}</p>
    </section>`

    playDeals(root)

    root.querySelector('#leave')?.addEventListener('click', () => ctx.navigate('lobby'))
    root.querySelector('#next-hand')?.addEventListener('click', nextHand)
    root.querySelector('[data-act="draw"]')?.addEventListener('click', () => doDraw())

    root.querySelectorAll('[data-card-index]').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number(button.dataset.cardIndex)
        if (marked.has(index)) marked.delete(index)
        else marked.add(index)
        button.classList.toggle('is-marked', marked.has(index))
        button.setAttribute('aria-pressed', String(marked.has(index)))
        const counter = root.querySelector('[data-draw-count]')
        if (counter) counter.textContent = String(marked.size)
        const drawButton = root.querySelector('[data-act="draw"]')
        if (drawButton) drawButton.textContent = marked.size ? `Draw ${marked.size}` : 'Stand pat'
      })
    })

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
    const legal = drawActions(game, 'you')
    if (!legal) return
    if (kind === 'preset') {
      const fraction = preset === 'max' ? null : Number(preset)
      const target = fraction === null
        ? legal.maxRaiseTo
        : game.currentBet + Math.max(Math.round(legal.pot * fraction), MIN_BET)
      raiseTo = snapChips(target, { min: legal.minRaiseTo, max: legal.maxRaiseTo })
      const range = root.querySelector('[data-raise-range]')
      if (range) range.value = String(raiseTo)
      const button = root.querySelector('[data-raise-btn]')
      if (button) button.textContent = `${verb()} ${fmt(raiseTo)}`
      return
    }
    if (kind === 'fold') drawAct(game, 'you', { type: 'fold' })
    else if (kind === 'call') drawAct(game, 'you', { type: legal.canCheck ? 'check' : 'call' })
    else if (kind === 'raise') drawAct(game, 'you', { type: 'raise', to: raiseTo })
    if (kind === 'raise' || (kind === 'call' && !legal.canCheck)) sound.chip()
    commitWallet()
    render()
  }

  function doDraw() {
    if (game.phase !== 'draw' || disposed) return
    marked = new Set(marked)
    drawCards(game, [...marked])
    marked = new Set()
    commitWallet()
    render()
  }

  function scheduleBot() {
    if (disposed) return
    if ((game.phase !== 'bet1' && game.phase !== 'bet2') || game.toAct !== 'bot') return
    const myToken = ++token
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (disposed || myToken !== token) return
      if (game.toAct !== 'bot' || (game.phase !== 'bet1' && game.phase !== 'bet2')) return
      const action = chooseBotDrawAction(game)
      if (action.type === 'raise' || action.type === 'call') sound.chip()
      drawAct(game, 'bot', action)
      commitWallet()
      render()
    }, 700 + Math.random() * 420)
  }

  function nextHand() {
    clearTimeout(timer)
    token++
    if (game.you.stack < MIN_STACK) {
      broke = true
      render()
      return
    }
    seen = new Set()
    seenBacks = new Set()
    marked = new Set()
    raiseKey = ''
    startHand(game, ctx.wallet.balance)
    commitWallet()
    render()
  }

  if (!broke) {
    startHand(game, ctx.wallet.balance)
    commitWallet()
  }
  render()

  return () => {
    disposed = true
    clearTimeout(timer)
    token++
  }
}
