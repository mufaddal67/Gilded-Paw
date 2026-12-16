import './style.css'
import { wallet } from './lib/wallet.js'
import { sound } from './lib/sound.js'
import { dailyFor } from './lib/economy.js'
import { esc, fmt } from './ui/dom.js'
import { mountLobby } from './ui/lobby.js'
import { createCage } from './ui/cage.js'
import { GAMES } from './games.js'
import { registerServiceWorker } from './pwa.js'
import { session } from './lib/session.js'
import { api } from './lib/api.js'
import { mountAccount } from './ui/account.js'
import { createRecoveryPopup } from './ui/recovery-popup.js'
import { mountFriends } from './ui/friends.js'
import { mountOnline } from './ui/online.js'
import { mountTable } from './ui/table.js'
import { exitFullscreen, installFullscreen, restoreFullscreen } from './ui/fullscreen.js'
import { loadAdsense } from './lib/adsense.js'
import { attachInstallLink } from './ui/install.js'
import { createPurse } from './ui/purse.js'

const app = document.querySelector('#app')

app.innerHTML = `
  <div class="ambient" aria-hidden="true"></div>
  <header class="topbar">
    <button class="brand" data-home aria-label="The Gilded Paw, back to the lobby">
      <span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="12" cy="16.2" rx="5.2" ry="4.4"/><ellipse cx="5.4" cy="10.4" rx="2.1" ry="2.7" transform="rotate(-18 5.4 10.4)"/><ellipse cx="9.4" cy="6.4" rx="2.1" ry="2.8" transform="rotate(-6 9.4 6.4)"/><ellipse cx="14.6" cy="6.4" rx="2.1" ry="2.8" transform="rotate(6 14.6 6.4)"/><ellipse cx="18.6" cy="10.4" rx="2.1" ry="2.7" transform="rotate(18 18.6 10.4)"/></svg></span>
      <span class="brand-text">
        <strong>The Gilded Paw</strong>
        <em>Card room, est. 1926</em>
      </span>
    </button>
    <nav class="nav" aria-label="Tables">
      ${GAMES.map((game) => `<button data-route="${game.id}">${esc(game.nav)}</button>`).join('')}
      <button data-route="online">Online</button>
      <button data-route="friends">Friends</button>
    </nav>
    <button class="account-btn" id="account-btn" title="Online account">
      <span class="account-face" id="account-face" aria-hidden="true">◇</span>
      <span class="account-meta"><em>Online</em><strong id="account-name">Sign in</strong></span>
      <span class="account-badge" id="account-badge" hidden>0</span>
    </button>
    <button class="who" id="who" aria-haspopup="true" aria-expanded="false" title="Change player">
      <span class="who-face" aria-hidden="true">♠</span>
      <span class="who-meta"><em>Playing as</em><strong id="who-name">Guest</strong></span>
    </button>
    <button class="wallet" id="wallet-open" aria-haspopup="dialog" aria-expanded="false" title="Open the chip cage">
      <span class="wallet-label">Chips</span>
      <strong id="wallet-value">${fmt(wallet.balance)}</strong>
      <span class="wallet-plus" aria-hidden="true">+</span>
      <span class="wallet-dot" id="wallet-dot" hidden aria-hidden="true"></span>
    </button>
    <button class="sound-toggle" id="sound-toggle" aria-label="Mute sound" title="Sound on">♪</button>
  </header>

  <div class="who-pop" id="who-pop" hidden>
    <p class="who-pop-title">Who's playing?</p>
    <p class="who-pop-hint">Every name keeps its own stack in this browser. No password, no email, no fuss.</p>
    <form class="who-form" id="who-form">
      <input id="who-input" maxlength="18" placeholder="Name at the table" autocomplete="off" aria-label="Player name" />
      <button class="btn gold" type="submit">Sit down</button>
    </form>
    <div class="who-list" id="who-list"></div>
  </div>

  <main id="view"></main>
  <footer class="footer">
    <span>Play-money chips only</span>
    <span>No purchases · no cash prizes</span>
    <span>Shuffles by cryptographic random</span>
    <button class="footer-link install-link" id="install-app" type="button" hidden>Add to Home Screen</button>
    <nav class="footer-nav" aria-label="Site">
      <a class="footer-link" href="/guides/">How to play</a>
      <a class="footer-link" href="/about.html">About</a>
      <a class="footer-link" href="/contact.html">Contact</a>
      <a class="footer-link" href="/terms.html">Terms</a>
      <a class="footer-link" href="/privacy.html">Privacy &amp; ads</a>
    </nav>
  </footer>
`

