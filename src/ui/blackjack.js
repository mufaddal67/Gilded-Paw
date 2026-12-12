import { Blackjack, handValue, isBlackjack } from '../lib/blackjack.js'
import { ACTION_LABEL, advise } from '../lib/strategy.js'
import { cardId } from '../lib/cards.js'
import { avatarHTML } from './characters.js'
import { voiceFor } from '../lib/banter.js'
import { cardHTML, chipsHTML, esc, fmt } from './dom.js'
import { chipStackHTML, snapChips } from '../lib/chips.js'
import { sound } from '../lib/sound.js'
import { playDeals } from './sfx.js'
import { celebrateWin } from './celebrate.js'
import { fullscreenButtonHTML } from './fullscreen.js'

const CHIPS = [5, 25, 100, 500]

export function mountBlackjack(root, ctx) {
  const game = new Blackjack()
  let bet = snapChips(Math.min(25, ctx.wallet.balance), { min: 5 })
  let lastBet = bet
  let staked = 0
  let credited = -1
  let seen = new Set()
  let disposed = false
  let bettingOpen = true
  let dealerLine = null

  function cardFor(card, options = {}) {
    const id = cardId(card)
    const enter = !seen.has(id)
    seen.add(id)
    const delay = enter ? (options.delay ?? 0) : 0
    return cardHTML(card, { ...options, enter, delay, flip: enter })
  }

  function debit(amount) {
    if (!ctx.wallet.take(amount)) return false
    staked += amount
    return true
  }

  function settleIfDone() {
    if (game.phase === 'done' && game.settlement && credited !== game.round) {
      ctx.wallet.add(game.settlement.totalReturn)
      credited = game.round
      if (game.settlement.totalReturn > staked) celebrateWin()
      dealerLine = vesperSays(game.settlement.totalReturn - staked)
    }
  }

  // Vesper's line for the round, from the house's side of the table: the
  // special moments (a natural, a bust) win over a plain win or loss.
  function vesperSays(net) {
    const settlement = game.settlement
    const results = game.hands.map((hand) => hand.result)
    let event = null
    if (results.includes('blackjack')) event = 'playerBlackjack'
    else if (settlement.dealerBlackjack && net < 0) event = 'dealerBlackjack'
    else if (results.length && results.every((r) => r === 'bust')) event = 'playerBust'
    else if (settlement.dealerBust && net > 0) event = 'dealerBust'
    return voiceFor('vesper').react({
      result: net > 0 ? 'lose' : net < 0 ? 'win' : 'push',
      amount: Math.abs(net),
      big: Math.abs(net) >= 200,
      event,
    })
  }

  function deal() {
    if (!bettingOpen) return
    const stake = snapChips(Math.min(bet, ctx.wallet.balance), { min: 5 })
    if (stake < 5) return
    staked = 0
    if (!debit(stake)) return
    sound.chip()
    bettingOpen = false
    seen = new Set()
    lastBet = stake
    game.startRound(stake)
    settleIfDone()
    render()
  }

  function act(kind) {
    if (kind === 'hit') game.hit()
    else if (kind === 'stand') game.stand()
    else if (kind === 'double') {
      const hand = game.currentHand
      if (!hand || !game.canDouble() || !debit(hand.bet)) return
      sound.chip()
      game.double()
    } else if (kind === 'split') {
      const hand = game.currentHand
      if (!hand || !game.canSplit() || !debit(hand.bet)) return
      sound.chip()
      game.split()
    }
    settleIfDone()
    render()
  }

  function insurance(take) {
    if (game.phase !== 'insurance') return
    if (take) {
      const stake = Math.min(game.maxInsurance, ctx.wallet.balance)
      if (stake > 0 && debit(stake)) game.takeInsurance(stake)
      else game.declineInsurance()
    } else {
      game.declineInsurance()
    }
    settleIfDone()
    render()
  }

  function nextRound() {
    if (game.phase !== 'done') return
    bettingOpen = true
    // Clear the settled hand off the felt. Leaving game.dealer/game.hands in
    // place showed the previous round's cards while the next bet was placed.
    game.phase = 'bet'
    game.dealer = []
    game.hands = []
    game.settlement = null
    game.insurance = 0
    staked = 0
    dealerLine = null
    const affordable = snapChips(Math.min(lastBet, ctx.wallet.balance))
    bet = affordable >= 5 ? affordable : 0
    render()
  }

  function handHTML(hand, index, initialDeal) {
    const active = game.phase === 'player' && game.active === index
    const value = handValue(hand.cards)
    const bust = value.total > 21
    const badges = []
    if (!hand.split && isBlackjack(hand.cards)) badges.push('<span class="badge gold">Blackjack</span>')
    if (hand.doubled) badges.push('<span class="badge">Double</span>')
    if (bust) badges.push('<span class="badge bad">Bust</span>')
    if (game.phase === 'done' && hand.result) {
      const labels = { win: 'Win', lose: 'Lost', push: 'Push', bust: 'Lost', blackjack: 'Paid 3:2' }
      const tone = hand.result === 'win' || hand.result === 'blackjack' ? 'gold' : hand.result === 'push' ? '' : 'bad'
      badges.push(`<span class="badge ${tone}">${labels[hand.result]}</span>`)
    }

    return `<div class="bj-hand ${active ? 'active' : ''} ${bust ? 'busted' : ''}">
      <div class="hand-cards">${hand.cards.map((card, ci) => cardFor(card, {
        size: 'sm',
        delay: initialDeal && ci < 2 ? 110 + ci * 110 : 0,
      })).join('')}</div>
      <div class="hand-meta">
        <span class="total">${value.total}${value.soft && value.total <= 21 ? '<i> soft</i>' : ''}</span>
        <span class="bet-chip">${fmt(hand.bet)}</span>
        ${badges.join('')}
      </div>
      <div class="hand-bet">${chipStackHTML(hand.bet, { size: 'sm' })}</div>
    </div>`
  }

  function actionsPanel() {
    if (bettingOpen) {
      if (ctx.wallet.balance < 5) {
        return `<div class="broke-banner inline">
          <p>You are out of chips. The cage has your daily drop and a short ad.</p>
          <button class="btn gold" data-cage>Open the chip cage</button>
        </div>`
      }
      return `<div class="bet-bar">
        <div class="bet-read">
          <span class="kicker">Your bet</span>
          <strong>${fmt(bet)}</strong>
          <span class="muted">${fmt(ctx.wallet.balance)} behind</span>
        </div>
        <div class="chip-buttons">
          ${CHIPS.map((value) => `<button class="chip-btn v${value}" data-chip="${value}" ${value > ctx.wallet.balance ? 'disabled' : ''}>${value}</button>`).join('')}
          <button class="chip-btn" data-chip="all">All in</button>
        </div>
        <div class="bet-actions">
          <button class="btn ghost" data-act="clear" ${bet <= 0 ? 'disabled' : ''}>Clear</button>
          <button class="btn gold" data-act="deal" ${bet < 5 || bet > ctx.wallet.balance ? 'disabled' : ''}>Deal</button>
        </div>
      </div>`
    }

    if (game.phase === 'insurance') {
      const amount = Math.min(game.maxInsurance, ctx.wallet.balance)
      return `<div class="insurance-panel">
        <div>
          <p class="kicker">Dealer shows an ace</p>
          <p>Insurance costs <strong>${fmt(amount)}</strong> and pays <strong>2:1</strong> if the hole card is a ten.</p>
        </div>
        <div class="insurance-actions">
          <button class="btn gold" data-act="insure" ${amount <= 0 ? 'disabled' : ''}>Insure ${fmt(amount)}</button>
          <button class="btn ghost" data-act="no-insure">No thanks</button>
        </div>
      </div>`
    }

    if (game.phase === 'player') {
      const hand = game.currentHand
      const book = hand
        ? advise(hand.cards, game.dealerUpcard, { canDouble: game.canDouble(), canSplit: game.canSplit() })
        : null
      return `<div class="bj-actions">
        <div class="book">
          <span class="kicker">Basic strategy</span>
          <strong data-book>${book ? ACTION_LABEL[book] : '—'}</strong>
        </div>
        <div class="action-buttons">
          <button class="btn" data-act="hit">Hit</button>
          <button class="btn" data-act="stand">Stand</button>
          <button class="btn ghost" data-act="double" ${game.canDouble() && ctx.wallet.balance >= (hand?.bet ?? 0) ? '' : 'disabled'}>Double</button>
          <button class="btn ghost" data-act="split" ${game.canSplit() && ctx.wallet.balance >= (hand?.bet ?? 0) ? '' : 'disabled'}>Split</button>
        </div>
      </div>`
    }

    const settlement = game.settlement
    const net = settlement ? settlement.totalReturn - staked : 0
    const tone = net > 0 ? 'good' : net < 0 ? 'bad' : 'even'
    return `<div class="result-banner ${tone}">
      <div class="result-copy">
        <p class="kicker">Round ${game.round} settled</p>
        <h2>${net > 0 ? `You won ${fmt(net)} this hand` : net < 0 ? `You lost ${fmt(-net)} this hand` : 'Push — you broke even this hand'}</h2>
        <p class="muted">This hand: staked ${fmt(staked)} · returned ${fmt(settlement?.totalReturn ?? 0)}${
          settlement?.insuranceStake ? ` · insurance ${settlement.insuranceReturn ? 'paid 2:1' : 'lost'}` : ''
        }</p>
        ${dealerLine ? `<div class="banter"><p class="banter-line">
          <span class="banter-face">${avatarHTML('cat', net > 0 ? 'sad' : net < 0 ? 'happy' : 'smug', ['bowtie', 'monocle'])}</span>
          <span><strong>Vesper</strong> “${esc(dealerLine)}”</span>
        </p></div>` : ''}
      </div>
      <button class="btn gold" data-act="next">Next hand</button>
    </div>`
  }

  function render() {
    const reveal = game.revealHole
    const initialDeal = !reveal && game.hands.length === 1 &&
      game.hands[0].cards.length === 2 && game.dealer.length === 2
    const dealerCards = game.dealer.length
      ? game.dealer.map((card, index) => {
        if (index === 1 && !reveal) {
          return cardHTML(null, { back: true, enter: initialDeal, flip: initialDeal, delay: initialDeal ? 330 : 0 })
        }
        return cardFor(card, { delay: initialDeal && index === 0 ? 0 : initialDeal ? 330 : 0 })
      }).join('')
      : ''
    const dealerValue = handValue(game.dealer)
    const dealerLabel = game.dealer.length
      ? reveal
        ? `${dealerValue.total}${dealerValue.soft ? ' soft' : ''}`
        : `${handValue([game.dealer[0]]).total} + ?`
      : ''
    const dealerWon = game.phase === 'done' && game.settlement?.dealerBlackjack
    const dealerBust = game.phase === 'done' && game.settlement?.dealerBust
    const dealerMood = dealerWon ? 'happy' : dealerBust ? 'sad' : game.phase === 'done' ? 'smug' : 'neutral'

    root.innerHTML = `<section class="screen game-screen">
      <header class="game-head">
        <div>
          <p class="kicker">Table 1 · Six decks · Dealer stands on 17</p>
          <h1>Blackjack</h1>
        </div>
        <div class="game-head-side">
          <span class="rule-chips"><b>3:2</b> naturals <b>2:1</b> insurance <b>DAS</b> allowed</span>
          <span class="chip-counter">${chipsHTML(ctx.wallet.balance)}</span>
          ${fullscreenButtonHTML()}
          <button class="btn ghost" id="leave">Leave table</button>
        </div>
      </header>

      <div class="felt bj-felt">
        <div class="shoe-info">
          <span>${game.shoeRemaining} cards in the shoe</span>
          ${game.reshuffled ? '<span class="tag gold">freshly shuffled</span>' : ''}
        </div>

        <div class="dealer-zone">
          <div class="dealer-line">
            <span class="avatar-wrap ${dealerMood}">${avatarHTML('cat', dealerMood, ['bowtie', 'monocle'])}</span>
            <div class="dealer-id"><strong>Vesper</strong><span>The house</span></div>
            ${dealerLabel ? `<span class="total-pill">${dealerLabel}</span>` : ''}
          </div>
          <div class="hand-cards">${dealerCards}</div>
        </div>

        <div class="bj-divider"><span>${bettingOpen ? 'Place your bet' : game.phase === 'done' ? 'Round over' : 'House rules · 3:2 · S17 · DAS'}</span></div>

        <div class="player-zone">
          <div class="bet-circle">${bettingOpen
            ? (bet > 0 ? chipStackHTML(bet, { label: true }) : '<span class="muted">No bet yet</span>')
            : ''}</div>
        <div class="bj-hands">
            ${game.hands.length
              ? game.hands.map((hand, index) => handHTML(hand, index, initialDeal)).join('')
              : '<p class="muted center">Six-deck shoe, shuffled with crypto randomness.</p>'}
          </div>
        </div>
      </div>

      <div class="action-zone">${actionsPanel()}</div>
      <p class="table-log">Insurance pays 2:1 · Blackjack pays 3:2 · Dealer stands on all 17s · The cat is not insured.</p>
    </section>`

    playDeals(root)

    root.querySelector('#leave')?.addEventListener('click', () => ctx.navigate('lobby'))
    root.querySelector('[data-act="deal"]')?.addEventListener('click', deal)
    root.querySelector('[data-act="clear"]')?.addEventListener('click', () => { bet = 0; render() })
    root.querySelector('[data-act="next"]')?.addEventListener('click', nextRound)
    root.querySelector('[data-act="insure"]')?.addEventListener('click', () => insurance(true))
    root.querySelector('[data-act="no-insure"]')?.addEventListener('click', () => insurance(false))
    root.querySelector('[data-act="hit"]')?.addEventListener('click', () => act('hit'))
    root.querySelector('[data-act="stand"]')?.addEventListener('click', () => act('stand'))
    root.querySelector('[data-act="double"]')?.addEventListener('click', () => act('double'))
    root.querySelector('[data-act="split"]')?.addEventListener('click', () => act('split'))
    root.querySelectorAll('[data-cage]').forEach((button) => {
      button.addEventListener('click', () => ctx.openCage())
    })
    root.querySelectorAll('[data-chip]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!bettingOpen) return
        if (button.dataset.chip === 'all') bet = snapChips(ctx.wallet.balance)
        else bet = snapChips(Math.min(ctx.wallet.balance, bet + Number(button.dataset.chip)))
        sound.chip()
        render()
      })
    })
  }

  render()

  return () => {
    disposed = true
  }
}
