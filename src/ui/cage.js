import {
  ADS_PER_DAY, DAILY_REWARDS, adsFor, claimDaily, dailyFor, grantAdReward,
} from '../lib/economy.js'
import { CAGE_SLOT, rewardedAdsAvailable, showRewardedBreak } from '../lib/adsense.js'
import { TOP_UP } from '../lib/wallet.js'
import { session } from '../lib/session.js'
import { api } from '../lib/api.js'
import { sound } from '../lib/sound.js'
import { celebrateWin } from './celebrate.js'
import { esc, fmt } from './dom.js'
import { adSlotHTML, wireAdSlots } from './adslot.js'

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
    // The rewarded card always shows. Only the display unit inside it needs a
    // publisher; the watch-an-ad button is part of the room's economy.
    const slot = adSlotHTML({ slot: CAGE_SLOT, className: 'cage-ad' })
    const rewarded = rewardedAdsAvailable()
    const noAdsLeft = rewarded && view.left <= 0
    const open = rewarded && view.left > 0 && !busy
    return `<article class="cage-card">
      <div class="cage-card-head">
        <div>
          <h3>From the sponsor</h3>
          <p>${rewarded
            ? `${view.left} of ${view.limit} rewarded ads left today. Watching one pays straight into your stack.`
            : `Watch a short ad and ${fmt(view.reward)} chips land in your stack.`}</p>
        </div>
        <span class="tag">+${fmt(view.reward)}</span>
      </div>
      ${slot}
      <button class="btn cage-wide" data-ad ${open ? '' : 'disabled'}>
        ${noAdsLeft ? `No ads left today · ${ADS_PER_DAY} max` : `Watch an ad · +${fmt(view.reward)} chips`}
      </button>
      <p class="cage-note">${
        rewarded
          ? 'Served by Google AdSense. Play money only \u2014 ad revenue keeps the room open.'
          : 'The button lights up once Google turns on ad breaks for this site. Play money only.'
      }</p>
    </article>`
  }

  function adminCard() {
    const presets = [1000, 5000, 25000, 100000]
    return `<article class="cage-card admin-card">
      <div class="admin-head">
        <span class="admin-bubble" aria-hidden="true">♛</span>
        <div class="admin-head-copy">
          <div class="admin-title">
            <h3>House grant</h3>
            <span class="tag gold">keeper</span>
          </div>
          <p>Pay a player straight from the house. Leave the name blank to top up your own stack.</p>
        </div>
      </div>
      <div class="admin-fields">
        <label class="admin-field">
          <span class="admin-field-label">Player</span>
          <span class="admin-input">
            <span class="admin-at" aria-hidden="true">@</span>
            <input type="text" maxlength="18" placeholder="you" data-admin-login autocomplete="off" spellcheck="false" />
          </span>
        </label>
        <label class="admin-field">
          <span class="admin-field-label">Chips</span>
          <span class="admin-input">
            <input type="number" min="1" step="1" inputmode="numeric" placeholder="0" data-admin-amount />
          </span>
        </label>
      </div>
      <div class="admin-presets">
        ${presets.map((amount) => `<button type="button" class="admin-chip" data-grant-preset="${amount}">${fmt(amount)}</button>`).join('')}
      </div>
      <button class="btn gold cage-wide admin-send" data-admin-grant>
        <span data-grant-label>Give chips</span>
      </button>
      <p class="admin-hint" data-admin-hint></p>
    </article>`
  }

  const adminLogin = () => String(host.querySelector('[data-admin-login]')?.value ?? '').trim().replace(/^@+/, '')
  const adminAmount = () => Math.max(0, Math.round(Number(host.querySelector('[data-admin-amount]')?.value) || 0))

  /** Live receipt: who is being paid, how much, and which preset is lit. */
  function updateAdminPreview() {
    const login = adminLogin()
    const amount = adminAmount()
    const label = host.querySelector('[data-grant-label]')
    const hint = host.querySelector('[data-admin-hint]')
    if (label) label.textContent = amount > 0 ? `Give ${fmt(amount)} chips` : 'Give chips'
    if (hint) {
      hint.innerHTML = amount <= 0
        ? 'Enter an amount, or tap a preset.'
        : login
          ? `Paying <strong>${fmt(amount)}</strong> chips to <strong>@${esc(login)}</strong> from the house.`
          : `Paying <strong>${fmt(amount)}</strong> chips into your own stack.`
    }
    host.querySelectorAll('[data-grant-preset]').forEach((button) => {
      button.classList.toggle('is-set', Number(button.dataset.grantPreset) === amount)
    })
  }

  function render() {
    const house = wallet.balance < 100
      ? `<button class="btn ghost cage-wide" data-house>House tick · +${fmt(TOP_UP)} chips</button>`
      : ''

    const admin = session.signedIn && session.user?.login === 'mufaddal' || wallet.name === 'mufaddal'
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
          ${admin ? adminCard() : ''}
        </div>
        <p class="cage-foot">Play money only · nothing here costs real money</p>
      </section>`

    host.querySelectorAll('[data-close]').forEach((element) => {
      element.addEventListener('click', close)
    })
    host.querySelector('[data-claim]')?.addEventListener('click', claim)
    host.querySelector('[data-ad]')?.addEventListener('click', watchAd)
    host.querySelector('[data-house]')?.addEventListener('click', houseTick)
    host.querySelector('[data-admin-grant]')?.addEventListener('click', adminGrant)
    host.querySelector('[data-admin-login]')?.addEventListener('input', updateAdminPreview)
    host.querySelector('[data-admin-amount]')?.addEventListener('input', updateAdminPreview)
    host.querySelectorAll('[data-grant-preset]').forEach((button) => {
      button.addEventListener('click', () => {
        const input = host.querySelector('[data-admin-amount]')
        if (input) input.value = button.dataset.grantPreset
        updateAdminPreview()
      })
    })
    updateAdminPreview()
    wireAdSlots(host)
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

    const result = rewardedAdsAvailable()
      ? await showRewardedBreak('chips')
      : { rewarded: false, status: 'unsupported' }
    busy = false

    if (!result.rewarded) {
      flash = result.status === 'unsupported'
        ? 'Rewarded ads are not switched on for this site yet.'
        : 'The ad did not finish, so no chips this time.'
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

  async function adminGrant() {
    if (busy) return
    const login = adminLogin()
    const amount = adminAmount()
    if (amount <= 0) {
      flash = 'Pick an amount first.'
      render()
      return
    }
    busy = true
    render()
    const signedInAdmin = session.signedIn && session.user?.login === 'mufaddal'
    try {
      if (signedInAdmin) {
        const data = await api('/api/me/grant', { method: 'POST', body: { amount, login } })
        if (data?.self && data.user) {
          wallet.sync(data.user.chips)
          session.user.chips = data.user.chips
          session.emit()
          flash = `+${fmt(amount)} chips granted`
        } else if (data?.user) {
          flash = `+${fmt(amount)} chips to ${data.user.login}`
        }
      } else if (login && login.toLowerCase() !== wallet.name.toLowerCase()) {
        flash = 'Sign in as mufaddal to grant chips to other players.'
        render()
        return
      } else {
        wallet.add(amount)
        flash = `+${fmt(amount)} chips granted`
      }
      sound.chip()
    } catch (err) {
      flash = err?.message ?? 'That did not work.'
    } finally {
      busy = false
      render()
    }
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

  // Keep the open cage's balance in step with the header, e.g. when a table
  // poll or a push lands while the sheet is up.
  wallet.subscribe((balance) => {
    if (!isOpen) return
    const value = host.querySelector('.cage-balance strong')
    if (value) value.innerHTML = `${fmt(balance)}<em>chips</em>`
  })

  return {
    open,
    close,
    get isOpen() {
      return isOpen
    },
  }
}