const view = app.querySelector('#view')
const walletValue = app.querySelector('#wallet-value')
const walletButton = app.querySelector('#wallet-open')
const walletDot = app.querySelector('#wallet-dot')
const whoButton = app.querySelector('#who')
const whoName = app.querySelector('#who-name')
const whoPop = app.querySelector('#who-pop')
const whoInput = app.querySelector('#who-input')
const whoList = app.querySelector('#who-list')
const whoForm = app.querySelector('#who-form')
const soundButton = app.querySelector('#sound-toggle')
const accountButton = app.querySelector('#account-btn')
const accountName = app.querySelector('#account-name')
const accountFace = app.querySelector('#account-face')
const accountBadge = app.querySelector('#account-badge')

const screens = {
  lobby: mountLobby,
  ...Object.fromEntries(GAMES.map((game) => [game.id, game.mount])),
  account: mountAccount,
  friends: mountFriends,
  online: mountOnline,
  table: mountTable,
}

const cage = createCage({
  wallet,
  onChange(open) {
    walletButton.setAttribute('aria-expanded', String(open))
  },
})

const openCage = () => cage.open()
const recoveryPopup = createRecoveryPopup()

let cleanup = null
let route = 'lobby'
let currentTable = null

let pushTimer = 0
let pushingChips = false
let pendingPush = false

// Chips the player won or lost here that the server has not confirmed yet.
// While this is set, a session refresh must not paint the server's (older)
// count over the header: that used to drop the number back to the stale value
// until the next push landed, and could even push the stale value back up.
const localChipsAhead = () => pendingPush || pushingChips

async function pushChipsNow() {
  if (!session.signedIn || !session.user) return
  if (pushingChips) {
    // A push is already out; send the newer balance as soon as it answers.
    pendingPush = true
    return
  }
  pushingChips = true
  pendingPush = false
  let failed = false
  const sent = wallet.balance
  try {
    const data = await api('/api/me/chips', { method: 'POST', body: { chips: sent } })
    if (data?.user) {
      if (data.capped) {
        // The server refused part of an offline rise (the hourly allowance in
        // server/app.js). Its count is the truth: adopt it, keep any chips
        // that moved while this request was out, and say why the number fell.
        const since = wallet.balance - sent
        session.user.chips = data.user.chips
        wallet.sync(data.user.chips)
        if (since) wallet.set(data.user.chips + since)
        showChipCapNotice(data)
      } else {
        // Keep the session in step with the stack the player can see right now,
        // even if more chips moved while this request was out.
        session.user.chips = wallet.balance === sent ? data.user.chips : wallet.balance
      }
    }
  } catch {
    failed = true // offline or rejected; the next change, route or unload retries
  } finally {
    pushingChips = false
  }
  if (failed) {
    pendingPush = true
  } else if (pendingPush && wallet.balance !== sent) {
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => { pushChipsNow() }, 150)
  } else {
    pendingPush = false
  }
  session.emit()
}

let noticeTimer = 0
/** One quiet line at the bottom of the screen; no dialog to dismiss. */
function showNotice(text, ms = 7000) {
  let note = document.getElementById('room-notice')
  if (!note) {
    note = document.createElement('div')
    note.id = 'room-notice'
    note.className = 'room-notice'
    note.setAttribute('role', 'status')
    note.addEventListener('click', () => { note.hidden = true })
    document.body.append(note)
  }
  note.textContent = text
  note.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { note.hidden = true }, ms)
}

function showChipCapNotice({ limit, resetsAt }) {
  const minutes = Math.max(1, Math.ceil(((resetsAt ?? Date.now()) - Date.now()) / 60000))
  showNotice(`Offline tables can add up to ${fmt(limit ?? 10000)} chips an hour to an account. More in ${minutes} min; online tables have no limit.`)
}

