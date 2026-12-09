import { SUIT_NAME, SUIT_SYMBOL, rankLabel } from '../lib/cards.js'
import { CHIP_VALUES } from '../lib/chips.js'

// Solid chips beside the raise slider, smallest first: tapping one adds that
// much to the raise target instead of hunting along the slider.
const RAISE_CHIPS = [...CHIP_VALUES].reverse()

export const fmt = (value) => Math.round(Number(value) || 0).toLocaleString('en-US')

/** True while the player is typing in this screen, so polls must not repaint it. */
export function typingInside(root) {
  const el = document.activeElement
  if (!el || !root.contains(el)) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
}

/** A table is known by its host: "mufaddal's table", not the code. */
export function tableName(login) {
  const name = String(login ?? '').trim()
  if (!name) return ''
  return `${name}${name.endsWith('s') ? "'" : "'s"} table`
}

export function esc(text) {
  return String(text).replace(/[&<>"']/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
  ))
}

export function cardHTML(card, options = {}) {
  const { back = false, size = 'md', enter = false, dim = false, win = false, marked = false, delay = 0, flip = false } = options
  const classes = ['card']
  if (size === 'sm') classes.push('sm')
  if (enter) classes.push('enter')
  if (enter && flip) classes.push('flip')
  if (dim) classes.push('dim')
  if (win) classes.push('win')
  if (marked) classes.push('marked')
  const style = enter && delay > 0 ? ` style="animation-delay:${Math.round(delay)}ms"` : ''

  if (!card || back) {
    classes.push('back')
    return `<div class="${classes.join(' ')}"${style} aria-hidden="true"><span class="back-mark">✦</span></div>`
  }

  const red = card.suit === 'h' || card.suit === 'd'
  if (red) classes.push('red')
  const label = rankLabel(card.rank)
  const symbol = SUIT_SYMBOL[card.suit]
  const court = card.rank >= 11
  const pip = court
    ? `<span class="court"><b>${label}</b><i>${symbol}</i></span>`
    : `<span class="pip">${symbol}</span>`

  return `<div class="${classes.join(' ')}"${style} role="img" aria-label="${label} of ${SUIT_NAME[card.suit]}">
    <span class="corner tl"><b>${label}</b><i>${symbol}</i></span>
    ${pip}
    <span class="corner br"><b>${label}</b><i>${symbol}</i></span>
  </div>`
}

export function chipsHTML(amount, extra = '') {
  return `<span class="chips ${extra}"><i class="chip"></i><i class="chip"></i><i class="chip"></i><b>${fmt(amount)}</b></span>`
}

export function betControlsHTML({
  callAmount, canCheck, canRaise, minRaiseTo, maxRaiseTo, raiseTo, verb = 'Raise to',
}) {
  const callLabel = callAmount > 0 ? `Call ${fmt(callAmount)}` : 'Check'
  const raiseHTML = canRaise
    ? `<button class="btn gold raise-btn" data-act="raise" data-raise-btn>${verb} ${fmt(raiseTo)}</button>
      <div class="raise-slider">
        <input type="range" min="${minRaiseTo}" max="${maxRaiseTo}" step="5" value="${raiseTo}"
               data-raise-range aria-label="${verb} amount"
               ${maxRaiseTo <= minRaiseTo ? 'disabled' : ''}>
        <div class="raise-chips">
          ${RAISE_CHIPS.map((amount) => `<button type="button" class="raise-chip" data-raise-add="${amount}"
                 aria-label="Add ${fmt(amount)} to the raise">+${fmt(amount)}</button>`).join('')}
        </div>
        <div class="presets">
          <button type="button" data-preset="0.5">½ pot</button>
          <button type="button" data-preset="1">Pot</button>
          <button type="button" data-preset="max">All in</button>
        </div>
      </div>`
    : ''

  return `<div class="bet-controls">
    <button class="btn ghost" data-act="fold">Fold</button>
    <button class="btn" data-act="call" ${canCheck ? 'data-check="1"' : ''}>${callLabel}</button>
    ${raiseHTML}
  </div>`
}

export function wireBetControls(root, onAction, getRaise, setRaise, verb) {
  root.querySelectorAll('[data-act]').forEach((button) => {
    button.addEventListener('click', () => onAction(button.dataset.act))
  })

  const range = root.querySelector('[data-raise-range]')
  if (range) {
    range.addEventListener('input', () => {
      setRaise(Number(range.value))
      const button = root.querySelector('[data-raise-btn]')
      if (button) button.textContent = `${verb} ${fmt(getRaise())}`
    })
  }

  function showRaise(value) {
    setRaise(value)
    if (range) range.value = String(getRaise())
    const button = root.querySelector('[data-raise-btn]')
    if (button) button.textContent = `${verb} ${fmt(getRaise())}`
  }

  root.querySelectorAll('[data-raise-add]').forEach((button) => {
    button.addEventListener('click', () => {
      const low = Number(range?.min ?? 0)
      const high = Number(range?.max ?? Number.MAX_SAFE_INTEGER)
      const next = Math.min(high, Math.max(low, getRaise() + Number(button.dataset.raiseAdd)))
      showRaise(next)
    })
  })

  root.querySelectorAll('[data-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      onAction('preset', button.dataset.preset)
    })
  })
}
