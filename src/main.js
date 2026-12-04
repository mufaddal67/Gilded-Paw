import './style.css'
import { wallet } from './lib/wallet.js'
import { sound } from './lib/sound.js'
import { dailyFor } from './lib/economy.js'
import { esc, fmt } from './ui/dom.js'
import { mountLobby } from './ui/lobby.js'
import { createCage } from './ui/cage.js'
import { GAMES } from './games.js'
import { registerServiceWorker } from './pwa.js'

const app = document.querySelector('#app')

app.innerHTML = `
  <div class="ambient" aria-hidden="true"></div>
  <header class="topbar">
    <button class="brand" data-home aria-label="The Gilded Paw, back to the lobby">
      <span class="brand-mark">♠</span>
      <span class="brand-text">
        <strong>The Gilded Paw</strong>
        <em>Card Room · Est. 1926</em>
      </span>
    </button>
    <nav class="nav" aria-label="Tables">
      ${GAMES.map((game) => `<button data-route="${game.id}">${esc(game.nav)}</button>`).join('')}
    </nav>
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

const screens = {
  lobby: mountLobby,
  ...Object.fromEntries(GAMES.map((game) => [game.id, game.mount])),
}

const cage = createCage({
  wallet,
  onChange(open) {
    walletButton.setAttribute('aria-expanded', String(open))
  },
})

const openCage = () => cage.open()

let cleanup = null
let route = 'lobby'

function paintWallet(balance) {
  walletValue.textContent = fmt(balance)
  walletDot.hidden = !dailyFor(wallet.name).canClaim
}

function paintName() {
  whoName.textContent = wallet.name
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
})
paintWallet(wallet.balance)
paintName()
paintSound()

function updateNav() {
  app.querySelectorAll('[data-route]').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.route === route)
  })
}

function navigate(next) {
  if (!screens[next]) next = 'lobby'
  cage.close()
  closeWho()
  if (cleanup) cleanup()
  view.innerHTML = ''
  route = next
  cleanup = screens[next](view, { wallet, navigate, openCage }) ?? null
  updateNav()
  paintWallet(wallet.balance)
  window.scrollTo({ top: 0 })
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

// Browsers only let audio start after a gesture; the first tap unlocks the room.
document.addEventListener('pointerdown', () => sound.unlock(), { once: true })

navigate('lobby')
registerServiceWorker()