// A gentle reality check, which players of social casino apps ask for and
// app stores increasingly expect: every hour of play in this tab, say how
// long it has been and how the stack has moved. Kept in sessionStorage so a
// reload does not restart the clock; a new tab does.
const PLAY_CHECK_MS = 60 * 60 * 1000
const PLAY_KEY = 'gilded-paw.playtime.v1'
function readPlaySession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PLAY_KEY) ?? 'null')
    if (saved && Number.isFinite(saved.start) && Number.isFinite(saved.chips) && saved.name === wallet.name) return saved
  } catch { /* start fresh */ }
  const fresh = { start: Date.now(), chips: wallet.balance, name: wallet.name, told: 0 }
  try { sessionStorage.setItem(PLAY_KEY, JSON.stringify(fresh)) } catch { /* ignore */ }
  return fresh
}
readPlaySession()
setInterval(() => {
  if (document.hidden) return
  const play = readPlaySession()
  const hours = Math.floor((Date.now() - play.start) / PLAY_CHECK_MS)
  if (hours < 1 || hours <= (play.told ?? 0)) return
  play.told = hours
  try { sessionStorage.setItem(PLAY_KEY, JSON.stringify(play)) } catch { /* ignore */ }
  const moved = wallet.balance - play.chips
  const swing = moved === 0 ? 'your stack is where it started'
    : moved > 0 ? `you are up ${fmt(moved)} chips` : `you are down ${fmt(-moved)} chips`
  showNotice(`You've been at the tables for ${hours === 1 ? 'an hour' : `${hours} hours`} and ${swing}. Fancy a break?`, 15000)
}, 60_000)

function schedulePushChips() {
  pendingPush = true
  clearTimeout(pushTimer)
  pushTimer = setTimeout(() => { pushChipsNow() }, 400)
}

async function flushPendingPush() {
  if (!pendingPush) return
  clearTimeout(pushTimer)
  await pushChipsNow()
}

let shownBalance = null
let tallyFrame = 0
const quietMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

const purse = createPurse(app, view)

function settleWallet(value) {
  shownBalance = value
  walletValue.textContent = fmt(value)
  purse.show(value)
}

// Walk the header counter from the old balance to the new one, so a win piles
// chips on and a bet drains them instead of the number snapping.
function tallyWallet(to) {
  cancelAnimationFrame(tallyFrame)
  const from = shownBalance
  const delta = to - from
  walletValue.classList.remove('is-gaining', 'is-losing')
  void walletValue.offsetWidth // restart the tint if a tally interrupts another
  walletValue.classList.add(delta > 0 ? 'is-gaining' : 'is-losing')

  const started = performance.now()
  // Short and front-loaded: the count should read as the new balance almost
  // at once. The old 400–1,100 ms walk left the header visibly behind the
  // table after every win or bet.
  const span = Math.min(320, Math.max(160, Math.abs(delta) * 0.4))

  const step = (now) => {
    const t = Math.min(1, (now - started) / span)
    const eased = 1 - (1 - t) ** 3
    if (t < 1) {
      shownBalance = Math.round(from + delta * eased)
      walletValue.textContent = fmt(shownBalance)
      purse.show(shownBalance, false)
      tallyFrame = requestAnimationFrame(step)
      return
    }
    settleWallet(to)
    walletValue.classList.remove('is-gaining', 'is-losing')
  }
  tallyFrame = requestAnimationFrame(step)
}

function paintWallet(balance) {
  walletDot.hidden = !dailyFor(wallet.name).canClaim
  if (balance === shownBalance) return
  if (shownBalance === null || quietMotion.matches) settleWallet(balance)
  else tallyWallet(balance)
}

function paintName() {
  whoName.textContent = wallet.name
}

function paintAccount() {
  const user = session.user
  accountName.textContent = user ? user.login : session.offline ? 'Offline' : 'Sign in'
  accountFace.textContent = user ? user.login.slice(0, 1).toUpperCase() : '◇'
  accountButton.classList.toggle('is-signed-in', Boolean(user))
  const waiting = session.incoming.length + session.invites.length
  accountBadge.textContent = String(waiting)
  accountBadge.hidden = waiting === 0
}

function paintSound() {
  soundButton.classList.toggle('is-off', sound.muted)
  soundButton.setAttribute('aria-label', sound.muted ? 'Unmute sound' : 'Mute sound')
  soundButton.title = sound.muted ? 'Sound off' : 'Sound on'
}

function paintWhoList() {
  whoList.innerHTML = wallet.names().map((name) => `
    <button type="button" class="who-option ${name === wallet.name ? 'is-active' : ''}" data-name="${esc(name)}">
      <span>${esc(name)}</span>
      <em>${fmt(wallet.chipsFor(name) ?? 0)} chips</em>
    </button>`).join('')
}

wallet.subscribe((balance) => {
  paintWallet(balance)
  if (!whoPop.hidden) paintWhoList()
  if (wallet.syncing) return
  if (session.signedIn) schedulePushChips()
})
paintWallet(wallet.balance)
paintName()
paintSound()

