import {
  ADS_PER_DAY, DAILY_REWARDS, adsFor, claimDaily, dailyFor, grantAdReward,
} from '../lib/economy.js'
import { hasNativeAds, showRewarded } from '../lib/ads.js'
import { TOP_UP } from '../lib/wallet.js'
import { sound } from '../lib/sound.js'
import { celebrateWin } from './celebrate.js'
import { esc, fmt } from './dom.js'
import { showAdBreak } from './adbreak.js'

/**
 * The chip cage: a bottom sheet on phones, a dialog on wide screens. It is the
 * one place chips come from besides winning — daily drop, rewarded ad, and the
 * house tick when a stack is truly empty.
 */
export function createCage({ wallet, onChange = () => {} }) {
  const host = document.createElement('div')
  host.className = 'cage-host'
  host.hidden = true
  document.body.append(host)

  let isOpen = false
  let busy = false
  let flash = ''

  const daily = () => dailyFor(wallet.name)

  function streakCard() {
    const view = daily()
    const tiles = DAILY_REWARDS.map((amount, index) => {
      const day = index + 1
      const done = day <= view.claimedDays
      const today = view.canClaim && day === view.day
      const classes = ['streak-day',
        day === DAILY_REWARDS.length ? 'is-big' : '',
        done ? 'is-done' : '',
        today ? 'is-today' : '',
      ].filter(Boolean).join(' ')
      return `<div class="${classes}">
        ${day === DAILY_REWARDS.length ? '<span class="streak-star" aria-hidden="true">★</span>' : ''}
        <span class="streak-day-label">Day ${day}</span>
        <strong>${done ? '✓' : fmt(amount)}</strong>
      </div>`
    }).join('')

    const streak = view.streak > 1 ? `${view.streak}-day streak` : 'Day one'
    return `<article class="cage-card">
      <div class="cage-card-head">
        <div>
          <h3>Daily drop</h3>
          <p>One claim a day. Day seven pays the jackpot.</p>
        </div>
        <span class="tag gold">${streak}</span>
      </div>
      <div class="streak-grid">${tiles}</div>
      <button class="btn gold cage-wide" data-claim ${view.canClaim ? '' : 'disabled'}>
        ${view.canClaim ? `Claim ${fmt(view.reward)} chips` : 'Claimed today · back tomorrow'}
      </button>
      <p class="cage-note">${
        view.lapsed
          ? 'Your streak lapsed — this claim starts a fresh week.'
          : 'Miss a day and the streak starts over.'
      }</p>
    </article>`
  }

  function adCard() {
    const view = adsFor(wallet.name)
    return `<article class="cage-card">
      <div class="cage-card-head">
        <div>
          <h3>Watch a short ad</h3>
          <p>${view.left} of ${view.limit} left today. The sponsor pays straight into your stack.</p>
        </div>
        <span class="tag">+${fmt(view.reward)}</span>
      </div>
      <button class="btn cage-wide" data-ad ${view.left > 0 && !busy ? '' : 'disabled'}>
        ${view.left > 0 ? `Watch an ad · +${fmt(view.reward)} chips` : `No ads left today · ${ADS_PER_DAY} max`}
      </button>
      <p class="cage-note">${
        hasNativeAds()
          ? 'Served by AdMob.'
          : 'Preview ad — the mobile build swaps in the AdMob reward video.'
      }</p>
    </article>`
  }

  function render() {
    const house = wallet.balance < 100
      ? `<button class="btn ghost cage-wide" data-house>House tick · +${fmt(TOP_UP)} chips</button>`
      : ''

    host.innerHTML = `
      <div class="cage-backdrop" data-close></div>
      <section class="cage" role="dialog" aria-modal="true" aria-labelledby="cage-title">
        <header class="cage-head">
          <div>
            <p class="kicker">The chip cage</p>
            <h2 id="cage-title">Top up your stack</h2>
          </div>
          <button class="cage-close" data-close aria-label="Close the chip cage">✕</button>
        </header>
        <div class="cage-balance">
          <span class="kicker">${esc(wallet.name)}</span>
          <strong>${fmt(wallet.balance)}<em>chips</em></strong>
        </div>
        ${flash ? `<p class="cage-flash">${esc(flash)}</p>` : ''}
        <div class="cage-body">
          ${streakCard()}
          ${adCard()}
          ${house}
        </div>
        <p class="cage-foot">Play money only · nothing here costs real money</p>
      </section>`

    host.querySelectorAll('[data-close]').forEach((element) => {
      element.addEventListener('click', close)
    })
    host.querySelector('[data-claim]')?.addEventListener('click', claim)
    host.querySelector('[data-ad]')?.addEventListener('click', watchAd)
    host.querySelector('[data-house]')?.addEventListener('click', houseTick)
  }

  function claim() {
    const result = claimDaily(wallet.name)
    if (!result) return
    wallet.add(result.amount)
    flash = `+${fmt(result.amount)} chips · day ${result.day} claimed`
    sound.chip()
    if (result.day === DAILY_REWARDS.length) celebrateWin()
    render()
  }

  async function watchAd() {
    if (busy) return
    const view = adsFor(wallet.name)
    if (view.left <= 0) return
    busy = true
    render()

    const earned = hasNativeAds()
      ? await showRewarded('chips')
      : await showAdBreak({ reward: view.reward })
    busy = false

    if (!earned) {
      flash = 'The ad did not finish, so no chips this time.'
      render()
      return
    }
    const amount = grantAdReward(wallet.name)
    if (!amount) {
      flash = 'That was the last ad for today.'
      render()
      return
    }
    wallet.add(amount)
    flash = `+${fmt(amount)} chips from the sponsor`
    sound.chip()
    render()
  }

  function houseTick() {
    wallet.topUp()
    flash = `The house spotted you ${fmt(TOP_UP)}`
    sound.chip()
    render()
  }

  function open() {
    if (isOpen) return
    isOpen = true
    flash = ''
    render()
    host.hidden = false
    onChange(true)
    host.querySelector('.cage-close')?.focus()
  }

  function close() {
    if (!isOpen) return
    isOpen = false
    host.hidden = true
    flash = ''
    onChange(false)
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) close()
  })

  return {
    open,
    close,
    get isOpen() {
      return isOpen
    },
  }
}
