import { betControlsHTML, cardHTML, esc, fmt, wireBetControls } from './dom.js'
import { chipStackHTML } from '../lib/chips.js'
import { sound } from '../lib/sound.js'

const cardOf = (card) => ({ rank: card.r, suit: card.s })

const COLORS = ['#e7c374', '#f4d79a', '#e0695f', '#6fd6a4', '#f7eeda', '#b98a3c']

/** A handful of confetti that pops over one seat, not the whole screen. */
export function seatConfettiHTML() {
  const bits = Array.from({ length: 22 }, (_, i) => {
    const x = (i * 37) % 100
    const dx = ((i % 5) - 2) * 14
    const delay = (i % 6) * 45
    return `<i class="confetti-bit" style="--x:${x}%;--dx:${dx}px;--d:${delay}ms;--c:${COLORS[i % COLORS.length]}"></i>`
  }).join('')
  return `<span class="seat-confetti" aria-hidden="true">${bits}</span>`
}

const RULES = {
  holdem: 'Blinds 10 / 20 · up to 4 betting rounds · all-ins allowed',
  draw: 'Ante 20 · one draw · two betting rounds',
}

const BLURB = {
  holdem: 'No-limit Texas Hold’em, five chairs. Friends take a seat first; the house fills whatever is left.',
  draw: 'Heads-up five-card draw. Ante, trade the junk you do not want, then bet what is left.',
}

