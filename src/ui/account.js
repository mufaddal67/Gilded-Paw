import { session } from '../lib/session.js'
import { wallet } from '../lib/wallet.js'
import { api } from '../lib/api.js'
import { esc, fmt, typingInside } from './dom.js'

/** Sign in, create an account, or look at the one you already have. */
export function mountAccount(root, ctx) {
  let mode = 'login'
  // `error` is what came back from the room: { message, field } where field is
  // 'login' or 'password' when the server could tell which input was wrong.
  let error = null
  let busy = false
  const draft = { login: '', password: '' }

  root.innerHTML = '<section class="screen account-screen"><div class="account-wrap"></div></section>'
  const wrap = root.querySelector('.account-wrap')

  function signedIn(user) {
    return `<div class="account-card">
      <p class="kicker">Signed in</p>
      <h1>${esc(user.login)}</h1>
      <p class="account-line">Your stack <strong>${fmt(user.chips)}</strong> chips</p>
      <p class="account-hint">This stack is shared between the bot tables and the online room —
      wins, losses and cage top-ups follow you either way.</p>
      <div class="account-actions">
        <button class="btn gold" data-goto="friends">Friends · ${session.friends.length}</button>
        <button class="btn" data-goto="online">Online tables</button>
        <button class="btn ghost" data-logout>Sign out</button>
      </div>
      <p class="fine-print">Passwords are stored as PBKDF2-SHA-256 hashes. Sessions are HttpOnly cookies.</p>
    </div>`
  }

  function form() {
    const creating = mode === 'signup'
    const blamed = (field) => (error?.field === field ? ' has-error' : '')
    const fieldError = (field) =>
      error?.field === field ? `<p class="field-error" role="alert">${esc(error.message)}</p>` : ''
    return `<div class="account-card">
      <p class="kicker">${creating ? 'Sign up with a username' : 'Welcome back'}</p>
      <h1>${creating ? 'Join the room' : 'Sign in'}</h1>
      <p class="account-hint">${creating
        ? 'Pick a username your friends can find you by: 3 to 18 letters, numbers, dots, dashes or underscores. No email, no purchases, just a seat.'
        : 'Your username and password open your online chips, friends and invites.'}</p>
      <form class="account-form" data-form novalidate>
        <label>${creating ? 'Username' : 'Login'}
          <input name="login" autocomplete="username" maxlength="18"
                 autocapitalize="none" spellcheck="false" required placeholder="e.g. michael"
                 class="${blamed('login').trim()}" value="${esc(draft.login)}"${blamed('login') ? ' aria-invalid="true"' : ''}>
          ${fieldError('login')}
        </label>
        <label>Password
          <input name="password" type="password" autocomplete="${creating ? 'new-password' : 'current-password'}"
                 minlength="8" required placeholder="at least 8 characters"
                 class="${blamed('password').trim()}" value="${esc(draft.password)}"${blamed('password') ? ' aria-invalid="true"' : ''}>
          ${fieldError('password')}
        </label>
        ${error && !error.field ? `<p class="form-error" role="alert">${esc(error.message)}</p>` : ''}
        <button class="btn gold big" type="submit" ${busy ? 'disabled' : ''}>
          ${busy ? 'One moment…' : creating ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p class="account-switch">
        ${creating ? 'Already have a seat?' : 'First time here?'}
        <button type="button" data-mode="${creating ? 'login' : 'signup'}">
          ${creating ? 'Sign in instead' : 'Create an account'}
        </button>
      </p>
      ${session.offline ? '<p class="form-error" role="status">The online room is offline right now. Everything against the computer still works.</p>' : ''}
    </div>`
  }

  function render() {
    if (session.user) {
      wrap.innerHTML = signedIn(session.user)
      wrap.querySelectorAll('[data-goto]').forEach((button) => {
        button.addEventListener('click', () => ctx.navigate(button.dataset.goto))
      })
      wrap.querySelector('[data-logout]').addEventListener('click', async () => {
        // Push any offline gains before dropping the session.
        try { await fetch('/api/me/chips', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chips: wallet.balance }) }) } catch { /* ignore */ }
        await session.logout()
        render()
        ctx.navigate('lobby')
      })
      return
    }

    wrap.innerHTML = form()
    const formEl = wrap.querySelector('[data-form]')
    formEl.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (busy) return
      const data = new FormData(formEl)
      const login = String(data.get('login') ?? '').trim()
      const password = String(data.get('password') ?? '')
      draft.login = login
      draft.password = password
      busy = true
      error = null
      render()
      try {
        const offlineBalance = wallet.balance
        if (mode === 'signup') await session.signup(login, password)
        else await session.login(login, password)
        // Carry the browser stack into the account: if the player earned or
        // lost chips offline, the signed-in pool starts from that number
        // instead of the server's, so nothing is lost crossing over.
        const carry = offlineBalance !== 1000 || offlineBalance > (session.user?.chips ?? 0)
        if (carry) {
          wallet.signIn(session.user.login, offlineBalance)
          try {
            const data = await api('/api/me/chips', { method: 'POST', body: { chips: offlineBalance } })
            if (data?.user) session.user.chips = data.user.chips
          } catch {
            /* the next sync will retry */
          }
        } else {
          wallet.signIn(session.user.login, session.user?.chips ?? wallet.balance)
        }
        draft.login = ''
        draft.password = ''
        busy = false
        render()
        ctx.navigate('friends')
      } catch (err) {
        busy = false
        error = { message: err?.message ?? 'Something went wrong.', field: err?.field ?? null }
        render()
        const target = error.field === 'password' ? 'password' : 'login'
        const input = wrap.querySelector(`input[name="${target}"]`)
        input?.focus()
        input?.select()
      }
    })
    wrap.querySelectorAll('[data-mode]').forEach((button) => {
      button.addEventListener('click', () => {
        mode = button.dataset.mode
        error = null
        render()
        wrap.querySelector('input[name="login"]')?.focus()
      })
    })
  }

  render()
  const off = session.subscribe(() => {
    if (!root.isConnected || typingInside(root)) return
    render()
  })
  return () => off()
}
