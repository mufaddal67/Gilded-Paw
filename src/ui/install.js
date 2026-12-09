// Installing the room: Chrome fires a real install prompt; Safari has no such
// event, so the same card shows the Share → Add to Home Screen steps instead.
// One shared sheet serves the lobby card and the footer link.

const STORE = 'gilded-paw.install.v1'
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000

const listeners = new Set()
let deferred = null
let installed = matchInstalled()

function matchInstalled() {
  if (typeof window === 'undefined') return true
  return window.matchMedia?.('(display-mode: standalone)').matches === true || window.navigator.standalone === true
}

function isIos() {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function read() {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || {}
  } catch {
    return {}
  }
}

function write(patch) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...read(), ...patch }))
  } catch {
    /* private mode: the choice just does not outlive the visit */
  }
}

function snoozed() {
  const at = read().snoozedAt
  return typeof at === 'number' && Date.now() - at < SNOOZE_MS
}

export function canInstall() {
  return !installed && Boolean(deferred || isIos())
}

function notify() {
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    write({ installedAt: Date.now() })
    closeSheet()
    notify()
  })
  try {
    window.matchMedia('(display-mode: standalone)').addEventListener('change', () => {
      installed = matchInstalled()
      notify()
    })
  } catch {
    /* older browsers have no listener on the media query */
  }
}

/** Ask the browser to install. Falls back to the written steps. */
export async function installApp() {
  if (installed) return
  if (deferred) {
    const prompt = deferred
    deferred = null
    prompt.prompt()
    const choice = await prompt.userChoice.catch(() => null)
    if (choice?.outcome === 'accepted') installed = true
    else write({ snoozedAt: Date.now() })
    notify()
    return
  }
  openSheet()
}

function steps() {
  if (isIos()) {
    return [
      'Tap the <strong>Share</strong> button in Safari (the square with the arrow).',
      'Scroll down and tap <strong>Add to Home Screen</strong>.',
      'Tap <strong>Add</strong>. The room opens next time like an app.',
    ]
  }
  return [
    'Open the browser menu (the three dots).',
    'Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.',
    'Tap <strong>Install</strong>. The room opens next time like an app.',
  ]
}

function ensureSheet() {
  let sheet = document.getElementById('install-sheet')
  if (sheet) return sheet

  sheet = document.createElement('div')
  sheet.id = 'install-sheet'
  sheet.className = 'install-sheet'
  sheet.hidden = true
  sheet.innerHTML = `
    <div class="install-scrim" data-install-close></div>
    <div class="install-help" role="dialog" aria-modal="true" aria-labelledby="install-help-title">
      <img class="install-icon" src="/icons/icon-192.png" width="64" height="64" alt="" />
      <h2 id="install-help-title">Add The Gilded Paw to your home screen</h2>
      <ol class="install-steps">${steps().map((step) => `<li>${step}</li>`).join('')}</ol>
      <p class="install-note">It opens full screen, and the cards deal with no connection.</p>
      <button class="btn gold" type="button" data-install-close>Got it</button>
    </div>`
  document.body.append(sheet)

  sheet.addEventListener('click', (event) => {
    if (event.target.closest('[data-install-close]')) closeSheet()
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !sheet.hidden) closeSheet()
  })
  return sheet
}

function openSheet() {
  const sheet = ensureSheet()
  sheet.hidden = false
  sheet.querySelector('[data-install-close].btn')?.focus()
}

function closeSheet() {
  const sheet = document.getElementById('install-sheet')
  if (sheet) sheet.hidden = true
}

/** The lobby card. Returns a cleanup for the screen change. */
export function mountInstallCard(slot) {
  if (!slot) return () => {}
  let card = null

  const render = () => {
    const show = !installed && !snoozed() && Boolean(deferred || isIos())
    if (!show) {
      card?.remove()
      card = null
      return
    }
    if (card) {
      // The prompt can arrive after the card: relabel rather than rebuild.
      const go = card.querySelector('[data-install-go]')
      if (go) go.textContent = deferred ? 'Add to Home Screen' : 'How to add'
      return
    }
    card = document.createElement('aside')
    card.className = 'install-card'
    card.innerHTML = `
      <img class="install-icon" src="/icons/icon-192.png" width="52" height="52" alt="" />
      <div class="install-copy">
        <strong>Keep the room in your pocket</strong>
        <p>Add The Gilded Paw to your home screen. It opens full screen, and the cards deal with no connection.</p>
      </div>
      <div class="install-actions">
        <button class="btn gold" type="button" data-install-go>${deferred ? 'Add to Home Screen' : 'How to add'}</button>
        <button class="btn ghost" type="button" data-install-later>Not now</button>
      </div>`
    card.querySelector('[data-install-go]').addEventListener('click', () => installApp())
    card.querySelector('[data-install-later]').addEventListener('click', () => {
      write({ snoozedAt: Date.now() })
      notify()
    })
    slot.append(card)
  }

  listeners.add(render)
  render()

  return () => {
    listeners.delete(render)
    card?.remove()
    card = null
  }
}

/** The small footer link, so there is always a way in after "Not now". */
export function attachInstallLink(button) {
  if (!button) return
  const render = () => {
    button.hidden = !canInstall()
  }
  listeners.add(render)
  render()
  button.addEventListener('click', () => installApp())
}
