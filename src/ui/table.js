import { api } from '../lib/api.js'
import { session } from '../lib/session.js'
import { cardHTML, esc, fmt, tableName } from './dom.js'
import { SUIT_SYMBOL, rankLabel } from '../lib/cards.js'
import { chipStackHTML } from '../lib/chips.js'
import { createPokerView, seatConfettiHTML } from './poker.js'
import { playDeals } from './sfx.js'
import { sound } from '../lib/sound.js'
import { fullscreenButtonHTML } from './fullscreen.js'
import { mutes } from '../lib/mute.js'

const RESULT_LABEL = {
  win: 'Wins',
  lose: 'Loses',
  push: 'Push',
  bust: 'Bust',
  blackjack: 'Blackjack',
  left: 'Left',
}

const cardOf = (card) => ({ rank: card.r, suit: card.s })

const BET_CHIPS = [10, 25, 100, 500]
const CHAT_MAX = 240
const PAGE_TITLE = 'The Gilded Paw · Card Room'

/** A live online table. The server deals; this screen only paints. */
export function mountTable(root, ctx) {
  const tableId = ctx.tableId
  let view = null
  let error = ''
  let busy = false
  let lastPaint = ''
  let historyOpen = false
  let lastChat = ''
  let stop = false
  // Consecutive failed reads. The felt keeps its last picture, says it is
  // retrying, and waits longer between tries instead of polling at a dead table.
  let failures = 0
  let celebratedRound = 0
  let chatDraft = ''
  // The chat folds to a translucent corner bubble in theatre mode; it opens on
  // a tap or when a message lands, and stays out of the felt's way otherwise.
  let chatOpen = false
  let inviteOpen = false
  let chatNews = false
  let chatUnread = 0
  let chatSeen = null
  // A first paint with no messages is still a baseline: the first line that
  // arrives later is news, not history to swallow.
  let chatPrimed = false
  // The tab title and a short bell are the only things that reach a player who
  // has looked away; the 45-second clock does not wait for them to come back.
  let turnKey = ''
  const seenCards = new Set()
  const poker = createPokerView()

  /** A card flips and flicks only the first time it is painted. */
  function dealt(card, key, delay = 0) {
    const isNew = !seenCards.has(key)
    if (isNew) seenCards.add(key)
    return cardHTML(cardOf(card), {
      size: 'sm', enter: isNew, flip: isNew, delay: isNew ? delay : 0,
    })
  }

  if (!tableId) {
    root.innerHTML = '<section class="screen"><article class="panel empty-panel"><h2>No table selected</h2><p>Pick one from the online menu.</p><button class="btn gold" data-goto="online">Online tables</button></article></section>'
    root.querySelector('[data-goto]').addEventListener('click', () => ctx.navigate('online'))
    return () => {}
  }

  const isPoker = () => view && view.game !== 'blackjack'

  /** The host names the table; the code stays in the kicker and the invite box. */
  function tableTitle() {
    const host = view?.players?.find((player) => player.host)?.login
    return tableName(host) || `Table ${view?.code ?? ''}`
  }

  /** True while the table is waiting on this player to act or to draw. */
  function waitingOnMe() {
    if (!view || !view.you) return false
    if (view.poker) {
      const poker = view.poker
      if (poker.phase === 'waiting' || poker.phase === 'showdown') return false
      if (poker.phase === 'draw') {
        const seat = poker.seats[view.you]
        return Boolean(seat && seat.reveal && !seat.folded && !seat.drawSubmitted)
      }
      return poker.turn === view.you
    }
    return view.phase === 'acting' && view.turn === view.you
  }

  function openInvite(open) {
    inviteOpen = open
    lastPaint = ''
    paint()
  }

  function checkTurn() {
    const now = waitingOnMe()
    const key = now ? `${view.round}:${view.phase}:${view.turn ?? 'draw'}` : ''
    if (now && key !== turnKey) {
      sound.turn()
      document.title = `Your turn · Table ${view.code}`
    } else if (!now && turnKey) {
      document.title = PAGE_TITLE
    }
    turnKey = key
  }

  function me() {
    return view?.players.find((player) => player.id === view.you) ?? null
  }

  const resultTag = (result, delta) => result
    ? `<span class="seat-result is-${esc(result)}">${RESULT_LABEL[result] ?? esc(result)} ${delta ? `${delta > 0 ? '+' : ''}${fmt(delta)}` : ''}</span>`
    : ''

  /** A split seat shows each hand on its own line, its bet beside it. */
  function seatHands(player, seat, isTurn) {
    const hands = seat.hands?.length ? seat.hands : [{ cards: seat.cards, total: seat.total, bet: seat.bet }]
    const split = hands.length > 1
    return hands.map((hand, h) => {
      // The first hand keeps the key it was dealt with, so a split only animates the new cards.
      const key = (index, card) => `${view.round}:${player.id}:${h ? `${h}:` : ''}${index}:${card.r}${card.s}`
      const live = split && isTurn && h === seat.active
      return `<div class="seat-cards${split ? ' is-split' : ''}${live ? ' is-live' : ''}">
        ${hand.cards.length
          ? hand.cards.map((card, index) => dealt(card, key(index, card), index * 110)).join('')
          : '<span class="seat-empty">no cards</span>'}
        ${hand.total !== null && hand.total !== undefined ? `<span class="seat-total">${hand.total}</span>` : ''}
        ${hand.doubled ? '<span class="pill">doubled</span>' : ''}
        ${split ? `<span class="hand-bet">${fmt(hand.bet)}</span>${resultTag(hand.result, hand.delta)}` : ''}
      </div>`
    }).join('')
  }

  function seatRow(player, popping) {
    const seat = view.seats[player.id] ?? { cards: [], hands: [], bet: 0, result: null, delta: 0, total: null }
    const isTurn = view.phase === 'acting' && view.turn === player.id
    const mine = player.id === view.you
    // During a round the felt carries the whole stake: the bet plus any doubles and splits.
    const onFelt = (view.phase === 'betting' ? seat.bet : seat.stake ?? seat.bet) || 0
    return `<div class="online-seat ${mine ? 'is-me' : ''} ${isTurn ? 'is-turn' : ''}">
      ${popping ? seatConfettiHTML() : ''}
      <div class="seat-head">
        <strong>${esc(player.login)}${player.host ? ' <span class="pill">host</span>' : ''}${mine ? ' <span class="pill">you</span>' : ''}</strong>
        <em>${fmt(player.chips)} chips${player.online ? '' : ' · away'}</em>
      </div>
      ${seatHands(player, seat, isTurn)}
      <div class="seat-foot">
        <span>${onFelt ? `Bet ${fmt(onFelt)}` : 'No bet'}</span>
        ${onFelt ? `<span class="seat-bet">${chipStackHTML(onFelt, { size: 'xs' })}</span>` : ''}
        ${resultTag(seat.result, seat.delta)}
      </div>
    </div>`
  }

  function invitePanel() {
    const seated = new Set(view.players.map((player) => player.login))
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

  function blackjackFelt() {
    // A settled round pops a little confetti on every seat that beat the house.
    const popping = new Set()
    if (view.phase === 'betting' && view.round > 0 && view.round !== celebratedRound) {
      celebratedRound = view.round
      for (const [id, seat] of Object.entries(view.seats)) {
        if (seat.result === 'win' || seat.result === 'blackjack') popping.add(id)
      }
    }
    return `<div class="felt online-felt">
      <div class="dealer-row">
        <div class="seat-head"><strong>The house</strong><em>${view.dealer.hidden ? 'hole card down' : `total ${view.dealer.total}`}</em></div>
        <div class="seat-cards">
          ${view.dealer.cards.map((card, index) => dealt(card, `${view.round}:dealer:${index}:${card.r}${card.s}`, index * 110)).join('')}
          ${view.dealer.hidden
            ? cardHTML(null, {
              size: 'sm',
              back: true,
              enter: !seenCards.has(`${view.round}:dealer:hole`),
              flip: !seenCards.has(`${view.round}:dealer:hole`),
            })
            : ''}
        </div>
      </div>
      <div class="online-seats">
        ${view.players.map((player) => seatRow(player, popping.has(player.id))).join('') || '<p class="seat-empty">Nobody seated yet.</p>'}
      </div>
      <div class="room-log">${view.log.slice(-3).map((line) => `<span>${esc(line)}</span>`).join('')}</div>
    </div>`
  }

  function blackjackControls() {
    if (!me()) {
      return '<p class="fine-print">Spectating. Reload the online menu to take a seat.</p>'
    }
    if (view.phase === 'acting') {
      if (view.turn === view.you) {
        const seat = view.seats[view.you]
        const hands = seat?.hands ?? []
        const can = view.can ?? {}
        const which = hands.length > 1 ? ` · hand ${(seat.active ?? 0) + 1} of ${hands.length}` : ''
        return `<p class="bet-line">Your move${which}</p>
          <div class="bet-controls">
            <button class="btn ghost" data-act="stand" ${busy ? 'disabled' : ''}>Stand</button>
            <button class="btn gold" data-act="hit" ${busy ? 'disabled' : ''}>Hit</button>
            ${can.double ? `<button class="btn ghost" data-act="double" ${busy ? 'disabled' : ''}>Double</button>` : ''}
            ${can.split ? `<button class="btn ghost" data-act="split" ${busy ? 'disabled' : ''}>Split</button>` : ''}
          </div>`
      }
      return `<p class="fine-print">Waiting for ${esc(view.players.find((player) => player.id === view.turn)?.login ?? 'the table')}.</p>`
    }

    const mySeat = view.seats[view.you] ?? { bet: 0 }
    const myBet = mySeat.bet || 0
    const balance = me()?.chips ?? 0
    const anyoneBet = Object.values(view.seats).some((seat) => seat.bet >= view.minBet)
    const isHost = view.you === view.hostId
    const add = (amount) => Math.min(balance, myBet + amount)

    return `<div class="bet-read">
        <span class="kicker">Your bet</span>
        <strong>${fmt(myBet)}</strong>
        <span class="muted">${fmt(balance)} online chips behind</span>
      </div>
      <div class="bet-stack">${myBet > 0 ? chipStackHTML(myBet, { label: true }) : '<span class="muted">No chips on the felt yet</span>'}</div>
      <div class="chip-buttons">
        ${BET_CHIPS.map((amount) => `<button class="btn ghost chip-add" data-add="${amount}"
            ${busy || balance < myBet + amount ? 'disabled' : ''}>+${amount}</button>`).join('')}
        <button class="btn ghost chip-add" data-add="all" ${busy || balance <= myBet ? 'disabled' : ''}>All in</button>
      </div>
      <div class="bet-actions">
        <button class="btn ghost" data-clear-bet ${busy || myBet === 0 ? 'disabled' : ''}>Clear bet</button>
        ${isHost
          ? `<button class="btn gold big" data-deal ${busy || !anyoneBet ? 'disabled' : ''}>${view.round ? 'Deal again' : 'Deal'}</button>`
          : ''}
      </div>
      <p class="fine-print">Bets ${view.minBet}–${view.maxBet} online chips. ${anyoneBet
        ? (isHost ? 'Bets are locked when you deal.' : 'The host deals when the bets are down.')
        : 'Everyone needs a bet before the deal.'}</p>`
  }

  function chatPanel() {
    const myLogin = me()?.login ?? ''
    const messages = visibleChat()
    const latest = messages[messages.length - 1]
    // Another player's name is a button: tapping it mutes them in this browser.
    const name = (login) => login === myLogin
      ? `<strong>${esc(login)}</strong>`
      : `<strong><button type="button" class="chat-name" data-mute="${esc(login)}"
          title="Mute ${esc(login)}" aria-label="Mute ${esc(login)}">${esc(login)}</button></strong>`
    const rows = messages.length
      ? messages.map((message) => `<p class="chat-msg${message.login === myLogin ? ' is-me' : ''}">
          ${name(message.login)}<span>${esc(message.body)}</span>
        </p>`).join('')
      : '<p class="chat-empty">Nothing said yet. Only the players at this table can read this. Tap a name to mute that player.</p>'
    const mutedHere = mutes.list().filter((login) => (view.chat ?? []).some((m) => m.login.toLowerCase() === login))
    const mutedRow = mutedHere.length
      ? `<p class="chat-muted">Muted: ${mutedHere.map((login) => {
          const shown = (view.chat ?? []).find((m) => m.login.toLowerCase() === login)?.login ?? login
          return `<button type="button" class="chat-unmute" data-unmute="${esc(login)}" aria-label="Unmute ${esc(shown)}">${esc(shown)} ✕</button>`
        }).join(' ')}</p>`
      : ''
    // Outside full screen the chat is always open, so the title is plain text.
    // The button only exists in theatre mode, where the bubble folds away.
    return `<article class="panel chat-panel ${chatOpen ? 'is-open' : ''} ${chatNews ? 'has-news' : ''}" data-chat-panel>
      <div class="chat-head">
        <h2 class="chat-title">Table chat</h2>
        ${chatUnread ? `<span class="chat-unread" aria-label="${chatUnread} unread">${chatUnread}</span>` : ''}
        <span class="chat-caret" aria-hidden="true">▾</span>
        <button class="chat-toggle" type="button" data-chat-toggle aria-expanded="${chatOpen}"
          aria-label="Table chat"></button>
      </div>
      ${latest ? `<p class="chat-peek">${esc(latest.login)}: ${esc(latest.body)}</p>` : ''}
      <div class="chat-body">
        <div class="chat-log" data-chat-log aria-live="polite">${rows}</div>
        ${mutedRow}
        <form class="chat-form" data-chat-form>
          <input type="text" name="message" maxlength="${CHAT_MAX}" value="${esc(chatDraft)}"
            placeholder="Say something…" autocomplete="off" aria-label="Message the table" />
          <button class="btn gold" type="submit">Send</button>
        </form>
      </div>
    </article>`
  }

  /**
   * Keep an open bubble above the on-screen keyboard. The visual viewport
   * shrinks when the keyboard appears, the layout viewport does not, so a
   * fixed panel would otherwise put its input under the keys.
   */
  function fitChat() {
    const panel = root.querySelector('[data-chat-panel]')
    if (!panel || !chatOpen || !document.body.classList.contains('is-theater')) return
    const vv = window.visualViewport
    const top = panel.getBoundingClientRect().top
    const room = (vv ? vv.height : window.innerHeight) - top - 10
    panel.style.maxHeight = `${Math.max(150, Math.round(room))}px`
  }

  /** In theatre mode the chat is a corner bubble: fold it or unfold it in place. */
  function toggleChat(force) {
    chatOpen = force ?? !chatOpen
    if (chatOpen) {
      chatNews = false
      chatUnread = 0
      chatSeen = visibleChat().at(-1)?.id ?? chatSeen
    }
    const panel = root.querySelector('[data-chat-panel]')
    if (!panel) return
    panel.classList.toggle('is-open', chatOpen)
    if (chatOpen) panel.classList.remove('has-news')
    panel.querySelector('.chat-unread')?.remove()
    panel.querySelector('[data-chat-toggle]')?.setAttribute('aria-expanded', String(chatOpen))
    if (!chatOpen) {
      panel.style.maxHeight = ''
      return
    }
    const log = panel.querySelector('[data-chat-log]')
    if (log) log.scrollTop = log.scrollHeight
    fitChat()
    const input = panel.querySelector('[data-chat-form] input')
    input?.focus()
    input?.scrollIntoView({ block: 'nearest' })
  }

  /** Where the caret sits if the player is typing in chat, else null. */
  function chatFocusState() {
    const element = document.activeElement
    if (!element || !element.closest?.('[data-chat-form]')) return null
    return { caret: element.selectionStart ?? element.value.length }
  }

  /** The room repaints every two seconds, so the draft and the caret outlive it. */
  /** The chat minus anyone this browser has muted. */
  function visibleChat() {
    return (view?.chat ?? []).filter((message) => !mutes.has(message.login))
  }

  function wireChat(root, focus) {
    root.querySelectorAll('[data-mute]').forEach((button) => {
      button.addEventListener('click', () => { mutes.mute(button.dataset.mute); patchChat() })
    })
    root.querySelectorAll('[data-unmute]').forEach((button) => {
      button.addEventListener('click', () => { mutes.unmute(button.dataset.unmute); patchChat() })
    })
    const form = root.querySelector('[data-chat-form]')
    if (!form) return
    const input = form.querySelector('input')
    input.addEventListener('input', () => { chatDraft = input.value })
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const text = input.value.trim()
      if (!text) return
      postChat(text)
    })
    if (focus) {
      input.focus()
      const caret = Math.min(focus.caret, input.value.length)
      input.setSelectionRange(caret, caret)
    }
  }

  async function postChat(text) {
    try {
      const data = await api(`/api/tables/${tableId}/chat`, { method: 'POST', body: { body: text } })
      if (data.chat) view.chat = data.chat
      chatDraft = ''
      error = ''
    } catch (err) {
      error = err?.message ?? 'That message did not send.'
    }
    lastPaint = ''
    paint()
    if (!error) root.querySelector('[data-chat-form] input')?.focus()
  }

  /** Hold'em: skip the next deals without leaving the chair. */
  function awayToggle() {
    const poker = view.poker
    if (poker?.kind !== 'holdem' || !view.players.some((player) => player.id === view.you)) return ''
    if (poker.away) {
      return `<div class="away-row is-away">
        <p class="fine-print">${poker.awayIdle
          ? 'The clock played your last two hands, so you are sitting out until you come back.'
          : 'You are sitting out. The house plays your chair until you come back.'}</p>
        <button class="btn gold" type="button" data-away="0" ${busy ? 'disabled' : ''}>I'm back, deal me in</button>
      </div>`
    }
    return `<div class="away-row">
      <button class="btn ghost" type="button" data-away="1" ${busy ? 'disabled' : ''}>Sit out next hand</button>
    </div>`
  }

  /** The last few settled hands, every card face up, newest first. */
  function historyPanel() {
    const hands = view.poker?.history ?? []
    if (!hands.length) return ''
    const text = (cards) => cards.map((card) => {
      const red = card.s === 'h' || card.s === 'd'
      return `<span class="hh-card${red ? ' is-red' : ''}">${rankLabel(card.r)}${SUIT_SYMBOL[card.s]}</span>`
    }).join('')
    const rows = hands.map((entry) => `<li class="hh-hand">
        <p class="hh-summary"><span class="hh-no">Hand ${entry.hand}</span> ${esc(entry.summary)}</p>
        ${entry.board.length ? `<p class="hh-board"><span class="hh-label">Board</span>${text(entry.board)}</p>` : ''}
        <ul class="hh-seats">${entry.hands.map((hand) => `<li class="${hand.won ? 'is-winner' : ''}${hand.folded ? ' is-folded' : ''}">
            <span class="hh-login">${esc(hand.login)}</span>
            <span class="hh-cards">${text(hand.cards)}</span>
            <span class="hh-detail">${hand.won ? `+${fmt(hand.won)}` : hand.folded ? 'folded' : esc(hand.detail ?? '')}</span>
          </li>`).join('')}</ul>
      </li>`).join('')
    return `<article class="panel room-history">
      <details data-history ${historyOpen ? 'open' : ''}>
        <summary><h2>Recent hands</h2><span class="hh-count">${hands.length}</span></summary>
        <ol class="hh-list">${rows}</ol>
        <p class="fine-print">Every deck is shuffled on the server from a cryptographic random source. Each hand appears here, all cards up, once it settles.</p>
      </details>
    </article>`
  }

  function rules() {
    if (isPoker()) return `<ul class="rules">
      <li>${view.poker.kind === 'draw'
        ? 'Heads-up: one friend across the table'
        : 'Five chairs: friends first, then the house fills the rest'}</li>
      <li>${poker.rules(view)}</li>
      <li>Hole cards stay hidden until the showdown — a folded hand is always shown</li>
      <li>45 seconds on the clock, then the table checks or folds for you</li>
    </ul>`
    return `<ul class="rules">
      <li>Bets ${view.minBet}–${view.maxBet} online chips</li>
      <li>Dealer stands on all 17s, naturals pay 3:2</li>
      <li>Up to ${view.maxSeats} seats · double on any two cards, split pairs to ${view.maxHands ?? 4} hands</li>
      <li>Split aces take one card each · the dealer peeks for blackjack</li>
      <li>Standing pat for 45 seconds stands you automatically</li>
    </ul>`
  }

  /** First paint, and the screen after a failed first read: the room may
   *  still be opening, or the link may be stale. Never leave a blank page. */
  function bootShell() {
    const key = `boot:${error}`
    if (key === lastPaint) return
    lastPaint = key
    root.innerHTML = `<section class="screen room-screen">
      <article class="panel empty-panel">
        <h2>${error ? 'Table unavailable' : 'Opening the table'}</h2>
        <p>${esc(error || 'Fetching the seats, the cards and the pot.')}</p>
        ${error
          ? '<div class="boot-actions"><button class="btn ghost" data-retry>Try again</button><button class="btn" data-goto-online>Online tables</button></div>'
          : ''}
      </article>
    </section>`
    root.querySelector('[data-retry]')?.addEventListener('click', () => { error = ''; lastPaint = ''; load() })
    root.querySelector('[data-goto-online]')?.addEventListener('click', () => ctx.navigate('online'))
  }

  /**
   * Replace only the chat panel. A new line used to rebuild the whole screen,
   * which restarted card animations and threw away the felt's scroll, so the
   * chat is patched in place when nothing else changed.
   */
  function patchChat() {
    const oldPanel = root.querySelector('[data-chat-panel]')
    if (!oldPanel) return false
    const oldLog = oldPanel.querySelector('[data-chat-log]')
    const atBottom = !oldLog || oldLog.scrollHeight - oldLog.scrollTop - oldLog.clientHeight < 48
    const focus = chatFocusState()
    const holder = document.createElement('div')
    holder.innerHTML = chatPanel()
    const panel = holder.firstElementChild
    if (!panel) return false
    oldPanel.replaceWith(panel)
    wireChat(root, focus)
    root.querySelector('[data-chat-toggle]')?.addEventListener('click', () => toggleChat())
    const log = panel.querySelector('[data-chat-log]')
    if (log && atBottom) log.scrollTop = log.scrollHeight
    if (chatOpen) fitChat()
    return true
  }

  function paint() {
    if (!view) {
      bootShell()
      return
    }
    checkTurn()

    // Chat bookkeeping runs before the paint keys: a line that lands while the
    // felt is unchanged still has to raise the bubble and its count.
    // Muted players' lines never raise the bubble or the unread count.
    const messages = visibleChat()
    const latestChat = messages.at(-1)
    if (latestChat?.id && latestChat.id !== chatSeen) {
      if (chatPrimed && !chatOpen) {
        // Count every line that arrived since the last read, not every paint:
        // two messages between polls used to show as one.
        const seenAt = messages.findIndex((message) => message.id === chatSeen)
        const fresh = seenAt >= 0 ? messages.length - seenAt - 1 : 1
        if (fresh > 0) {
          chatNews = true
          chatUnread = Math.min(99, chatUnread + fresh)
        }
      }
      chatSeen = latestChat.id
    }
    chatPrimed = true

    // The whole poker object is in the key: without its phase and seats, a
    // table that moved from betting to the draw (or a seat that just drew)
    // looked unchanged and the follower's screen never repainted.
    const key = JSON.stringify([view.game, view.phase, view.turn, view.round, view.seats, view.players, view.dealer, view.poker, failures > 0, inviteOpen])
    const chatKey = JSON.stringify([view.chat?.length, view.chat?.at(-1)?.id, chatOpen, chatNews, chatUnread])
    if (key === lastPaint) {
      if (chatKey === lastChat) return
      lastChat = chatKey
      if (patchChat()) return
    }
    lastPaint = key
    lastChat = chatKey

    // Keep the chat pinned to the newest line unless the reader scrolled back,
    // and put the caret back if the player was mid-sentence when this repaint ran.
    const oldLog = root.querySelector('[data-chat-log]')
    const chatAtBottom = !oldLog || oldLog.scrollHeight - oldLog.scrollTop - oldLog.clientHeight < 48
    const chatFocus = chatFocusState()

    const pokerView = isPoker()
    const heading = pokerView
      ? (view.poker.phase === 'showdown' ? 'Hand over' : view.poker.phase === 'draw' ? 'The draw' : 'Your move')
      : view.phase === 'betting' ? 'Place your bet' : view.phase === 'acting' ? 'Your move' : 'Settling'

    root.innerHTML = `<section class="screen room-screen">
      ${failures ? '<p class="form-error" role="alert">Lost the table. Retrying…</p>' : ''}
      <div class="room-head">
        <div>
          <p class="kicker">Online · ${esc(view.poker?.label ?? view.game)} · table ${esc(view.code)}</p>
          <h1>${esc(tableTitle())}</h1>
        </div>
        <div class="room-head-actions">
          ${fullscreenButtonHTML()}
          <button class="btn ghost" data-leave>Leave table</button>
          <button class="btn ghost invite-open" type="button" data-invite-open
            aria-expanded="${inviteOpen}" aria-controls="room-invite">Invite</button>
        </div>
      </div>
      ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
      <div class="room-grid">
        ${pokerView ? poker.felt(view) : blackjackFelt()}
        <aside class="room-side">
          <article class="panel room-actions">
            <h2>${heading}</h2>
            ${pokerView ? poker.side(view, busy) : blackjackControls()}
            ${awayToggle()}
          </article>
          ${chatPanel()}
          <article class="panel room-invite ${inviteOpen ? 'is-open' : ''}" id="room-invite">
            <h2>Invite a friend
              <button class="btn ghost invite-close" type="button" data-invite-close>Close</button>
            </h2>
            <p class="panel-lede">Table code <strong class="code-badge">${esc(view.code)}</strong></p>
            ${invitePanel()}
          </article>
          ${pokerView ? historyPanel() : ''}
          <article class="panel room-rules">
            <h2>House rules</h2>
            ${rules()}
          </article>
        </aside>
      </div>
    </section>`

    playDeals(root)
    if (view.dealer?.hidden) seenCards.add(`${view.round}:dealer:hole`)

    const chatLog = root.querySelector('[data-chat-log]')
    if (chatLog && chatAtBottom) chatLog.scrollTop = chatLog.scrollHeight
    wireChat(root, chatFocus)

    root.querySelector('[data-away]')?.addEventListener('click', (event) => {
      send(`/api/tables/${tableId}/away`, { away: event.currentTarget.dataset.away === '1' })
    })
    root.querySelector('[data-history]')?.addEventListener('toggle', (event) => { historyOpen = event.target.open })
    root.querySelector('[data-leave]').addEventListener('click', leave)
    root.querySelector('[data-chat-toggle]')?.addEventListener('click', () => toggleChat())
    root.querySelector('[data-invite-open]')?.addEventListener('click', () => openInvite(true))
    root.querySelector('[data-invite-close]')?.addEventListener('click', () => openInvite(false))
    if (chatOpen) fitChat()
    root.querySelectorAll('[data-invite]').forEach((button) => {
      button.addEventListener('click', () => send('/api/invites', { login: button.dataset.invite, tableId }))
    })

    if (pokerView) {
      poker.wire(root, {
        deal: () => send(`/api/tables/${tableId}/deal`, {}),
        act: (action) => send(`/api/tables/${tableId}/act`, action),
        draw: (indices) => send(`/api/tables/${tableId}/draw`, { indices }),
        repaint: () => { lastPaint = ''; paint() },
      }, view)
      return
    }

    root.querySelectorAll('[data-add]').forEach((button) => {
      button.addEventListener('click', () => {
        const myBet = view.seats[view.you]?.bet ?? 0
        const balance = me()?.chips ?? 0
        const amount = button.dataset.add === 'all'
          ? balance
          : Math.min(balance, myBet + Number(button.dataset.add))
        send(`/api/tables/${tableId}/bet`, { amount })
      })
    })
    root.querySelector('[data-clear-bet]')?.addEventListener('click', () => {
      send(`/api/tables/${tableId}/bet`, { amount: 0 })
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
        // The table payload already carries this seat's stack, so syncing it is
        // enough — the old extra /api/me/chips GET doubled every action's traffic.
        if (me()?.chips !== undefined) ctx.wallet.sync(me().chips)
      } else if (body.login) {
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
      // Catch the house's reply without waiting out the whole tick.
      setTimeout(() => { if (!stop && !busy) load() }, 300)
    }
  }

  let polling = false
  async function load() {
    if (polling || stop) return
    polling = true
    try {
      const data = await api(`/api/tables/${tableId}`)
      view = data.table
      if (me()?.chips !== undefined) ctx.wallet.sync(me().chips)
      error = ''
      failures = 0
    } catch (err) {
      failures += 1
      error = err?.message ?? 'Lost the table.'
    } finally {
      polling = false
    }
    paint()
  }

  /** The title belongs to this table; clear it when the screen goes away. */
  function stopTurnAlert() {
    if (turnKey) document.title = PAGE_TITLE
    turnKey = ''
  }

  async function leave() {
    stop = true
    stopTurnAlert()
    try {
      await api(`/api/tables/${tableId}/leave`, { method: 'POST' })
    } catch {
      /* the table may already be gone */
    }
    if (me()?.chips !== undefined) ctx.wallet.sync(me().chips)
    ctx.navigate('online')
  }

  paint()
  load()

  // One poll in flight at a time. A hosted database can take a second or two
  // per request, and a fixed interval stacked those requests on top of each
  // other until a click waited behind the whole pile. Now the next poll is
  // only scheduled once this one has answered, and an action in flight wins.
  let timer = 0
  // A dead table backs off to one try every 8 seconds; a live one keeps 1 s.
  const pollDelay = () => (failures ? Math.min(8000, 1000 * 2 ** Math.min(failures - 1, 3)) : 1000)
  function schedulePoll(delay = pollDelay()) {
    if (stop) return
    clearTimeout(timer)
    timer = setTimeout(async () => {
      if (stop) return
      if (document.visibilityState !== 'hidden' && !busy) await load()
      schedulePoll()
    }, delay)
  }
  schedulePoll()

  // Coming back to the tab should not wait out the rest of the tick.
  const wake = () => {
    if (document.visibilityState === 'visible' && !stop) {
      load()
      schedulePoll()
    }
  }
  document.addEventListener('visibilitychange', wake)

  // The bubble folds on Escape or a tap on the felt, so a player who opened it
  // to type can always get their table back without hunting for the title.
  const onKey = (event) => {
    if (event.key !== 'Escape') return
    if (inviteOpen) openInvite(false)
    else if (chatOpen) toggleChat(false)
  }
  const onPickOutside = (event) => {
    if (!chatOpen) return
    if (event.target.closest?.('[data-chat-panel]')) return
    if (event.target.closest?.('[data-chat-toggle]')) return
    toggleChat(false)
  }
  const viewport = window.visualViewport
  const onViewport = () => fitChat()
  document.addEventListener('keydown', onKey)
  document.addEventListener('pointerdown', onPickOutside)
  viewport?.addEventListener('resize', onViewport)

  return () => {
    stop = true
    stopTurnAlert()
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', wake)
    document.removeEventListener('keydown', onKey)
    document.removeEventListener('pointerdown', onPickOutside)
    viewport?.removeEventListener('resize', onViewport)
  }
}
