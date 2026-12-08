/**
 * Theatre mode: a full-screen felt for phones and desktop.
 *
 * The screens repaint themselves constantly (the online table every second),
 * so the state cannot live on the screen element — it lives on `<body>` and on
 * this module. The layout is a CSS class so phones without the Fullscreen API
 * (iOS Safari) still get an immersive table; the API is only asked to hide the
 * browser chrome when it is there.
 */

const BODY_CLASS = 'is-theater'

let active = false

function label(on) {
  return on ? 'Exit full screen' : 'Full screen'
}

function sync() {
  document.body.classList.toggle(BODY_CLASS, active)
  document.querySelectorAll('[data-fullscreen]').forEach((button) => {
    button.setAttribute('aria-pressed', String(active))
    button.setAttribute('title', label(active))
    const text = button.querySelector('[data-fs-label]')
    if (text) text.textContent = label(active)
    const icon = button.querySelector('.fs-icon')
    if (icon) icon.textContent = active ? '⤡' : '⤢'
  })
}

/** The button every table puts in its header. Rebuilt per paint, so it reads state. */
export function fullscreenButtonHTML(extraClass = '') {
  const classes = ['btn', 'ghost', 'fs-btn', extraClass].filter(Boolean).join(' ')
  return `<button type="button" class="${classes}" data-fullscreen aria-pressed="${active}" title="${label(active)}">
    <span class="fs-icon" aria-hidden="true">${active ? '⤡' : '⤢'}</span>
    <span data-fs-label>${label(active)}</span>
  </button>`
}

async function toggle() {
  active = !active
  sync()
  try {
    if (active) {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen()
    }
  } catch {
    // The API can refuse (no user gesture, embedded frame); the layout class
    // still gives the immersive table, so nothing else to do here.
  }
}

/** Called when leaving a table, so the shell comes back. */
export function exitFullscreen() {
  if (!active && !document.fullscreenElement) return
  active = false
  sync()
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {})
  }
}

export function installFullscreen() {
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-fullscreen]')
    if (!button) return
    event.preventDefault()
    toggle()
  })

  document.addEventListener('fullscreenchange', () => {
    // Escape or the browser's own control left fullscreen; match the layout.
    if (!document.fullscreenElement && active) {
      active = false
      sync()
    }
  })
}
