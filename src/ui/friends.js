import { api } from '../lib/api.js'
import { session } from '../lib/session.js'
import { esc, fmt, typingInside } from './dom.js'

/** The friends menu: who you know, who wants to know you, and open invites. */
export function mountFriends(root, ctx) {
  let error = ''
  let notice = ''
  let busy = false
  let leaving = false

  function shell(content) {
    root.innerHTML = `<section class="screen friends-screen">
      <div class="page-head">
        <div>
          <p class="kicker">The regulars</p>
          <h1>Friends</h1>
          <p class="page-sub">Add people by login, then invite them to a table.</p>
        </div>
        <div class="page-actions">
          <button class="btn" data-goto="online">Online tables</button>
          <button class="btn ghost" data-goto="account">Account</button>
        </div>
      </div>
      ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
      ${notice ? `<p class="form-notice" role="status">${esc(notice)}</p>` : ''}
      ${content}
    </section>`
    root.querySelectorAll('[data-goto]').forEach((button) => {
      button.addEventListener('click', () => ctx.navigate(button.dataset.goto))
    })
  }

  function render() {
    if (!session.user) {
      shell(`<article class="panel empty-panel">
        <h2>Sign in to see your friends</h2>
        <p>Friends, invites and online chips belong to an account, so the room knows who to wave over.</p>
        <button class="btn gold" data-goto="account">Sign in or create an account</button>
      </article>`)
      return
    }

    const invites = session.invites.length
      ? `<article class="panel">
          <h2>Invites <span class="pill">${session.invites.length}</span></h2>
          <div class="friend-rows">
            ${session.invites.map((invite) => `<div class="friend-row">
              <div class="friend-who">
                <strong>${esc(invite.from)}</strong>
                <em>Table ${esc(invite.code)} · ${esc(invite.game)}</em>
              </div>
              <div class="friend-actions">
                <button class="btn gold" data-join-invite="${esc(invite.id)}">Join</button>
                <button class="btn ghost" data-drop-invite="${esc(invite.id)}">Not now</button>
              </div>
            </div>`).join('')}
          </div>
        </article>`
      : ''

    const requests = session.incoming.length
      ? `<article class="panel">
          <h2>Wants to be friends <span class="pill">${session.incoming.length}</span></h2>
          <div class="friend-rows">
            ${session.incoming.map((person) => `<div class="friend-row">
              <div class="friend-who"><strong>${esc(person.login)}</strong><em>asked to join your table</em></div>
              <div class="friend-actions">
                <button class="btn gold" data-accept="${esc(person.login)}">Accept</button>
                <button class="btn ghost" data-decline="${esc(person.login)}">Ignore</button>
              </div>
            </div>`).join('')}
          </div>
        </article>`
      : ''

    const friends = session.friends.length
      ? session.friends.map((friend) => `<div class="friend-row">
          <div class="friend-who">
            <strong>${esc(friend.login)} ${friend.online ? '<i class="online-dot" aria-label="online"></i>' : '<i class="offline-dot" aria-label="offline"></i>'}</strong>
            <em>${fmt(friend.chips)} online chips</em>
          </div>
          <div class="friend-actions">
            <button class="btn" data-invite="${esc(friend.login)}">Invite to blackjack</button>
            <button class="btn ghost" data-remove="${esc(friend.login)}" aria-label="Remove ${esc(friend.login)}">Remove</button>
          </div>
        </div>`).join('')
      : '<p class="friend-empty">No friends yet. Add someone by their login below.</p>'

    const outgoing = session.outgoing.length
      ? `<p class="friend-pending">Waiting on ${session.outgoing.map((p) => esc(p.login)).join(', ')}.</p>`
      : ''

    shell(`
      <div class="friends-grid">
        <article class="panel">
          <h2>Your friends <span class="pill">${session.friends.length}</span></h2>
          <div class="friend-rows">${friends}</div>
          ${outgoing}
          <form class="inline-form" data-add>
            <input name="login" maxlength="18" placeholder="Their login" autocomplete="off" required />
            <button class="btn gold" type="submit" ${busy ? 'disabled' : ''}>Add friend</button>
          </form>
        </article>
        ${invites}
        ${requests}
        <article class="panel how-panel">
          <h2>How it works</h2>
          <ul class="rules">
            <li>Your login is what friends type to add you. No email needed.</li>
            <li>A request becomes a friendship when they accept.</li>
            <li>Invites open a table with a short code; the code works for anyone you send it to.</li>
            <li>Online chips are separate from your browser stack, and only online tables use them.</li>
          </ul>
        </article>
      </div>`)
    wire()
  }

  function wire() {
    root.querySelector('[data-add]')?.addEventListener('submit', async (event) => {
      event.preventDefault()
      const login = new FormData(event.target).get('login')
      await run(async () => {
        const result = await api('/api/friends/request', { method: 'POST', body: { login } })
        notice = result.status === 'friends'
          ? `You and ${result.login} are friends now.`
          : `Request sent to ${result.login}.`
      })
    })

    root.querySelectorAll('[data-accept]').forEach((button) => {
      button.addEventListener('click', () => run(async () => {
        const result = await api('/api/friends/accept', { method: 'POST', body: { login: button.dataset.accept } })
        notice = `${result.login} is on your list.`
      }))
    })

    root.querySelectorAll('[data-decline]').forEach((button) => {
      button.addEventListener('click', () => run(async () => {
        await api('/api/friends/remove', { method: 'POST', body: { login: button.dataset.decline } })
        notice = 'Request cleared.'
      }))
    })

    root.querySelectorAll('[data-remove]').forEach((button) => {
      button.addEventListener('click', () => run(async () => {
        await api('/api/friends/remove', { method: 'POST', body: { login: button.dataset.remove } })
        notice = `${button.dataset.remove} removed.`
      }))
    })

    root.querySelectorAll('[data-invite]').forEach((button) => {
      button.addEventListener('click', () => run(async () => {
        const login = button.dataset.invite
        const { table } = await api('/api/tables', { method: 'POST', body: { game: 'blackjack' } })
        await api('/api/invites', { method: 'POST', body: { login, tableId: table.id } })
        leaving = true
        ctx.openTable(table.id)
      }))
    })

    root.querySelectorAll('[data-join-invite]').forEach((button) => {
      button.addEventListener('click', () => run(async () => {
        const result = await api(`/api/invites/${button.dataset.joinInvite}/accept`, { method: 'POST' })
        leaving = true
        ctx.openTable(result.table.id)
      }))
    })

    root.querySelectorAll('[data-drop-invite]').forEach((button) => {
      button.addEventListener('click', () => run(async () => {
        await api(`/api/invites/${button.dataset.dropInvite}/decline`, { method: 'POST' })
        notice = 'Invite dismissed.'
      }))
    })
  }

  async function run(work) {
    if (busy) return
    busy = true
    error = ''
    notice = ''
    try {
      await work()
      await session.refresh()
    } catch (err) {
      error = err?.message ?? 'Something went wrong.'
    } finally {
      busy = false
      if (!leaving) render()
    }
  }

  render()
  const off = session.subscribe(() => {
    if (root.isConnected && !typingInside(root)) render()
  })
  return () => off()
}
