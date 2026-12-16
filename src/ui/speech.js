import { esc } from './dom.js'

// How long a speech bubble stays up. Matches the `speech-life` animation in
// style.css: a pop in, a hold, then a fade.
export const SPEECH_MS = 6500

/**
 * A comic speech bubble for a bot, placed above its avatar by CSS. `at` is
 * when the line was said: screens re-render on every action, so the bubble is
 * rebuilt with a negative animation delay and carries on fading from where it
 * was instead of popping in again.
 */
export function speechHTML(text, at, now = Date.now()) {
  if (!text) return ''
  const elapsed = Math.max(0, now - (at ?? now))
  if (elapsed >= SPEECH_MS) return ''
  return `<p class="speech" style="animation-delay:-${elapsed}ms">${esc(text)}</p>`
}
