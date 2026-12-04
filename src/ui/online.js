import { api } from '../lib/api.js'
import { session } from '../lib/session.js'
import { esc, typingInside } from './dom.js'

/** The online menu: start a table, join by code, or walk into a friend's room. */
export function mountOnline(root, ctx) {
  let error = ''
  let busy = false
  let leaving = false
  let tables = { mine: [], friends: [] }

  function shell(content) {
    root.innerHTML = `<section class="screen online-screen">
      <div class="page-head">
        <div>
          <p class="kicker">Across the wire</p>
          <h1>Online tables</h1>
          <p class="page-sub">Real people, real cards, dealt by the house server.</p>
        </div>
        <div class="page-actions">
          <button class="btn" data-goto="friends">Friends</button>
          <button class="btn ghost" data-goto="account">Account</button>
        </div>
      </div>
      ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ''}
      ${content}
    </section>`
    root.querySelectorAll('[data-goto]').forEach((button) => {
      button.addEventListener('click', () => ctx.navigate(button.dataset.goto))
    })
  }

  const GAME_LABEL = { blackjack: 'Blackjack', holdem: "Hold'em", draw: 'Five-card draw' }

  function tableCard(table, canJoin) {
    const names = table.players.map((p) => esc(p.login)).join(', ') || 'empty'
    return `<div class="friend-row">
      <div class="friend-who">
        <strong>${esc(GAME_LABEL[table.game] ?? 'Table')} · ${esc(table.code)}</strong>
        <em>${names}${table.open ? '' : ' · full'}</em>
      </div>
      <div class="friend-actions">
        <button class="btn ${canJoin ? 'gold' : ''}" data-open="${esc(table.id)}">
          ${table.mine ? 'Sit back down' : 'Join'}
        </button>
      </div>
    </div>`
  }

  function body() {
    if (!session.user) {
      return `<article class="panel empty-panel">
        <h2>Sign in to play online</h2>
        <p>Online tables are tied to an account so chips and invites follow you between devices.</p>
        <button class="btn gold" data-goto="account">Sign in or create an account</button>
      </article>`
    }

    const mine = tables.mine.length
      ? tables.mine.map((table) => tableCard(table, true)).join('')
      : '<p class="friend-empty">No table of your own yet. Start one and send the code to a friend.</p>'
    const friends = tables.friends.length
      ? tables.friends.map((table) => tableCard(table, table.open)).join('')
      : '<p class="friend-empty">No friend tables open right now.</p>'

    return `<div class="friends-grid">
      <article class="panel">
        <h2>Start a table</h2>
        <p class="panel-lede">A fresh table with a short join code. Your online chips sit down with you.</p>
        <div class="online-actions">
          <button class="btn gold big" data-create="blackjack" ${busy ? 'disabled' : ''}>Blackjack table</button>
          <button class="btn" data-create="holdem" ${busy ? 'disabled' : ''}>Heads-up Hold'em</button>
          <button class="btn" data-create="draw" ${busy ? 'disabled' : ''}>Heads-up five-card draw</button>
        </div>
        <form class="inline-form" data-join>
          <input name="code" maxlength="6" placeholder="Table code" autocapitalize="characters" autocomplete="off" required />
          <button class="btn" type="submit" ${busy ? 'disabled' : ''}>Join by code</button>
        </form>
        <p class="fine-print">Blackjack seats up to four, hit-or-stand against the house. The two poker tables
        are heads-up: invite one friend, then the host starts the hand.</p>
      </article>

      <article class="panel">
        <h2>Your tables</h2>
        <div class="friend-rows">${mine}</div>
      </article>

      <article class="panel">
        <h2>Friends' tables</h2>
        <div class="friend-rows">${friends}</div>
      </article>

      <article class="panel how-panel">
        <h2>At the online tables</h2>
        <ul class="rules">
          <li><strong>Hold'em</strong> — blinds 10 / 20, four betting rounds, all-ins and split pots.</li>
          <li><strong>Five-card draw</strong> — ante 20, one draw, two betting rounds.</li>
          <li><strong>Hidden cards</strong> — hole cards stay down until a showdown or a fold.</li>
          <li><strong>Table chat</strong> — coming in a later update.</li>
        </ul>
      </article>
    </div>`
  }

  function render() {
    shell(body())
    if (!session.user) return

    root.querySelectorAll('[data-create]').forEach((button) => {
      button.addEventListener('click', () => run(async () => {
        const { table } = await api('/api/tables', { method: 'POST', body: { game: button.dataset.create } })
        leaving = true
        ctx.openTable(table.id)
      }))
    })

    root.querySelector('[data-join]')?.addEventListener('submit', async (event) => {
      event.preventDefault()
      const code = new FormData(event.target).get('code')
      await run(async () => {
        const result = await api('/api/tables/join', { method: 'POST', body: { code } })
        leaving = true
        ctx.openTable(result.table.id)
      })
    })

    root.querySelectorAll('[data-open]').forEach((button) => {
      button.addEventListener('click', () => {
        leaving = true
        ctx.openTable(button.dataset.open)
      })
    })
  }

  async function load() {
    if (!session.user) return
    try {
      tables = await api('/api/tables')
      error = ''
    } catch (err) {
      error = err?.message ?? 'The online room is offline.'
    }
    render()
  }

  async function run(work) {
    if (busy) return
    busy = true
    error = ''
    render()
    try {
      await work()
    } catch (err) {
      error = err?.message ?? 'Something went wrong.'
    } finally {
      busy = false
      if (!leaving) await load()
    }
  }

  render()
  load()

  const off = session.subscribe(() => {
    if (root.isConnected && !typingInside(root)) load()
  })
  return () => off()
}
