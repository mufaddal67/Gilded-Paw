import { session } from '../lib/session.js'
import { wallet } from '../lib/wallet.js'
import { api } from '../lib/api.js'
import { esc, fmt, typingInside } from './dom.js'

const ADMIN_LOGIN = 'mufaddal'

/** Sign in, create an account, reset a password, or look after the one you have. */
export function mountAccount(root, ctx) {
  // 'login' | 'signup' | 'reset'
  let mode = 'login'
  // `error` is what came back from the room: { message, field } where field
  // names the input the server blamed ('login', 'password', 'current', 'code').
  let error = null
  let busy = false
  const draft = { login: '', password: '', code: '' }
  // A recovery code waiting to be shown once, and where "Done" goes next.
  let reveal = null
  // Signed-in panels: null | 'password' | 'recovery' | 'admin'
  let panel = null
  let notice = null
  let adminResult = null

  root.innerHTML = '<section class="screen account-screen"><div class="account-wrap"></div></section>'
  const wrap = root.querySelector('.account-wrap')

  const blamed = (field) => (error?.field === field ? ' has-error' : '')
  const invalid = (field) => (error?.field === field ? ' aria-invalid="true"' : '')
  const fieldError = (field) =>
    error?.field === field ? `<p class="field-error" role="alert">${esc(error.message)}</p>` : ''
  const looseError = (fields) =>
    error && !fields.includes(error.field) ? `<p class="form-error" role="alert">${esc(error.message)}</p>` : ''

  function recoveryCard() {
    return `<div class="account-card">
      <p class="kicker">Keep this somewhere safe</p>
      <h1>Your recovery code</h1>
      <p class="account-hint">The room has no email, so this code is how you get back in if you
      forget your password. It is shown once. Write it down or keep it in a password manager.</p>
      <div class="recovery-code" data-code>${esc(reveal.code)}</div>
      <div class="account-actions">
        <button class="btn" type="button" data-copy>Copy code</button>
        <button class="btn gold" type="button" data-done>I have saved it</button>
      </div>
      <p class="fine-print">Using the code replaces it with a new one. Making a new code from your account
      cancels the old one.</p>
    </div>`
  }

  function passwordPanel() {
    return `<form class="account-form account-panel" data-change novalidate>
      <label>Current password
        <input name="current" type="password" autocomplete="current-password" required
               class="${blamed('current').trim()}"${invalid('current')}>
        ${fieldError('current')}
      </label>
      <label>New password
        <input name="password" type="password" autocomplete="new-password" minlength="8" required
               placeholder="at least 8 characters" class="${blamed('password').trim()}"${invalid('password')}>
        ${fieldError('password')}
      </label>
      ${looseError(['current', 'password'])}
      <button class="btn gold" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'One moment…' : 'Change password'}</button>
      <p class="fine-print">Every other device signed in to this account is signed out.</p>
    </form>`
  }

  function recoveryPanel() {
    return `<form class="account-form account-panel" data-recovery novalidate>
      <label>Current password
        <input name="current" type="password" autocomplete="current-password" required
               class="${blamed('current').trim()}"${invalid('current')}>
        ${fieldError('current')}
      </label>
      ${looseError(['current'])}
      <button class="btn gold" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'One moment…' : 'Make a new recovery code'}</button>
      <p class="fine-print">Your old code stops working as soon as the new one is made.</p>
    </form>`
  }

  function adminPanel() {
    return `<form class="account-form account-panel" data-admin novalidate>
      <label>Player
        <input name="login" maxlength="19" autocapitalize="none" spellcheck="false" required placeholder="@username"
               class="${blamed('login').trim()}"${invalid('login')}>
      </label>
      ${error ? `<p class="form-error" role="alert">${esc(error.message)}</p>` : ''}
      ${adminResult ? `<p class="form-notice" role="status">Code for <strong>@${esc(adminResult.login)}</strong>:</p>
        <div class="recovery-code">${esc(adminResult.recoveryCode)}</div>` : ''}
      <button class="btn gold" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'One moment…' : 'Issue a recovery code'}</button>
      <p class="fine-print">For a player who lost both their password and their code. Give it to them
      privately; they use it under <em>Forgot your password?</em>. Their old code stops working.</p>
    </form>`
  }

  function signedIn(user) {
    const admin = user.login === ADMIN_LOGIN
    const tab = (name, label) =>
      `<button type="button" class="btn ${panel === name ? 'gold' : 'ghost'} small" data-panel="${name}"
        aria-expanded="${panel === name}">${label}</button>`
    const body = panel === 'password' ? passwordPanel()
      : panel === 'recovery' ? recoveryPanel()
        : panel === 'admin' ? adminPanel()
          : ''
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
      <div class="account-security">
        <p class="kicker">Security</p>
        <div class="account-tabs">
          ${tab('password', 'Change password')}
          ${tab('recovery', 'New recovery code')}
          ${admin ? tab('admin', 'Let a player back in') : ''}
        </div>
        ${notice ? `<p class="form-notice" role="status">${esc(notice)}</p>` : ''}
        ${body}
      </div>
      <p class="fine-print">Passwords are stored as PBKDF2-SHA-256 hashes. Sessions are HttpOnly cookies.</p>
    </div>`
  }

  function form() {
    const creating = mode === 'signup'
    const resetting = mode === 'reset'
    const kicker = creating ? 'Sign up with a username' : resetting ? 'Forgot your password?' : 'Welcome back'
    const title = creating ? 'Join the room' : resetting ? 'Reset password' : 'Sign in'
    const hint = creating
      ? 'Pick a username your friends can find you by: 3 to 18 letters, numbers, dots, dashes or underscores. No email, no purchases, just a seat.'
      : resetting
        ? 'Enter your username, the recovery code you saved when you joined, and a new password. Lost the code too? Ask the room keeper for a new one.'
        : 'Your username and password open your online chips, friends and invites.'
    const submit = creating ? 'Create account' : resetting ? 'Set new password' : 'Sign in'
    return `<div class="account-card">
      <p class="kicker">${kicker}</p>
      <h1>${title}</h1>
      <p class="account-hint">${hint}</p>
      <form class="account-form" data-form novalidate>
        <label>${creating ? 'Username' : 'Login'}
          <input name="login" autocomplete="username" maxlength="18"
                 autocapitalize="none" spellcheck="false" required placeholder="e.g. michael"
                 class="${blamed('login').trim()}" value="${esc(draft.login)}"${invalid('login')}>
          ${fieldError('login')}
        </label>
        ${resetting ? `<label>Recovery code
          <input name="code" autocomplete="one-time-code" maxlength="24" autocapitalize="characters"
                 spellcheck="false" required placeholder="ABCD-EFGH-JKLM-NPQR"
                 class="${blamed('code').trim()}" value="${esc(draft.code)}"${invalid('code')}>
          ${fieldError('code')}
        </label>` : ''}
        <label>${resetting ? 'New password' : 'Password'}
          <input name="password" type="password" autocomplete="${creating || resetting ? 'new-password' : 'current-password'}"
                 minlength="8" required placeholder="at least 8 characters"
                 class="${blamed('password').trim()}" value="${esc(draft.password)}"${invalid('password')}>
          ${fieldError('password')}
        </label>
        ${looseError(['login', 'password', 'code'])}
        <button class="btn gold big" type="submit" ${busy ? 'disabled' : ''}>
          ${busy ? 'One moment…' : submit}
        </button>
      </form>
      ${mode === 'login' ? `<p class="account-switch">Forgot your password?
        <button type="button" data-mode="reset">Reset it</button></p>` : ''}
      <p class="account-switch">
        ${creating ? 'Already have a seat?' : resetting ? 'Remembered it?' : 'First time here?'}
        <button type="button" data-mode="${creating || resetting ? 'login' : 'signup'}">
          ${creating || resetting ? 'Sign in instead' : 'Create an account'}
        </button>
      </p>
      ${session.offline ? '<p class="form-error" role="status">The online room is offline right now. Everything against the computer still works.</p>' : ''}
    </div>`
  }

  /** Points the cursor at whichever input the room blamed. */
  function focusBlamed(fallback) {
    const input = wrap.querySelector(`input[name="${error?.field ?? fallback}"]`) ?? wrap.querySelector(`input[name="${fallback}"]`)
    input?.focus()
    input?.select()
  }

  function fail(err, fallback) {
    busy = false
    error = { message: err?.message ?? 'Something went wrong.', field: err?.field ?? null }
    render()
    focusBlamed(fallback)
  }

  function wireSignedIn() {
    wrap.querySelectorAll('[data-goto]').forEach((button) => {
      button.addEventListener('click', () => ctx.navigate(button.dataset.goto))
    })
    wrap.querySelector('[data-logout]').addEventListener('click', async () => {
      // Push any offline gains before dropping the session.
      try { await fetch('/api/me/chips', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chips: wallet.balance }) }) } catch { /* ignore */ }
      await session.logout()
      panel = null
      notice = null
      render()
      ctx.navigate('lobby')
    })
    wrap.querySelectorAll('[data-panel]').forEach((button) => {
      button.addEventListener('click', () => {
        panel = panel === button.dataset.panel ? null : button.dataset.panel
        error = null
        notice = null
        adminResult = null
        render()
        wrap.querySelector('.account-panel input')?.focus()
      })
    })

    wrap.querySelector('[data-change]')?.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (busy) return
      const data = new FormData(event.currentTarget)
      busy = true
      error = null
      render()
      try {
        await session.changePassword(String(data.get('current') ?? ''), String(data.get('password') ?? ''))
        busy = false
        panel = null
        notice = 'Password changed. Other devices have been signed out.'
        render()
      } catch (err) {
        fail(err, 'current')
      }
    })

    wrap.querySelector('[data-recovery]')?.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (busy) return
      const data = new FormData(event.currentTarget)
      busy = true
      error = null
      render()
      try {
        const code = await session.newRecoveryCode(String(data.get('current') ?? ''))
        busy = false
        panel = null
        reveal = { code, next: null }
        render()
      } catch (err) {
        fail(err, 'current')
      }
    })

    wrap.querySelector('[data-admin]')?.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (busy) return
      const login = String(new FormData(event.currentTarget).get('login') ?? '').trim().replace(/^@+/, '')
      busy = true
      error = null
      adminResult = null
      render()
      try {
        adminResult = await api('/api/admin/recovery', { method: 'POST', body: { login } })
        busy = false
        render()
      } catch (err) {
        fail({ message: err?.message, field: 'login' }, 'login')
      }
    })
  }

  function wireReveal() {
    wrap.querySelector('[data-copy]').addEventListener('click', async (event) => {
      try {
        await navigator.clipboard.writeText(reveal.code)
        event.currentTarget.textContent = 'Copied'
      } catch {
        // No clipboard (http, old browser): select the code so it can be copied by hand.
        const range = document.createRange()
        range.selectNodeContents(wrap.querySelector('[data-code]'))
        getSelection().removeAllRanges()
        getSelection().addRange(range)
      }
    })
    wrap.querySelector('[data-done]').addEventListener('click', () => {
      const next = reveal.next
      reveal = null
      if (next) ctx.navigate(next)
      else render()
    })
  }

  function render() {
    if (reveal) {
      wrap.innerHTML = recoveryCard()
      wireReveal()
      return
    }
    if (session.user) {
      wrap.innerHTML = signedIn(session.user)
      wireSignedIn()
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
      const code = String(data.get('code') ?? '')
      draft.login = login
      draft.password = password
      draft.code = code
      busy = true
      error = null
      render()
      try {
        const offlineBalance = wallet.balance
        let recoveryCode = null
        if (mode === 'signup') recoveryCode = await session.signup(login, password)
        else if (mode === 'reset') recoveryCode = await session.resetPassword(login, code, password)
        else await session.login(login, password)
        // Carry the browser stack into the account: if the player earned or
        // lost chips offline, the signed-in pool starts from that number
        // instead of the server's, so nothing is lost crossing over.
        const carry = offlineBalance !== 1000 || offlineBalance > (session.user?.chips ?? 0)
        if (carry) {
          wallet.signIn(session.user.login, offlineBalance)
          try {
            const data = await api('/api/me/chips', { method: 'POST', body: { chips: offlineBalance } })
            if (data?.user) {
              session.user.chips = data.user.chips
              // The server may clip a large carried stack; show what it kept.
              if (data.capped) wallet.sync(data.user.chips)
            }
          } catch {
            /* the next sync will retry */
          }
        } else {
          wallet.signIn(session.user.login, session.user?.chips ?? wallet.balance)
        }
        draft.login = ''
        draft.password = ''
        draft.code = ''
        busy = false
        mode = 'login'
        if (recoveryCode) {
          // Show the code before moving on; it is never shown again.
          reveal = { code: recoveryCode, next: 'friends' }
          render()
        } else {
          render()
          ctx.navigate('friends')
        }
      } catch (err) {
        fail(err, 'login')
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
    if (!root.isConnected || typingInside(root) || busy) return
    render()
  })
  return () => off()
}
