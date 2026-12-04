// Real chip denominations. Every bet in the room is built from these, so a
// wager can always be paid out of the pile in front of you.
export const CHIP_VALUES = [500, 100, 25, 5]
export const CHIP_STEP = 5

/**
 * Rounds an amount onto the chip grid, keeping it inside [min, max].
 * Short all-ins (where the only legal amount is not a chip multiple) pass
 * straight through, because the felt decides those, not the slider.
 */
export function snapChips(value, { min = 0, max = Infinity } = {}) {
  const raw = Number(value)
  if (!Number.isFinite(raw)) return Math.max(0, min)
  const low = Math.ceil(min / CHIP_STEP) * CHIP_STEP
  const high = Math.floor(max / CHIP_STEP) * CHIP_STEP
  if (high < low) return Math.max(0, Math.min(max, Math.max(min, Math.round(raw))))
  const snapped = Math.round(raw / CHIP_STEP) * CHIP_STEP
  return Math.max(low, Math.min(high, snapped))
}

export function chipCounts(amount) {
  let left = Math.max(0, Math.round((Number(amount) || 0) / CHIP_STEP) * CHIP_STEP)
  const out = []
  for (const denom of CHIP_VALUES) {
    const count = Math.floor(left / denom)
    if (count > 0) {
      out.push({ denom, count })
      left -= count * denom
    }
  }
  return out
}

const fmtAmount = (value) => Math.round(value).toLocaleString('en-US')

/**
 * A little pile of clay chips for an amount. Denominations are shown on the
 * faces so the stack always adds up to the number beside it.
 */
export function chipStackHTML(amount, { size = 'md', label = false, className = '' } = {}) {
  const value = Math.max(0, Math.round((Number(amount) || 0) / CHIP_STEP) * CHIP_STEP)
  if (value <= 0) return ''
  const piles = chipCounts(value).map(({ denom, count }) => {
    const shown = Math.min(count, 6)
    let chips = ''
    for (let i = 0; i < shown; i++) {
      chips += `<i class="pchip v${denom}" style="--i:${i}"><b>${denom}</b></i>`
    }
    const extra = count > shown ? 1 : 0
    if (extra) chips += `<i class="pchip more" style="--i:${shown}"><b>+${count - shown}</b></i>`
    // The column's height is computed from its depth in CSS, so a pile never
    // spills over the number printed beside it.
    return `<span class="chip-col" style="--n:${shown + extra}">${chips}</span>`
  }).join('')
  return `<span class="chip-stack ${size} ${className}" role="img" aria-label="${fmtAmount(value)} in chips">${piles}${
    label ? `<b class="chip-total">${fmtAmount(value)}</b>` : ''
  }</span>`
}
