import { api } from '../lib/api.js'
import { session } from '../lib/session.js'
import { cardHTML, esc, fmt } from './dom.js'

const RESULT_LABEL = {
  win: 'Wins',
  lose: 'Loses',
  push: 'Push',
  bust: 'Bust',
  blackjack: 'Blackjack',
  left: 'Left',
}

const cardOf = (card) => ({ rank: card.r, suit: card.s })

/** A live online blackjack table. The server deals; this screen only paints. */
export function mountTable(root, ctx) {
  const tableId = ctx.tableId
  let view = null
  let error = ''
  let busy = false
  let lastPaint = ''
  let stop = false

  if (!tableId) {
    root.innerHTML = '<section class="screen"><article class="panel empty-panel"><h2>No table selected</h2><p>Pick one from the online menu.</p><button class="btn gold" data-goto="online">Online tables</button></article></section>'
    root.querySelector('[data-goto]').addEventListener('click', () => ctx.navigate('online'))
    return () => {}
  }

  function seatRow(player) {
    const seat = view.seats[player.id] ?? { cards: [], bet: 0, result: null, delta: 0, total: null }
    const isTurn = view.phase === 'acting' && view.turn === player.id
    const mine = player.id === view.you
    return `<div class="online-seat ${mine ? 'is-me' : ''} ${isTurn ? 'is-turn' : ''}">
      <div class="seat-head">
        <strong>${esc(player.login)}${player.host ? ' <span class="pill">host</span>' : ''}</strong>
        <em>${fmt(player.chips)} chips${player.online ? '' : ' · away'}</em>
      </div>
      <div class="seat-cards">
        ${seat.cards.length ? seat.cards.map((card) => cardHTML(cardOf(card), { size: 'sm' })).join('') : '<span class="seat-empty">no cards</span>'}
        ${seat.total !== null && seat.total !== undefined ? `<span class="seat-total">${seat.total}</span>` : ''}
      </div>
      <div class="seat-foot">
        <span>${seat.bet ? `Bet ${fmt(seat.bet)}` : 'No bet'}</span>
        ${seat.result ? `<span class="seat-result is-${esc(seat.result)}">${RESULT_LABEL[seat.result] ?? esc(seat.result)} ${seat.delta ? `${seat.delta > 0 ? '+' : ''}${fmt(seat.delta)}` : ''}</span>` : ''}
      </div>
    </div>`
  }

  function invitePanel() {
    const seated = new Set(view.players.map((p) => p.login))
    const available = session.friends.filter((friend) => !seated.has(friend.login))
    if (!session.friends.length) {
      return '<p class="friend-empty">Add friends first, then invite them here.</p>'
    }
    if (!available.length) return '<p class="friend-empty">All your friends are already at this table.</p>'
    return `<div class="invite-list">${available.map((friend) => `<div class="invite-row">
      <span>${esc(friend.login)} ${friend.online ? '<i class="online-dot" aria-label="online"></i>' : ''}</span>
      <button class="btn ghost" data-invite="${esc(friend.login)}">Invite</button>
    </div>`).join('')}</div>`
  }

  function controls() {
    if (!view.players.some((p) => p.id === view.you)) {
      return `<p class="fine-print">Spectating. Reload the online menu to take a seat.</p>`
    }
    if (view.phase === 'acting') {
      if (view.turn === view.you) {
        return `<div class="bet-controls">
          <button class="btn ghost" data-act="stand">Stand</button>
          <button class="btn gold" data-act="hit">Hit</button>
        </div>`
      }
      return `<p class="fine-print">Waiting for ${esc(view.players.find((p) => p.id === view.turn)?.login ?? 'the table')}.</p>`
    }
    const mySeat = view.seats[view.you] ?? { bet: 0 }
    const anyoneBet = Object.values(view.seats).some((seat) => seat.bet >= view.minBet)
    const isHost = view.you === view.hostId
    return `<p class="bet-line">Your bet: <strong>${fmt(mySeat.bet || 0)}</strong></p>
      <div class="bet-chips">
        ${[10, 25, 50, 100].map((amount) => `<button class="btn ghost" data-bet="${amount}" ${busy ? 'disabled' : ''}>${amount}</button>`).join('')}
      </div>
      ${isHost
        ? `<button class="btn gold big" data-deal ${busy || !anyoneBet ? 'disabled' : ''}>${view.round ? 'Deal again' : 'Deal'}</button>
           <p class="fine-print">${anyoneBet ? 'Bets are locked when you deal.' : 'Everyone needs a bet before the deal.'}</p>`
        : '<p class="fine-print">The host deals when the bets are down.</p>'}`
  }

  function paint() {
    if (!view) return
    const key = JSON.stringify([view.phase, view.turn, view.round, view.seats, view.players, view.dealer])
    if (key === lastPaint) return
    lastPaint = key

    root.innerHTML = `<section class="screen room-screen">
      <div class="room-head">
        <div>
          <p class="kicker">Online · ${esc(view.game)} · table ${esc(view.code)}</p>
          <h1>Table ${esc(view.code)}</h1>
        </div>
        <div class="room-head-actions">
          <button class="btn ghost" data-leave>Leave table</button>
        </div>
      </div>
      ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
      <div class="room-grid">
        <div class="felt online-felt">
          <div class="dealer-row">
            <div class="seat-head"><strong>The house</strong><em>${view.dealer.hidden ? 'hole card down' : `total ${view.dealer.total}`}</em></div>
            <div class="seat-cards">
              ${view.dealer.cards.map((card) => cardHTML(cardOf(card), { size: 'sm' })).join('')}
              ${view.dealer.hidden ? cardHTML(null, { size: 'sm', back: true }) : ''}
            </div>
          </div>
          <div class="online-seats">
            ${view.players.map(seatRow).join('') || '<p class="seat-empty">Nobody seated yet.</p>'}
          </div>
          <div class="room-log">${view.log.slice(-3).map((line) => `<span>${esc(line)}</span>`).join('')}</div>
        </div>
        <aside class="room-side">
          <article class="panel">
            <h2>${view.phase === 'betting' ? 'Place your bet' : view.phase === 'acting' ? 'Your move' : 'Settling'}</h2>
            ${controls()}
          </article>
          <article class="panel">
            <h2>Invite a friend</h2>
            <p class="panel-lede">Table code <strong class="code-badge">${esc(view.code)}</strong></p>
            ${invitePanel()}
          </article>
          <article class="panel">
            <h2>House rules</h2>
            <ul class="rules">
              <li>Bets ${view.minBet}–${view.maxBet} online chips</li>
              <li>Dealer stands on all 17s, naturals pay 3:2</li>
              <li>Up to ${view.maxSeats} seats · one hand each</li>
              <li>Standing pat for 45 seconds stands you automatically</li>
            </ul>
          </article>
        </aside>
      </div>
    </section>`

    root.querySelector('[data-leave]').addEventListener('click', leave)
    root.querySelectorAll('[data-invite]').forEach((button) => {
      button.addEventListener('click', () => send('/api/invites', { login: button.dataset.invite, tableId }))
    })
    root.querySelectorAll('[data-bet]').forEach((button) => {
      button.addEventListener('click', () => send(`/api/tables/${tableId}/bet`, { amount: Number(button.dataset.bet) }))
    })
    root.querySelector('[data-deal]')?.addEventListener('click', () => send(`/api/tables/${tableId}/deal`, {}))
    root.querySelectorAll('[data-act]').forEach((button) => {
      button.addEventListener('click', () => send(`/api/tables/${tableId}/act`, { action: button.dataset.act }))
    })
  }

  async function send(path, body) {
    if (busy) return
    busy = true
    error = ''
    try {
      const data = await api(path, { method: 'POST', body })
      if (data.table) {
        view = data.table
        lastPaint = ''
        session.touchChips()
      } else {
        error = 'Invite sent.'
      }
      if (body.login) {
        error = ''
        root.querySelector(`[data-invite="${CSS.escape(body.login)}"]`)?.setAttribute('disabled', 'true')
      }
    } catch (err) {
      error = err?.message ?? 'That did not work.'
      lastPaint = ''
    } finally {
      busy = false
      paint()
    }
  }

  async function load() {
    try {
      const data = await api(`/api/tables/${tableId}`)
      view = data.table
      error = ''
    } catch (err) {
      error = err?.message ?? 'Lost the table.'
    }
    paint()
  }

  async function leave() {
    stop = true
    try {
      await api(`/api/tables/${tableId}/leave`, { method: 'POST' })
    } catch {
      /* the table may already be gone */
    }
    ctx.navigate('online')
  }

  paint()
  load()
  const timer = setInterval(() => {
    if (!stop && document.visibilityState !== 'hidden') load()
  }, 2000)

  return () => {
    stop = true
    clearInterval(timer)
  }
}
