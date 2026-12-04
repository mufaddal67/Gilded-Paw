import { session } from '../lib/session.js'
import { esc, fmt, typingInside } from './dom.js'

/** Sign in, create an account, or look at the one you already have. */
export function mountAccount(root, ctx) {
  let mode = 'login'
  let error = ''
  let busy = false

  root.innerHTML = '<section class="screen account-screen"><div class="account-wrap"></div></section>'
  const wrap = root.querySelector('.account-wrap')

  function signedIn(user) {
    return `<div class="account-card">
      <p class="kicker">Signed in</p>
      <h1>${esc(user.login)}</h1>
      <p class="account-line">Online chips <strong>${fmt(user.chips)}</strong></p>
      <p class="account-hint">Your online stack lives on the room's server. The bot tables still use the
      stack in this browser; the chip cage tops up the browser one.</p>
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
    return `<div class="account-card">
      <p class="kicker">${creating ? 'New member' : 'Welcome back'}</p>
      <h1>${creating ? 'Join the room' : 'Sign in'}</h1>
      <p class="account-hint">${creating
        ? 'Pick a login your friends can find you by. No email, no purchases, just a seat.'
        : 'Your login and password open your online chips, friends and invites.'}</p>
      <form class="account-form" data-form novalidate>
        <label>Login
          <input name="login" autocomplete="username" maxlength="18"
                 autocapitalize="none" spellcheck="false" required placeholder="e.g. mufaddal">
        </label>
        <label>Password
          <input name="password" type="password" autocomplete="${creating ? 'new-password' : 'current-password'}"
                 minlength="8" required placeholder="at least 8 characters">
        </label>
        ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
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
      busy = true
      error = ''
      render()
      try {
        if (mode === 'signup') await session.signup(login, password)
        else await session.login(login, password)
        busy = false
        render()
        ctx.navigate('friends')
      } catch (err) {
        busy = false
        error = err?.message ?? 'Something went wrong.'
        render()
        wrap.querySelector('input[name="login"]')?.focus()
      }
    })
    wrap.querySelectorAll('[data-mode]').forEach((button) => {
      button.addEventListener('click', () => {
        mode = button.dataset.mode
        error = ''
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