export function createPokerView() {
  let picked = new Set()
  let raiseTo = null
  let lastHand = -1
  let lastResult = ''
  let seenCards = new Set()

  function resetIfNewHand(view) {
    const hand = view.poker.hand
    if (hand === lastHand) return
    lastHand = hand
    picked = new Set()
    raiseTo = null
    seenCards = new Set()
  }

  /** True the first time a card is painted, so only new cards flip and flick. */
  function fresh(key) {
    if (seenCards.has(key)) return false
    seenCards.add(key)
    return true
  }

  function seatHTML(view, player, mine, popping) {
    const poker = view.poker
    const seat = poker.seats[player.id] ?? {
      cards: [], hidden: 0, stack: player.chips, folded: false, streetBet: 0, totalBet: 0, won: 0,
    }
    const isTurn = poker.phase !== 'showdown' && poker.turn === player.id
    const picking = mine && poker.kind === 'draw' && poker.phase === 'draw' && !seat.drawSubmitted
    const cards = seat.reveal
      ? seat.cards.map((card, index) => {
        const isNew = fresh(`${poker.hand}:${player.id}:${index}:${card.r}${card.s}`)
        const cardEl = cardHTML(cardOf(card), {
          size: 'sm',
          win: (seat.won ?? 0) > 0,
          enter: isNew,
          flip: isNew,
          delay: isNew ? index * 90 : 0,
        })
        if (!picking) return cardEl
        return `<button type="button" class="pick-card ${picked.has(index) ? 'is-picked' : ''}"
          data-pick="${index}" aria-pressed="${picked.has(index) ? 'true' : 'false'}"
          aria-label="Discard this card">${cardEl}</button>`
      }).join('')
      : Array.from({ length: seat.hidden ?? 0 }, (_, index) => {
        const isNew = fresh(`${poker.hand}:back:${player.id}:${index}`)
        return cardHTML(null, {
          back: true, size: 'sm', enter: isNew, flip: isNew, delay: isNew ? index * 90 : 0,
        })
      }).join('')

    const badges = []
    if (seat.folded) badges.push('<span class="badge bad">Folded</span>')
    if (seat.allIn) badges.push('<span class="badge gold">All in</span>')
    if (poker.button === player.seat && poker.kind === 'holdem' && poker.phase !== 'waiting') {
      badges.push('<span class="badge">Button</span>')
    }
    if (seat.drewPat) badges.push('<span class="badge">Stood pat</span>')
    else if (seat.discardCount && !seat.drawSubmitted) badges.push(`<span class="badge">Drew ${seat.discardCount}</span>`)
    if ((seat.won ?? 0) > 0) badges.push(`<span class="badge gold">Won ${fmt(seat.won)}</span>`)

    return `<div class="online-seat poker-seat ${mine ? 'is-me' : ''} ${isTurn ? 'is-turn' : ''} ${seat.folded ? 'is-folded' : ''}"
      data-seat="${esc(player.id)}">
      ${popping ? seatConfettiHTML() : ''}
      <div class="seat-head">
        <strong>${esc(player.login)}${player.bot ? ' <span class="pill ai">AI</span>' : ''}${player.host ? ' <span class="pill">host</span>' : ''}${mine ? ' <span class="pill">you</span>' : ''}</strong>
        <em>${fmt(seat.stack ?? player.chips)} chips${player.online ? '' : ' · away'}</em>
      </div>
      <div class="seat-cards">${cards || '<span class="seat-empty">no cards yet</span>'}</div>
      <div class="seat-foot">
        ${seat.totalBet ? `<span class="seat-bet">${chipStackHTML(seat.totalBet, { size: 'xs' })}<span class="bet-pill">${fmt(seat.totalBet)}</span></span>` : ''}
        ${seat.lastAction ? `<span class="seat-action">${esc(seat.lastAction)}</span>` : ''}
        ${badges.join('')}
      </div>
    </div>`
  }

  function felt(view) {
    resetIfNewHand(view)
    const poker = view.poker
    const resultKey = poker.result ? `${poker.hand}:${poker.result.summary}` : ''
    const popping = new Set()
    if (resultKey && resultKey !== lastResult) {
      lastResult = resultKey
      for (const winner of poker.result.winners ?? []) popping.add(winner.id)
      if (popping.has(view.you)) sound.win()
    } else if (!resultKey) {
      lastResult = ''
    }

    const opponents = view.players.filter((player) => player.id !== view.you)
    const me = view.players.find((player) => player.id === view.you)
    const topSeats = opponents.length
      ? opponents.map((player) => seatHTML(view, player, false, popping.has(player.id))).join('')
      : '<p class="seat-empty">Waiting for an opponent to take a seat.</p>'
    const bottomSeat = me ? seatHTML(view, me, true, popping.has(me.id)) : ''

    const board = poker.kind === 'holdem'
      ? Array.from({ length: 5 }, (_, index) => {
        const card = poker.board[index]
        if (!card) return '<span class="board-slot" aria-hidden="true"></span>'
        const isNew = fresh(`${poker.hand}:board:${index}:${card.r}${card.s}`)
        return cardHTML(cardOf(card), {
          size: 'sm', enter: isNew, flip: isNew, delay: isNew ? index * 110 : 0,
        })
      }).join('')
      : `<span class="draw-centre">${esc(poker.phase === 'draw' ? 'The draw' : poker.streetLabel)}</span>`

    const pot = poker.pot
    return `<div class="felt online-felt poker-felt">
      <div class="poker-seats ${opponents.length > 1 ? 'is-multi' : ''}">${topSeats}</div>
      <div class="poker-board">
        <div class="board-cards">${board}</div>
        <div class="pot-line">
          <span class="kicker">Pot${poker.streetLabel ? ` · ${esc(poker.streetLabel)}` : ''}</span>
          ${pot > 0 ? chipStackHTML(pot, { size: 'sm', label: true }) : '<span class="muted">no chips down</span>'}
        </div>
      </div>
      <div class="poker-me">${bottomSeat}</div>
      <div class="room-log">${(poker.log ?? []).slice(-3).map((line) => `<span>${esc(line)}</span>`).join('')}</div>
    </div>`
  }

  function side(view, busy) {
    const poker = view.poker
    if (!view.players.some((player) => player.id === view.you)) {
      return '<p class="fine-print">Spectating. Reload the online menu to take a seat.</p>'
    }

    if (poker.phase === 'waiting' || poker.phase === 'showdown') {
      const needed = poker.kind === 'draw' ? 2 : 1
      const humans = view.players.filter((player) => !player.bot).length
      const seated = humans >= needed
      const host = view.you === view.hostId
      return `<p class="panel-lede">${BLURB[poker.kind]}</p>
        ${poker.result ? `<p class="result-summary">${esc(poker.result.summary)}</p>` : ''}
        ${host
          ? `<button class="btn gold big" data-start ${busy || !seated ? 'disabled' : ''}>
               ${poker.hand ? 'Deal the next hand' : 'Start the hand'}
             </button>`
          : '<p class="fine-print">The host deals.</p>'}
        ${seated
          ? ''
          : '<p class="fine-print">Heads-up only — invite one friend and wait for them to sit.</p>'}`
    }

    if (poker.phase === 'draw') {
      const seat = poker.seats[view.you]
      if (seat?.drawSubmitted) {
        return '<p class="panel-lede">Discards are in. Waiting for the other player to draw.</p>'
      }
      return `<p class="panel-lede">Tap the cards you want to trade, then draw.</p>
        <p class="bet-line">Trading <strong>${picked.size}</strong> card${picked.size === 1 ? '' : 's'}</p>
        <button class="btn gold big" data-draw ${busy ? 'disabled' : ''}>
          ${picked.size ? `Draw ${picked.size} card${picked.size === 1 ? '' : 's'}` : 'Stand pat'}
        </button>`
    }

    const legal = poker.legal
    if (!legal) {
      const waiting = view.players.find((player) => player.id === poker.turn)
      return `<p class="panel-lede">Waiting for ${esc(waiting?.login ?? 'the other player')} to act.</p>
        <p class="bet-line">Pot <strong>${fmt(poker.pot)}</strong></p>`
    }

    if (raiseTo === null || raiseTo < legal.minRaiseTo || raiseTo > legal.maxRaiseTo) {
      raiseTo = legal.minRaiseTo
    }

    return `<p class="bet-line">Pot <strong>${fmt(poker.pot)}</strong></p>
      <div class="bet-read">
        <span class="kicker">${legal.canCheck ? 'Your option' : `To call ${fmt(legal.toCall)}`}</span>
        <span class="muted">${fmt(legal.stack)} chips behind</span>
      </div>
      ${betControlsHTML({
        callAmount: legal.toCall,
        canCheck: legal.canCheck,
        canRaise: legal.canRaise,
        minRaiseTo: legal.minRaiseTo,
        maxRaiseTo: legal.maxRaiseTo,
        raiseTo,
        verb: 'Raise to',
      })}`
  }

  function wire(root, handlers, view) {
    root.querySelector('[data-start]')?.addEventListener('click', () => handlers.deal())
    root.querySelector('[data-draw]')?.addEventListener('click', () => handlers.draw([...picked]))
    root.querySelectorAll('[data-pick]').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number(button.dataset.pick)
        if (picked.has(index)) picked.delete(index)
        else picked.add(index)
        button.classList.toggle('is-picked', picked.has(index))
        button.setAttribute('aria-pressed', picked.has(index) ? 'true' : 'false')
        const drawButton = root.querySelector('[data-draw]')
        if (drawButton) {
          drawButton.textContent = picked.size
            ? `Draw ${picked.size} card${picked.size === 1 ? '' : 's'}`
            : 'Stand pat'
        }
      })
    })

    const legal = view.poker.legal
    if (!legal) return
    wireBetControls(
      root,
      (type, preset) => {
        if (type === 'fold') return handlers.act({ type: 'fold' })
        if (type === 'call' || type === 'check') {
          return handlers.act({ type: legal.canCheck ? 'check' : 'call' })
        }
        if (type === 'raise') return handlers.act({ type: 'raise', to: raiseTo })
        if (type === 'preset') {
          const pot = view.poker.pot
          const target = preset === 'max'
            ? legal.maxRaiseTo
            : legal.currentBet + (preset === '1' ? pot : Math.round(pot / 2))
          raiseTo = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, Math.round(target / 5) * 5))
          handlers.repaint()
        }
      },
      () => raiseTo,
      (next) => { raiseTo = next },
      'Raise to',
    )
  }

  return { felt, side, wire, rules: (view) => RULES[view.poker.kind] ?? '' }
}