function updateNav() {
  app.querySelectorAll('.nav [data-route]').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.route === route)
  })
}

async function navigate(next) {
  if (!screens[next]) next = 'lobby'
  if (session.signedIn) {
    await flushPendingPush()
  }
  cage.close()
  closeWho()
  // A table's theatre mode belongs to that table, not to the next screen,
  // but the chosen preference follows the player into the next table.
  exitFullscreen()
  if (next === 'table') restoreFullscreen()
  else if (location.hash.startsWith('#table/')) {
    history.replaceState(null, '', `${location.pathname}${location.search}`)
  }
  if (cleanup) cleanup()
  view.innerHTML = ''
  route = next
  cleanup = screens[next](view, {
    wallet, navigate, openCage, openTable, session, tableId: currentTable,
  }) ?? null
  // The fade belongs to arriving at a screen, not to painting inside one.
  const arriving = view.firstElementChild
  if (arriving?.classList.contains('screen')) arriving.classList.add('is-arriving')
  updateNav()
  paintWallet(wallet.balance)
  window.scrollTo({ top: 0 })
}

function openTable(tableId) {
  currentTable = tableId
  // The table lives in the address, so a reload (or a shared link) reopens it.
  history.replaceState(null, '', `#table/${encodeURIComponent(tableId)}`)
  navigate('table')
}

function closeWho() {
  whoPop.hidden = true
  whoButton.setAttribute('aria-expanded', 'false')
}

function openWho() {
  whoInput.value = wallet.name
  paintWhoList()
  whoPop.hidden = false
  whoButton.setAttribute('aria-expanded', 'true')
  whoInput.focus()
  whoInput.select()
}

function chooseName(raw) {
  const clean = String(raw ?? '').trim()
  if (!clean) {
    whoInput.focus()
    return
  }
  wallet.switchTo(clean)
  paintName()
  navigate('lobby')
}

whoButton.addEventListener('click', () => {
  if (whoPop.hidden) openWho()
  else closeWho()
})

whoForm.addEventListener('submit', (event) => {
  event.preventDefault()
  chooseName(whoInput.value)
})

whoList.addEventListener('click', (event) => {
  const option = event.target.closest('[data-name]')
  if (option) chooseName(option.dataset.name)
})

document.addEventListener('pointerdown', (event) => {
  if (whoPop.hidden) return
  if (whoPop.contains(event.target) || whoButton.contains(event.target)) return
  closeWho()
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !whoPop.hidden) closeWho()
})

app.querySelectorAll('[data-route]').forEach((button) => {
  button.addEventListener('click', () => navigate(button.dataset.route))
})
app.querySelector('[data-home]').addEventListener('click', () => navigate('lobby'))
walletButton.addEventListener('click', openCage)

soundButton.addEventListener('click', () => {
  sound.toggle()
  paintSound()
})

accountButton.addEventListener('click', () => navigate(session.user ? 'account' : 'account'))
function onSessionChange() {
  paintAccount()
  recoveryPopup.check()
  if (session.signedIn && session.user) {
    // Same player with unsent local chips: the header already shows the truth,
    // so leave it alone and let the push catch the server up.
    if (wallet.name === session.user.login && localChipsAhead()) return
    wallet.signIn(session.user.login, session.user.chips)
  }
}
session.subscribe(onSessionChange)
paintAccount()
session.refresh()
session.startPolling()

// Browsers only let audio start after a gesture; the first tap unlocks the room.
document.addEventListener('pointerdown', () => sound.unlock(), { once: true })

// A reload on a table comes back to that table; anything else starts in the lobby.
const deepTable = /^#table\/([^/]+)$/.exec(location.hash)?.[1]
if (deepTable) {
  currentTable = decodeURIComponent(deepTable)
  navigate('table')
} else {
  navigate('lobby')
}
window.addEventListener('beforeunload', () => {
  if (session.signedIn && pendingPush) {
    // Best-effort: push the latest balance so offline gains survive a tab close.
    const body = JSON.stringify({ chips: wallet.balance })
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/me/chips', new Blob([body], { type: 'application/json' }))
      }
    } catch {
      /* ignore */
    }
  }
})
installFullscreen()
registerServiceWorker()
attachInstallLink(app.querySelector('#install-app'))

// The game screens carry no ads by default (see appAdsEnabled in
// src/lib/adsense.js); this is a no-op unless VITE_ADSENSE_APP_ADS=on.
loadAdsense()
