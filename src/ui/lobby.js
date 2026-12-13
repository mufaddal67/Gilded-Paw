import { cardHTML, fmt } from './dom.js'
import { avatarHTML } from './characters.js'
import { dailyFor } from '../lib/economy.js'
import { GAMES } from '../games.js'
import { LOBBY_SLOT } from '../lib/adsense.js'
import { adSlotHTML, wireAdSlots } from './adslot.js'
import { mountInstallCard } from './install.js'

const ACE = { rank: 14, suit: 's' }
const KING = { rank: 13, suit: 'h' }
const QUEEN = { rank: 12, suit: 'd' }

function gameArt(kind) {
  if (kind === 'blackjack') {
    return `<div class="art-stack">
      ${cardHTML(ACE, { size: 'sm' })}
      ${cardHTML({ rank: 10, suit: 'h' }, { size: 'sm' })}
      <span class="art-badge">21</span>
    </div>`
  }
  if (kind === 'holdem') {
    return `<div class="art-stack">
      ${cardHTML(ACE, { size: 'sm' })}
      ${cardHTML(KING, { size: 'sm' })}
      ${cardHTML(QUEEN, { size: 'sm' })}
    </div>`
  }
  return `<div class="art-stack">
    ${cardHTML(QUEEN, { size: 'sm' })}
    ${cardHTML({ rank: 12, suit: 'c' }, { size: 'sm' })}
    ${cardHTML({ rank: 7, suit: 'c' }, { size: 'sm' })}
  </div>`
}

export function mountLobby(root, ctx) {
  const balance = ctx.wallet.balance
  const daily = dailyFor(ctx.wallet.name)

  root.innerHTML = `<section class="screen lobby">
    <div class="install-slot" data-install-slot></div>

    <div class="hero">
      <div class="hero-copy">
        <h1 class="sign-title">The Gilded&nbsp;Paw</h1>
        <p class="lede">Three tables under one smoky lamp. A cat deals blackjack like he owns
        the place, and two regulars will happily take your chips. Honest shuffles, real hand
        rankings, payouts that match the odds.</p>
        <div class="hero-actions">
          <button class="btn gold big" data-go="blackjack">Deal me in</button>
          ${daily.canClaim ? `<button class="btn daily-btn" data-cage>Collect daily chips <b>+${fmt(daily.reward)}</b></button>` : ''}
        </div>
        <p class="hero-balance">You have <strong data-hero-balance>${fmt(balance)}</strong> chips. They are play money: nothing to buy, nothing to cash out.</p>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="hero-glow"></div>
        <div class="hero-cat">${avatarHTML('cat', 'smug', ['bowtie', 'monocle'])}</div>
        <p class="hero-note">House rule #1:<br>the cat deals.<br>House rule #2:<br>see rule #1.</p>
        <div class="fan">
          <div class="fan-card f1">${cardHTML(ACE)}</div>
          <div class="fan-card f2">${cardHTML(KING)}</div>
          <div class="fan-card f3">${cardHTML(QUEEN)}</div>
        </div>
        <div class="hero-chips"><i class="chip"></i><i class="chip"></i><i class="chip"></i></div>
      </div>
    </div>

    <div class="section-head">
      <h2>Tonight's tables</h2>
    </div>

    <div class="table-list">
      ${GAMES.map((game) => `<article class="table-row">
        <button class="table-swatch" data-go="${game.id}" aria-label="Sit down at ${game.title}" tabindex="-1">${gameArt(game.art)}</button>
        <div class="table-row-copy">
          <h3>${game.title}</h3>
          <p>${game.blurb}</p>
        </div>
        <p class="table-row-stakes">${game.stat}</p>
        <button class="btn gold" data-go="${game.id}">Sit down</button>
      </article>`).join('')}
    </div>

    <div class="section-head">
      <h2>House rules</h2>
      <p>Published, so you can check them.</p>
    </div>

    <div class="rules-grid">
      <article class="panel">
        <h3>Blackjack</h3>
        <ul class="rules">
          <li>Six decks, reshuffled at 75% penetration</li>
          <li>Blackjack pays 3:2; insurance pays 2:1</li>
          <li>Dealer stands on all 17s</li>
          <li>Double any first two cards, after split too</li>
          <li>Split to four hands; split aces get one card</li>
        </ul>
      </article>
      <article class="panel">
        <h3>Texas Hold'em</h3>
        <ul class="rules">
          <li>Five seats, 10/20 blinds, button moves each hand</li>
          <li>Friends sit first; the house fills the empty chairs</li>
          <li>No rake: every chip in the pot is paid out</li>
          <li>Best five of seven, ties split the pot</li>
          <li>Side pots for all-ins; uncalled bets returned</li>
          <li>Odd chips go to the first winner left of the button</li>
        </ul>
      </article>
      <article class="panel">
        <h3>Five-card draw</h3>
        <ul class="rules">
          <li>20-chip ante from each player</li>
          <li>Ante, a bet, one draw, then a final bet</li>
          <li>Exact five-card hands; the wheel counts as a straight</li>
          <li>Equal hands split the pot</li>
          <li>The computer bets its equity and bluffs occasionally</li>
        </ul>
      </article>
    </div>

    <article class="panel math-panel">
      <div>
        <h3>No house magic</h3>
        <p class="muted">Why the numbers hold up.</p>
      </div>
      <ul class="math-list">
        <li><strong>Shuffles</strong> use <code>crypto.getRandomValues</code> with rejection sampling, so no card is favoured.</li>
        <li><strong>Poker hands</strong> are scored by category then all five tiebreakers — kickers included.</li>
        <li><strong>Bots</strong> estimate their win probability by simulating the remaining board thousands of times, then compare it with the pot odds.</li>
        <li><strong>Blackjack</strong> runs a real six-deck shoe and the standard basic-strategy chart for these exact rules.</li>
      </ul>
    </article>

    ${balance < 100 ? `<div class="broke-banner">
      <p>You are down to ${fmt(balance)} chips. The cage has your daily drop and a short ad.</p>
      <button class="btn gold" data-cage>Open the chip cage</button>
    </div>` : ''}

    ${adSlotHTML({ slot: LOBBY_SLOT, className: 'lobby-ad' })}
  </section>`

  wireAdSlots(root)
  const unmountInstall = mountInstallCard(root.querySelector('[data-install-slot]'))

  root.querySelectorAll('[data-go]').forEach((button) => {
    button.addEventListener('click', () => ctx.navigate(button.dataset.go))
  })
  root.querySelectorAll('[data-cage]').forEach((button) => {
    button.addEventListener('click', () => ctx.openCage())
  })

  // The cage lives outside this screen, so keep the lobby's teaser honest while
  // it is open: a claimed daily drop should stop offering itself.
  const offWallet = ctx.wallet.subscribe((value) => {
    const hero = root.querySelector('[data-hero-balance]')
    if (hero) hero.textContent = fmt(value)
    if (!dailyFor(ctx.wallet.name).canClaim) root.querySelector('.daily-btn')?.remove()
    if (value >= 100) root.querySelector('.broke-banner')?.remove()
  })
  return () => {
    offWallet()
    unmountInstall()
  }
}
