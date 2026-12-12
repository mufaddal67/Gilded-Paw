// The online room end to end: the real request handler on an in-memory SQLite,
// so a test sees what a player's account holds after every request, the same
// way the felt does.
import { describe, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { createApp } from '../server/app.js'

function room() {
  const db = new Database(':memory:')
  const app = createApp({
    db: {
      all: (sql, params = []) => db.query(sql).all(...params),
      first: (sql, params = []) => db.query(sql).get(...params) ?? null,
      run: (sql, params = []) => db.query(sql).run(...params),
    },
  })
  const chips = () => db.query('SELECT login, chips FROM users ORDER BY login').all()
  return { app, db, chips }
}

/** A signed-in player: every call carries their session cookie. */
async function player(app, login) {
  const call = async (method, path, body, cookie) => {
    const response = await app.handle(new Request(`http://room.test${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${login.length}${login.charCodeAt(0)}`, ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }))
    return { status: response.status, body: await response.json(), headers: response.headers }
  }
  const signup = await call('POST', '/api/auth/signup', { login, password: 'correct horse' })
  expect(signup.status).toBe(201)
  const cookie = signup.headers.get('set-cookie').split(';')[0]
  const me = { login, id: signup.body.user.id }
  me.get = (path) => call('GET', path, null, cookie)
  me.post = (path, body = {}) => call('POST', path, body, cookie)
  return me
}

async function holdemTable(names) {
  const r = room()
  const players = []
  for (const name of names) players.push(await player(r.app, name))
  const created = await players[0].post('/api/tables', { game: 'holdem' })
  expect(created.status).toBe(201)
  const { id, code } = created.body.table
  for (const p of players.slice(1)) expect((await p.post('/api/tables/join', { code })).status).toBe(200)
  return { ...r, players, id, byId: new Map(players.map((p) => [p.id, p])) }
}

const total = (rows) => rows.reduce((sum, row) => sum + row.chips, 0)

describe('online hold’em through the API', () => {
  test('five friends fill the table and the house stays out', async () => {
    const t = await holdemTable(['anna', 'bert', 'cleo', 'dmitri', 'esme'])
    const dealt = await t.players[0].post(`/api/tables/${t.id}/deal`)
    expect(dealt.status).toBe(200)
    expect(dealt.body.table.poker.botSeats).toBe(0)
    // The blinds left the accounts the moment they were posted.
    expect(total(t.chips())).toBe(5000 - 30)
  })

  test('a friend leaving mid-hand, out of turn, neither skips the next player nor freezes the table', async () => {
    const t = await holdemTable(['anna', 'bert', 'cleo', 'dmitri', 'esme'])
    let view = (await t.players[0].post(`/api/tables/${t.id}/deal`)).body.table.poker
    const order = view.order
    const bigBlind = order[2]

    // Under the gun calls; then the big blind walks away while it is not their turn.
    expect((await t.byId.get(order[3]).post(`/api/tables/${t.id}/act`, { type: 'call' })).status).toBe(200)
    expect((await t.byId.get(bigBlind).post(`/api/tables/${t.id}/leave`)).status).toBe(200)

    view = (await t.byId.get(order[4]).get(`/api/tables/${t.id}`)).body.table.poker
    expect(view.turn).toBe(order[4])

    // Everyone left calls and checks it down to a showdown.
    let guard = 0
    while (view.phase === 'betting') {
      expect(++guard).toBeLessThan(40)
      const actor = t.byId.get(view.turn)
      const type = view.legal?.canCheck ? 'check' : 'call'
      const res = await actor.post(`/api/tables/${t.id}/act`, { type })
      expect(res.status).toBe(200)
      view = (await actor.get(`/api/tables/${t.id}`)).body.table.poker
      if (view.turn) view = (await t.byId.get(view.turn).get(`/api/tables/${t.id}`)).body.table.poker
    }
    expect(view.phase).toBe('showdown')
    // The leaver's 20 stays in the pot, so not one chip appears or vanishes.
    expect(total(t.chips())).toBe(5000)
    const leaver = t.chips().find((row) => row.login === t.byId.get(bigBlind).login)
    expect(leaver.chips).toBe(980)
  })

  test("a leaver's account is not overwritten by the hand they walked out of", async () => {
    const t = await holdemTable(['anna', 'bert', 'cleo', 'dmitri', 'esme'])
    const view = (await t.players[0].post(`/api/tables/${t.id}/deal`)).body.table.poker
    const utg = t.byId.get(view.order[3])
    await utg.post(`/api/tables/${t.id}/act`, { type: 'fold' })
    await utg.post(`/api/tables/${t.id}/leave`)
    // They top up somewhere else while the hand plays on.
    t.db.run('UPDATE users SET chips = 5000 WHERE id = ?', [utg.id])
    await t.byId.get(view.order[4]).post(`/api/tables/${t.id}/act`, { type: 'call' })
    expect(t.chips().find((row) => row.login === utg.login).chips).toBe(5000)
  })
})

describe('browser-reported chips', () => {
  test('a drop lands whole, a rise is held to the hourly offline allowance', async () => {
    const r = room()
    const me = await player(r.app, 'olive')
    const down = await me.post('/api/me/chips', { chips: 400 })
    expect(down.body.user.chips).toBe(400)
    expect(down.body.capped).toBe(false)

    const up = await me.post('/api/me/chips', { chips: 4400 })
    expect(up.body.user.chips).toBe(4400)
    expect(up.body.capped).toBe(false)

    // The console trick: ask for a billion. Only the rest of the 10,000 lands.
    const greedy = await me.post('/api/me/chips', { chips: 1_000_000_000 })
    expect(greedy.body.capped).toBe(true)
    expect(greedy.body.user.chips).toBe(10_400)
    expect(greedy.body.limit).toBe(10_000)

    const again = await me.post('/api/me/chips', { chips: 20_000 })
    expect(again.body.user.chips).toBe(10_400)
    expect(again.body.capped).toBe(true)

    // A new hour opens a fresh allowance.
    r.db.run('UPDATE chip_allowance SET window_start = window_start - 3600001')
    const later = await me.post('/api/me/chips', { chips: 12_000 })
    expect(later.body.user.chips).toBe(12_000)
    expect(later.body.capped).toBe(false)
  })

  test('junk and negative counts cannot push an account below zero', async () => {
    const r = room()
    const me = await player(r.app, 'pip')
    expect((await me.post('/api/me/chips', { chips: -50 })).body.user.chips).toBe(0)
    expect((await me.post('/api/me/chips', { chips: 'lots' })).body.user.chips).toBe(0)
  })
})

describe('new accounts per network', () => {
  test('one address opens five accounts a day, then is told to wait', async () => {
    const r = room()
    const signup = (login) => r.app.handle(new Request('http://room.test/api/auth/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
      body: JSON.stringify({ login, password: 'correct horse' }),
    }))
    for (const login of ['farm1', 'farm2', 'farm3', 'farm4', 'farm5']) expect((await signup(login)).status).toBe(201)
    const sixth = await signup('farm6')
    expect(sixth.status).toBe(429)
    expect(r.chips().length).toBe(5)
    r.db.run('UPDATE signups SET created_at = created_at - 86400001')
    expect((await signup('farm6')).status).toBe(201)
  })
})
