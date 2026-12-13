import { session } from '../lib/session.js'
import { esc } from './dom.js'

/**
 * A one-time pop-up for accounts made before recovery codes existed. The
 * server only hands out this first code while the account has none, so it is
 * shown once; after that a new code needs the password (account screen).
 * There is no close button and the backdrop does not close it: the player
 * leaves by saying they saved it.
 */
export function createRecoveryPopup() {
  let host = null
  let claiming = false

  function show(code) {
    host = document.createElement('div')
    host.className = 'cage-host recovery-popup'
    host.innerHTML = `
      <div class="cage-backdrop"></div>
      <section class="cage" role="alertdialog" aria-modal="true" aria-labelledby="recovery-title" aria-describedby="recovery-copy">
        <p class="kicker">New · for players who joined early</p>
        <h2 id="recovery-title">Your recovery code</h2>
        <p class="account-hint" id="recovery-copy">The room has no email, so this code is how you get back in if
        you ever forget your password: <strong>Forgot your password?</strong> on the sign-in screen asks for it.
        It is shown only this once. Write it down or keep it in a password manager.</p>
        <div class="recovery-code" data-code>${esc(code)}</div>
        <div class="account-actions">
          <button class="btn" type="button" data-copy>Copy code</button>
          <button class="btn gold" type="button" data-done>I have saved it</button>
        </div>
        <p class="fine-print">Lost it later? Make a new one under <em>Security</em> on your account screen.</p>
      </section>`
    document.body.append(host)
    host.querySelector('[data-copy]').addEventListener('click', async (event) => {
      const button = event.currentTarget
      try {
        await navigator.clipboard.writeText(code)
        button.textContent = 'Copied'
      } catch {
        const range = document.createRange()
        range.selectNodeContents(host.querySelector('[data-code]'))
        getSelection().removeAllRanges()
        getSelection().addRange(range)
      }
    })
    host.querySelector('[data-done]').addEventListener('click', () => {
      host.remove()
      host = null
    })
    host.querySelector('[data-done]').focus()
  }

  /** Call on every session change; claims and shows the code once when due. */
  async function check() {
    if (claiming || host || !session.user || !session.needsRecoveryCode) return
    claiming = true
    try {
      const code = await session.claimFirstRecoveryCode()
      if (code && session.user) show(code)
    } catch {
      /* offline: the next refresh tries again */
    } finally {
      claiming = false
    }
  }

  return { check }
}
