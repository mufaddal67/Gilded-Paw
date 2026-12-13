// The online room's API. Platform-neutral: it only needs a tiny SQL adapter
// (see worker/index.js for D1 and server/dev.js for bun:sqlite), so the same
// accounts, friends, invites and tables logic runs in production and locally.
import { ensureSchema } from './schema.js'
import * as bj from './blackjack.js'
import * as holdem from './holdem.js'
import * as drawPoker from './draw.js'
import { HttpError, bad, unauthorized, notFound } from './errors.js'

const SESSION_COOKIE = 'gp_session'
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000
const START_CHIPS = 1000
const LOGIN_RE = /^[A-Za-z0-9_.-]{3,18}$/
const PASSWORD_MIN = 8
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const RECOVERY_LENGTH = 16
const ADMIN_LOGIN = 'mufaddal'
const PRESENCE_MS = 30_000
const PRESENCE_WRITE_MS = 10_000
const TABLE_TTL = 6 * 60 * 60 * 1000
const CHAT_MAX = 240
const CHAT_KEEP = 60
const CHAT_GAP = 1200
// Offline tables (the bots, the daily drop, ad rewards, the broke top-up) run
// in the browser, so the server cannot check each hand. It can bound them: a
// signed-in account may gain at most this many chips per rolling hour from
// browser-reported play. Losses always land. Online tables move chips on the
// server and never touch this allowance.
const OFFLINE_GAIN_PER_HOUR = 10_000
const OFFLINE_WINDOW_MS = 60 * 60 * 1000
// Every new account starts with START_CHIPS, so a stream of throwaway accounts
// that lose to a main account at a friends' table is free money. Cap how many
// accounts one network address can open a day; a household or a dorm still
// fits. Addresses are stored hashed.
const SIGNUPS_PER_DAY = 5
const SIGNUP_WINDOW_MS = 24 * 60 * 60 * 1000
const ENGINES = { blackjack: bj, holdem, draw: drawPoker }

const text = new TextEncoder()

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')

function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', text.encode(value))
  return toHex(new Uint8Array(digest))
}

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', text.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: 120_000 },
    key,
    256,
  )
  return toHex(new Uint8Array(bits))
}

/** Length-independent compare so a wrong password does not leak timing. */
function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  })
}

/** The caller's address, whichever proxy sits in front (Cloudflare or Vercel). */
function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return request.headers.get('cf-connecting-ip') ?? 'local'
}

function readCookie(request, name) {
  const header = request.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

function sessionCookie(request, token, maxAgeSeconds) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`
}

/** A random code from CODE_ALPHABET, rejection-sampled so no letter is favoured. */
function randomCode(length) {
  let out = ''
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < 256 - (256 % CODE_ALPHABET.length)) out += CODE_ALPHABET[byte % CODE_ALPHABET.length]
      if (out.length === length) break
    }
  }
  return out
}

/** Upper-cases and strips dashes/spaces, so "abcd-efgh ..." matches what was shown. */
const normalizeRecovery = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Shown as four groups of four: ABCD-EFGH-JKLM-NPQR. */
const formatRecovery = (code) => code.match(/.{1,4}/g).join('-')

function checkNewPassword(password, field = 'password') {
  if (password.length < PASSWORD_MIN) throw bad(`Passwords need at least ${PASSWORD_MIN} characters.`, field)
  if (password.length > 200) throw bad('That password is too long.', field)
}

const publicUser = (row) => ({ id: row.id, login: row.login, chips: row.chips })

export function createApp({ db }) {
  let schemaReady = null
  const ready = () => (schemaReady ??= ensureSchema(db))
  const attempts = new Map()

  async function readBody(request) {
    const type = request.headers.get('content-type') ?? ''
    if (!type.includes('application/json')) return {}
    try {
      return (await request.json()) ?? {}
    } catch {
      throw bad('That request did not make sense.')
    }
  }

  async function currentUser(request) {
    const token = readCookie(request, SESSION_COOKIE)
    if (!token) return null
    const tokenHash = await sha256Hex(token)
    const row = await db.first(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
      [tokenHash, Date.now()],
    )
    if (!row) return null
    if (Date.now() - row.last_seen > 20_000) {
      row.last_seen = Date.now()
      await db.run('UPDATE users SET last_seen = ? WHERE id = ?', [row.last_seen, row.id])
    }
    return row
  }

  async function requireUser(request) {
    const user = await currentUser(request)
    if (!user) throw unauthorized()
    return user
  }

  async function newSession(request, userId) {
    const token = toHex(crypto.getRandomValues(new Uint8Array(32)))
    const now = Date.now()
    await db.run(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      [await sha256Hex(token), userId, now, now + SESSION_TTL],
    )
    return { token, cookie: sessionCookie(request, token, SESSION_TTL / 1000) }
  }

  function throttle(key) {
    const now = Date.now()
    const entry = attempts.get(key)
    if (!entry || now - entry.start > 10 * 60_000) {
      attempts.set(key, { start: now, count: 1 })
      return
    }
    entry.count += 1
    if (entry.count > 12) throw new HttpError(429, 'Too many tries. Give it ten minutes.')
  }

  async function findUserByLogin(login) {
    return db.first('SELECT * FROM users WHERE login_lower = ?', [String(login ?? '').trim().toLowerCase()])
  }

  // ---- auth ---------------------------------------------------------------

  async function signup(request, body) {
    const login = String(body.login ?? '').trim()
    const password = String(body.password ?? '')
    if (!LOGIN_RE.test(login)) {
      throw bad('Usernames are 3–18 letters, numbers, dots, dashes or underscores.', 'login')
    }
    checkNewPassword(password)
    if (await findUserByLogin(login)) {
      throw bad(`The username “${login}” is already taken. Pick another one.`, 'login')
    }

    const now = Date.now()
    const ip = clientIp(request)
    const ipHash = ip === 'local' ? null : await sha256Hex(`signup|${ip}`)
    if (ipHash) {
      await db.run('DELETE FROM signups WHERE created_at < ?', [now - SIGNUP_WINDOW_MS])
      const recent = await db.first('SELECT COUNT(*) AS n FROM signups WHERE ip_hash = ?', [ipHash])
      if ((recent?.n ?? 0) >= SIGNUPS_PER_DAY) {
        throw new HttpError(429, 'Too many new accounts from this network today. Sign in to an existing one, or try again tomorrow.')
      }
    }

    const id = crypto.randomUUID()
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)))
    await db.run(
      'INSERT INTO users (id, login, login_lower, pass_hash, salt, chips, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, login, login.toLowerCase(), await hashPassword(password, salt), salt, START_CHIPS, now, now],
    )
    if (ipHash) await db.run('INSERT INTO signups (ip_hash, created_at) VALUES (?, ?)', [ipHash, now])
    const session = await newSession(request, id)
    // Every new account gets a recovery code at once: there is no email, so
    // this is the only way back in if the password is forgotten.
    const recoveryCode = await issueRecoveryCode(id)
    return json(201, { user: { id, login, chips: START_CHIPS }, recoveryCode }, { 'set-cookie': session.cookie })
  }

  async function login(request, body) {
    const loginName = String(body.login ?? '').trim()
    const password = String(body.password ?? '')
    throttle(`${loginName.toLowerCase()}|${clientIp(request)}`)
    const row = await findUserByLogin(loginName)
    if (!row) throw bad('No player goes by that username.', 'login')
    const check = await hashPassword(password, row.salt)
    if (!sameSecret(check, row.pass_hash)) throw bad('That password is not right for this username.', 'password')

    const session = await newSession(request, row.id)
    await db.run('UPDATE users SET last_seen = ? WHERE id = ?', [Date.now(), row.id])
    return json(200, { user: publicUser(row) }, { 'set-cookie': session.cookie })
  }

  async function logout(request) {
    const token = readCookie(request, SESSION_COOKIE)
    if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', [await sha256Hex(token)])
    return json(200, { ok: true }, { 'set-cookie': sessionCookie(request, '', 0) })
  }

  // ---- passwords ----------------------------------------------------------

  /** Replaces the player's recovery code and returns the new one, formatted. */
  async function issueRecoveryCode(userId) {
    const code = randomCode(RECOVERY_LENGTH)
    await db.run('DELETE FROM recovery_codes WHERE user_id = ?', [userId])
    await db.run('INSERT INTO recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)', [
      userId,
      await sha256Hex(code),
      Date.now(),
    ])
    return formatRecovery(code)
  }

  /** New salt and hash, and every existing session for the player is signed out. */
  async function setPassword(userId, password) {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)))
    await db.run('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?', [await hashPassword(password, salt), salt, userId])
    await db.run('DELETE FROM sessions WHERE user_id = ?', [userId])
  }

  async function changePassword(request, body) {
    const user = await requireUser(request)
    const current = String(body.current ?? '')
    const next = String(body.password ?? '')
    throttle(`password|${user.id}|${clientIp(request)}`)
    const check = await hashPassword(current, user.salt)
    if (!sameSecret(check, user.pass_hash)) throw bad('That is not your current password.', 'current')
    checkNewPassword(next)
    if (current === next) throw bad('Pick a password different from the one you have now.', 'password')
    await setPassword(user.id, next)
    // Other devices are signed out; this one gets a fresh session.
    const session = await newSession(request, user.id)
    return json(200, { ok: true }, { 'set-cookie': session.cookie })
  }

  async function newRecoveryCode(request, body) {
    const user = await requireUser(request)
    throttle(`password|${user.id}|${clientIp(request)}`)
    const check = await hashPassword(String(body.current ?? ''), user.salt)
    if (!sameSecret(check, user.pass_hash)) throw bad('That is not your current password.', 'current')
    return json(200, { recoveryCode: await issueRecoveryCode(user.id) })
  }

  async function resetPassword(request, body) {
    const loginName = String(body.login ?? '').trim()
    const code = normalizeRecovery(body.code)
    const next = String(body.password ?? '')
    throttle(`reset|${loginName.toLowerCase()}|${clientIp(request)}`)
    const row = await findUserByLogin(loginName)
    const stored = row ? await db.first('SELECT code_hash FROM recovery_codes WHERE user_id = ?', [row.id]) : null
    // One message for "no such player", "no code" and "wrong code", so the
    // form cannot be used to find out which logins exist.
    if (!stored || code.length !== RECOVERY_LENGTH || !sameSecret(await sha256Hex(code), stored.code_hash)) {
      throw bad('That username and recovery code do not match.', 'code')
    }
    checkNewPassword(next)
    await setPassword(row.id, next)
    // A code works once; a fresh one comes back so the player is never left without one.
    const recoveryCode = await issueRecoveryCode(row.id)
    const session = await newSession(request, row.id)
    await db.run('UPDATE users SET last_seen = ? WHERE id = ?', [Date.now(), row.id])
    return json(200, { user: publicUser(row), recoveryCode }, { 'set-cookie': session.cookie })
  }

  /**
   * The one-time code for an account made before recovery codes existed. Only
   * works while the player has no code at all, so it cannot be used to replace
   * one: that takes the password (newRecoveryCode). Two tabs racing here get
   * one winner; the loser is told the code was already shown.
   */
  async function firstRecoveryCode(request) {
    const user = await requireUser(request)
    const code = randomCode(RECOVERY_LENGTH)
    const codeHash = await sha256Hex(code)
    await db.run(
      'INSERT INTO recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING',
      [user.id, codeHash, Date.now()],
    )
    const stored = await db.first('SELECT code_hash FROM recovery_codes WHERE user_id = ?', [user.id])
    if (stored?.code_hash !== codeHash) throw new HttpError(409, 'Your recovery code was already shown.')
    return json(200, { recoveryCode: formatRecovery(code) })
  }

  /** The keeper's way to let back in a player who lost both password and code. */
  async function adminRecoveryCode(request, body) {
    const user = await requireUser(request)
    if (user.login !== ADMIN_LOGIN) throw new HttpError(403, 'That button is not for you.')
    const login = String(body?.login ?? '').trim().replace(/^@+/, '')
    const target = login ? await findUserByLogin(login) : null
    if (!target) throw notFound(`No player goes by “${login}”.`)
    return json(200, { login: target.login, recoveryCode: await issueRecoveryCode(target.id) })
  }

  // ---- friends ------------------------------------------------------------

  /**
   * The browser reports the balance it now shows. It used to be written as-is,
   * so one console call could set any account to any number. Now a drop is
   * taken whole, and a rise is clipped to what is left of the hour's offline
   * allowance; the answer always carries the server's count, which the browser
   * adopts, and `capped` says when part of the rise was refused.
   */
  async function setChips(request, body) {
    const user = await requireUser(request)
    const wanted = Math.max(0, Math.round(Number(body?.chips) || 0))
    const delta = wanted - user.chips
    if (delta <= 0) {
      if (delta < 0) await db.run('UPDATE users SET chips = MAX(0, chips + ?) WHERE id = ?', [delta, user.id])
      const row = await db.first('SELECT chips FROM users WHERE id = ?', [user.id])
      return json(200, { user: { id: user.id, login: user.login, chips: row.chips }, capped: false })
    }

    const now = Date.now()
    const slot = await db.first('SELECT window_start, gained FROM chip_allowance WHERE user_id = ?', [user.id])
    const fresh = !slot || now - slot.window_start >= OFFLINE_WINDOW_MS
    const start = fresh ? now : slot.window_start
    const used = fresh ? 0 : slot.gained
    const granted = Math.max(0, Math.min(delta, OFFLINE_GAIN_PER_HOUR - used))
    if (granted > 0) {
      await db.run('UPDATE users SET chips = chips + ? WHERE id = ?', [granted, user.id])
      await db.run(
        `INSERT INTO chip_allowance (user_id, window_start, gained) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET window_start = excluded.window_start, gained = excluded.gained`,
        [user.id, start, used + granted],
      )
    }
    const row = await db.first('SELECT chips FROM users WHERE id = ?', [user.id])
    const capped = granted < delta
    return json(200, {
      user: { id: user.id, login: user.login, chips: row.chips },
      capped,
      ...(capped ? { resetsAt: start + OFFLINE_WINDOW_MS, limit: OFFLINE_GAIN_PER_HOUR } : {}),
    })
  }

  async function grantChips(request, body) {
    const user = await requireUser(request)
    if (user.login !== ADMIN_LOGIN) throw new HttpError(403, 'That button is not for you.')
    const amount = Math.max(0, Math.round(Number(body?.amount) || 0))
    if (amount <= 0) throw bad('Pick an amount first.')
    // Blank username tops up the admin's own stack; a username pays that
    // player directly, still starting from the mufaddal account's authority.
    const login = String(body?.login ?? '').trim()
    const target = login ? await findUserByLogin(login) : user
    if (!target) throw notFound(`No player goes by “${login}”.`)
    await db.run('UPDATE users SET chips = chips + ? WHERE id = ?', [amount, target.id])
    const row = await db.first('SELECT chips FROM users WHERE id = ?', [target.id])
    return json(200, {
      user: { id: target.id, login: target.login, chips: row.chips },
      self: target.id === user.id,
      amount,
    })
  }

  async function myChips(request) {
    const user = await requireUser(request)
    return json(200, { user: { id: user.id, login: user.login, chips: user.chips } })
  }

  async function me(request) {
    const user = await requireUser(request)
    await pruneTables()
    const friends = await db.all(
      `SELECT u.id, u.login, u.chips, u.last_seen FROM friends f
       JOIN users u ON u.id = f.friend_id
       WHERE f.user_id = ? ORDER BY u.last_seen DESC`,
      [user.id],
    )
    const incoming = await db.all(
      `SELECT u.id, u.login, r.created_at FROM friend_requests r
       JOIN users u ON u.id = r.from_id WHERE r.to_id = ? ORDER BY r.created_at DESC`,
      [user.id],
    )
    const outgoing = await db.all(
      `SELECT u.id, u.login, r.created_at FROM friend_requests r
       JOIN users u ON u.id = r.to_id WHERE r.from_id = ? ORDER BY r.created_at DESC`,
      [user.id],
    )
    const invites = await db.all(
      `SELECT i.id, i.table_id, i.game, i.created_at, t.code, s.login AS from_login
       FROM invites i
       JOIN users s ON s.id = i.from_id
       JOIN tables t ON t.id = i.table_id
       WHERE i.to_id = ? AND i.status = 'open'
       ORDER BY i.created_at DESC`,
      [user.id],
    )
    const sent = await db.all(
      `SELECT i.id, i.table_id, i.game, i.created_at, u.login AS to_login
       FROM invites i JOIN users u ON u.id = i.to_id
       WHERE i.from_id = ? AND i.status = 'open' AND i.created_at > ?`,
      [user.id, Date.now() - TABLE_TTL],
    )
    const now = Date.now()
    const hasCode = await db.first('SELECT 1 AS yes FROM recovery_codes WHERE user_id = ?', [user.id])
    return json(200, {
      user: publicUser(user),
      // Accounts made before recovery codes existed have none; the client
      // pops up a one-time code for them (see firstRecoveryCode).
      needsRecoveryCode: !hasCode,
      friends: friends.map((f) => ({ id: f.id, login: f.login, chips: f.chips, online: now - f.last_seen < 60_000 })),
      incoming: incoming.map((f) => ({ id: f.id, login: f.login, at: f.created_at })),
      outgoing: outgoing.map((f) => ({ id: f.id, login: f.login, at: f.created_at })),
      invites: invites.map((i) => ({ id: i.id, tableId: i.table_id, game: i.game, code: i.code, from: i.from_login })),
      sent: sent.map((i) => ({ id: i.id, tableId: i.table_id, game: i.game, to: i.to_login })),
    })
  }

  async function addFriend(request, body) {
    const user = await requireUser(request)
    const target = await findUserByLogin(body.login)
    if (!target) throw notFound('No player goes by that login.')
    if (target.id === user.id) throw bad('You are already your own best company.')
    const already = await db.first('SELECT 1 AS yes FROM friends WHERE user_id = ? AND friend_id = ?', [user.id, target.id])
    if (already) throw bad('You two are already friends.')

    const reverse = await db.first('SELECT 1 AS yes FROM friend_requests WHERE from_id = ? AND to_id = ?', [target.id, user.id])
    if (reverse) {
      await befriend(user.id, target.id)
      return json(200, { status: 'friends', login: target.login })
    }
    await db.run(
      'INSERT OR REPLACE INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)',
      [user.id, target.id, Date.now()],
    )
    return json(200, { status: 'requested', login: target.login })
  }

  async function befriend(a, b) {
    const now = Date.now()
    await db.run('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)', [a, b, now])
    await db.run('INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)', [b, a, now])
    await db.run('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', [a, b, b, a])
  }

  async function acceptFriend(request, body) {
    const user = await requireUser(request)
    const target = await findUserByLogin(body.login)
    if (!target) throw notFound('That request is gone.')
    const pending = await db.first('SELECT 1 AS yes FROM friend_requests WHERE from_id = ? AND to_id = ?', [target.id, user.id])
    if (!pending) throw bad('No request from that player.')
    await befriend(user.id, target.id)
    return json(200, { status: 'friends', login: target.login })
  }

  async function removeFriend(request, body) {
    const user = await requireUser(request)
    const target = await findUserByLogin(body.login)
    if (!target) throw notFound('No player goes by that login.')
    await db.run('DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)', [
      user.id, target.id, target.id, user.id,
    ])
    await db.run('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', [
      user.id, target.id, target.id, user.id,
    ])
    return json(200, { status: 'removed', login: target.login })
  }

  // ---- tables -------------------------------------------------------------

  async function pruneTables() {
    const cutoff = Date.now() - TABLE_TTL
    const stale = await db.all('SELECT id FROM tables WHERE updated_at < ?', [cutoff])
    for (const table of stale) {
      await db.run('DELETE FROM table_players WHERE table_id = ?', [table.id])
      await db.run('DELETE FROM invites WHERE table_id = ?', [table.id])
      await db.run('DELETE FROM table_messages WHERE table_id = ?', [table.id])
      await db.run('DELETE FROM tables WHERE id = ?', [table.id])
    }
  }

  async function tableRow(tableId) {
    const table = await db.first('SELECT * FROM tables WHERE id = ?', [tableId])
    if (!table) throw notFound('That table has closed.')
    return table
  }

  /** The last handful of messages on a table, oldest first. */
  async function chatRows(tableId) {
    const rows = await db.all(
      'SELECT id, login, body, created_at FROM table_messages WHERE table_id = ? ORDER BY created_at DESC LIMIT ?',
      [tableId, CHAT_KEEP],
    )
    return rows.reverse().map((row) => ({ id: row.id, login: row.login, body: row.body, at: row.created_at }))
  }

  async function members(tableId) {
    return db.all(
      `SELECT u.id, u.login, u.chips, tp.seat, tp.updated_at FROM table_players tp
       JOIN users u ON u.id = tp.user_id WHERE tp.table_id = ? ORDER BY tp.seat`,
      [tableId],
    )
  }

  async function saveState(table, state) {
    state.updated = Date.now()
    const encoded = JSON.stringify(state)
    table.state = encoded
    table.updated_at = state.updated
    await db.run('UPDATE tables SET state = ?, updated_at = ? WHERE id = ?', [encoded, state.updated, table.id])
  }

  const engineOf = (table) => ENGINES[table.game] ?? bj

  /**
   * Poker keeps every player's table stack in the table state, so the account
   * row has to follow it after each action. Blackjack moves chips itself when
   * a bet is placed or a round settles.
   */
  async function syncStacks(state) {
    const pairs = []
    for (const [id, seat] of Object.entries(state.seats ?? {})) {
      if (typeof seat.stack !== 'number') continue
      if (id.startsWith('bot:')) continue // the house plays with house chips
      if (seat.left) continue // gone from this table; their account moved on
      pairs.push([id, Math.max(0, Math.round(seat.stack))])
    }
    if (!pairs.length) return
    // One statement for the whole table: a hosted database charges a round trip
    // per query, so writing each seat separately made every hand expensive.
    const cases = pairs.map(() => 'WHEN ? THEN ?').join(' ')
    const marks = pairs.map(() => '?').join(', ')
    const params = []
    for (const [id, chips] of pairs) params.push(id, chips)
    for (const [id] of pairs) params.push(id)
    await db.run(`UPDATE users SET chips = CASE id ${cases} END WHERE id IN (${marks})`, params)
  }

  /** Refreshes a table's display stacks from the account rows between hands. */
  async function syncSeatsFromAccounts(game, state, players) {
    const engine = ENGINES[game]
    if (!engine?.join) return
    for (const player of players) {
      engine.join(state, { id: player.id, login: player.login, chips: player.chips })
    }
  }

  /** Nobody should lose a stake because someone closed the tab mid-hand. */
  async function autoStand(table, state) {
    let guard = 0
    let changed = false
    while (
      state.phase === 'acting' && state.turn &&
      Date.now() - (state.turnAt ?? 0) > 45_000 && guard++ < 20
    ) {
      bj.standAll(state, state.turn)
      changed = true
    }
    if (!changed) return
    if (state.phase === 'dealer') await finishRound(table, state)
    else await saveState(table, state)
  }

  async function joinTable(request, tableId, user) {
    const table = await tableRow(tableId)
    const engine = engineOf(table)
    const already = await db.first('SELECT seat FROM table_players WHERE table_id = ? AND user_id = ?', [tableId, user.id])
    // tableView records presence for a returning player, so no write here.
    if (already) return table
    const seated = await members(tableId)
    if (seated.length >= engine.MAX_SEATS) {
      throw bad(engine.MAX_SEATS === 2 ? 'That table is heads-up and already full.' : 'That table is full.')
    }
    const taken = new Set(seated.map((p) => p.seat))
    let seat = 0
    while (taken.has(seat)) seat++
    const now = Date.now()
    await db.run(
      'INSERT INTO table_players (table_id, user_id, seat, joined_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [tableId, user.id, seat, now, now],
    )
    const state = JSON.parse(table.state)
    if (table.game === 'blackjack') bj.seatOf(state, user.id)
    else engine.join(state, { id: user.id, login: user.login, chips: user.chips })
    await saveState(table, state)
    return table
  }

  async function tableView(request, table, user) {
    const now = Date.now()
    const players = await members(table.id)
    // Polling is every couple of seconds, and a hosted database charges a round
    // trip per write. Refreshing presence five or six times less often is well
    // inside the window that still counts a player as online.
    const mine = players.find((player) => player.id === user.id)
    if (!mine || now - mine.updated_at > PRESENCE_WRITE_MS) {
      await db.run('UPDATE table_players SET updated_at = ? WHERE table_id = ? AND user_id = ?', [now, table.id, user.id])
    }
    const state = JSON.parse(table.state)
    const engine = engineOf(table)

    if (table.game !== 'blackjack') {
      if (state.phase === 'waiting') await syncSeatsFromAccounts(table.game, state, players)
      // The house acts on a short beat, so each poll can move one house chair.
      const moved = Boolean(engine.tick?.(state)) | Boolean(engine.autoAct?.(state))
      if (moved) {
        await saveState(table, state)
        await syncStacks(state)
      }
      const view = engine.publicState(state, user.id)
      const seated = new Map(players.map((player) => [player.id, player]))
      const payload = {
        id: table.id,
        code: table.code,
        game: table.game,
        hostId: table.host_id,
        you: user.id,
        minBet: engine.MIN_BET,
        maxBet: engine.MAX_BET,
        maxSeats: engine.MAX_SEATS,
        chat: await chatRows(table.id),
        ...view,
      }
      payload.players = (view.players ?? players).map((player) => ({
        id: player.id,
        login: player.login,
        seat: player.seat,
        bot: Boolean(player.bot),
        sittingOut: Boolean(player.sittingOut),
        chips: player.stack ?? player.chips ?? 0,
        host: player.id === table.host_id,
        online: Boolean(player.bot) || player.id === user.id || now - (seated.get(player.id)?.updated_at ?? now) < PRESENCE_MS,
      }))
      return payload
    }

    await autoStand(table, state)
    const view = bj.publicState(state)
    const myChips = players.find((p) => p.id === user.id)?.chips ?? 0
    return {
      id: table.id,
      code: table.code,
      game: table.game,
      hostId: table.host_id,
      you: user.id,
      minBet: bj.MIN_BET,
      maxBet: bj.MAX_BET,
      maxSeats: bj.MAX_SEATS,
      maxHands: bj.MAX_HANDS,
      can: bj.options(state, user.id, myChips),
      players: players.map((p) => ({
        id: p.id,
        login: p.login,
        chips: p.chips,
        seat: p.seat,
        online: p.id === user.id || now - p.updated_at < PRESENCE_MS,
        host: p.id === table.host_id,
      })),
      chat: await chatRows(table.id),
      ...view,
    }
  }

  async function createTable(request, body) {
    const user = await requireUser(request)
    const game = String(body.game ?? 'blackjack')
    const engine = ENGINES[game]
    if (!engine) throw bad('That table opens in a later update. Blackjack, hold’em and five-card draw are live.')

    let code = ''
    for (let i = 0; i < 8 && !code; i++) {
      const candidate = Array.from(crypto.getRandomValues(new Uint8Array(5)))
        .map((n) => CODE_ALPHABET[n % CODE_ALPHABET.length])
        .join('')
      const clash = await db.first('SELECT 1 AS yes FROM tables WHERE code = ?', [candidate])
      if (!clash) code = candidate
    }
    const id = crypto.randomUUID()
    const now = Date.now()
    await db.run(
      'INSERT INTO tables (id, code, game, host_id, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, code, game, user.id, JSON.stringify(engine.freshState()), now, now],
    )
    await joinTable(request, id, user)
    const table = await tableRow(id)
    return json(201, { table: await tableView(request, table, user) })
  }

  async function listTables(request) {
    const user = await requireUser(request)
    await pruneTables()
    const mine = await db.all(
      `SELECT t.* FROM tables t JOIN table_players tp ON tp.table_id = t.id
       WHERE tp.user_id = ? ORDER BY t.updated_at DESC`,
      [user.id],
    )
    const friendTables = await db.all(
      `SELECT t.* FROM tables t
       JOIN friends f ON f.friend_id = t.host_id AND f.user_id = ?
       WHERE t.host_id <> ? ORDER BY t.updated_at DESC`,
      [user.id, user.id],
    )
    const shape = async (table) => {
      const players = await members(table.id)
      const host = await db.first('SELECT login FROM users WHERE id = ?', [table.host_id])
      return {
        id: table.id,
        code: table.code,
        game: table.game,
        hostId: table.host_id,
        // The menu names a table by its host, so the name has to be in the list.
        host: host?.login ?? '',
        mine: players.some((p) => p.id === user.id),
        players: players.map((p) => ({ login: p.login, online: Date.now() - p.updated_at < PRESENCE_MS })),
        seats: players.length,
        maxSeats: ENGINES[table.game]?.MAX_SEATS ?? bj.MAX_SEATS,
        open: players.length < (ENGINES[table.game]?.MAX_SEATS ?? bj.MAX_SEATS),
      }
    }
    return json(200, {
      mine: await Promise.all(mine.map(shape)),
      friends: await Promise.all(friendTables.map(shape)),
    })
  }

  async function joinByCode(request, body) {
    const user = await requireUser(request)
    const code = String(body.code ?? '').trim().toUpperCase()
    if (!code) throw bad('Type the table code first.')
    const table = await db.first('SELECT * FROM tables WHERE code = ?', [code])
    if (!table) throw notFound('No table with that code.')
    await joinTable(request, table.id, user)
    return json(200, { table: await tableView(request, table, user) })
  }

  async function getTable(request, tableId) {
    const user = await requireUser(request)
    // The table and this player's seat arrive together, which saves a round trip
    // on the request every seated player makes every two seconds.
    const row = await db.first(
      `SELECT t.*, tp.seat AS my_seat FROM tables t
       LEFT JOIN table_players tp ON tp.table_id = t.id AND tp.user_id = ?
       WHERE t.id = ?`,
      [user.id, tableId],
    )
    if (!row) throw notFound('That table has closed.')
    const { my_seat: seat, ...table } = row
    if (seat === null || seat === undefined) {
      // A first visit takes a seat, so read the dealt state back before painting.
      await joinTable(request, table.id, user)
      return json(200, { table: await tableView(request, await tableRow(table.id), user) })
    }
    return json(200, { table: await tableView(request, table, user) })
  }

  async function leaveTable(request, tableId) {
    const user = await requireUser(request)
    const table = await tableRow(tableId)
    const players = await members(tableId)
    const state = JSON.parse(table.state)
    if (table.game === 'blackjack') {
      bj.dropSeat(state, user.id)
      await db.run('DELETE FROM table_players WHERE table_id = ? AND user_id = ?', [tableId, user.id])
      if (state.phase === 'acting' && state.turn === user.id) {
        state.turn = state.order.find((id) => id !== user.id && state.seats[id] && !state.seats[id].done) ?? null
        if (!state.turn) state.phase = 'dealer'
      }
      if (state.phase === 'dealer') await finishRound(table, state)
    } else {
      await db.run('DELETE FROM table_players WHERE table_id = ? AND user_id = ?', [tableId, user.id])
      engineOf(table).leave?.(state, user.id)
      // Write the leaver's stack while it is still at the table: a fold that
      // ends the hand can hand them back an uncalled bet.
      await syncStacks(state)
      // Mid-hand the seat has to stay, because the pot and the turn order
      // still count it; deleting it crashed the next street and froze the
      // table. A folded leaver is marked so syncStacks stops writing it (they
      // may be winning or losing chips elsewhere); an all-in leaver is still
      // in the hand and is paid at the showdown. The next deal drops both.
      const gone = state.seats[user.id]
      if (gone && (state.phase === 'betting' || state.phase === 'draw')) {
        if (gone.folded) gone.left = true
      } else {
        delete state.seats[user.id]
      }
    }

    const remaining = players.filter((p) => p.id !== user.id)
    if (!remaining.length) {
      await db.run('DELETE FROM tables WHERE id = ?', [tableId])
      await db.run('DELETE FROM invites WHERE table_id = ?', [tableId])
      await db.run('DELETE FROM table_messages WHERE table_id = ?', [tableId])
      return json(200, { closed: true })
    }
    if (table.host_id === user.id) {
      const heir = remaining[0].id
      await db.run('UPDATE tables SET host_id = ? WHERE id = ?', [heir, tableId])
      table.host_id = heir
    }
    await saveState(table, state)
    return json(200, { left: true, hostId: table.host_id })
  }

  /** Pays every seat back its stake (bet, doubles, splits) plus the round's delta. */
  async function finishRound(table, state) {
    bj.settle(state)
    for (const id of state.order) {
      const seat = state.seats[id]
      if (!seat) continue
      await db.run('UPDATE users SET chips = chips + ? WHERE id = ?', [bj.stakeOf(seat) + seat.delta, id])
    }
    await saveState(table, state)
  }

  async function bet(request, tableId, body) {
    const user = await requireUser(request)
    const table = await tableRow(tableId)
    if (table.game !== 'blackjack') throw bad('Poker bets go in when it is your turn, not before the deal.')
    const member = await db.first('SELECT 1 AS yes FROM table_players WHERE table_id = ? AND user_id = ?', [tableId, user.id])
    if (!member) throw bad('Sit at the table first.')
    const state = JSON.parse(table.state)
    bj.placeBet(state, user.id, body.amount, user.chips)
    await saveState(table, state)
    return json(200, { table: await tableView(request, table, user) })
  }

  async function deal(request, tableId) {
    const user = await requireUser(request)
    const table = await tableRow(tableId)
    if (table.host_id !== user.id) throw bad('Only the host deals.')
    const players = await members(tableId)
    const state = JSON.parse(table.state)

    if (table.game !== 'blackjack') {
      const engine = engineOf(table)
      if (state.phase !== 'waiting' && state.phase !== 'showdown') throw bad('Finish this hand first.')
      // Each engine knows how many players it needs; hold'em fills the rest with the house.
      engine.startHand(state, players.map((p) => ({ id: p.id, login: p.login, chips: p.chips })))
      await saveState(table, state)
      await syncStacks(state)
      return json(200, { table: await tableView(request, table, user) })
    }

    const bets = []
    for (const player of players) {
      const seat = state.seats[player.id]
      if (!seat || seat.bet < bj.MIN_BET) continue
      if (player.chips < seat.bet) throw bad(`${player.login} cannot cover that bet.`)
      bets.push({ id: player.id, bet: seat.bet })
    }
    bj.startRound(state, bets)
    for (const entry of bets) await db.run('UPDATE users SET chips = chips - ? WHERE id = ?', [entry.bet, entry.id])
    if (state.phase === 'dealer') await finishRound(table, state)
    await saveState(table, state)
    return json(200, { table: await tableView(request, table, user) })
  }

  /** Hold'em only: skip the next deals until the player says they are back. */
  async function sitOut(request, tableId, body) {
    const user = await requireUser(request)
    const table = await tableRow(tableId)
    if (table.game !== 'holdem') throw bad('Only Hold\u2019em tables have sitting out.')
    const seated = await db.first('SELECT 1 AS yes FROM table_players WHERE table_id = ? AND user_id = ?', [table.id, user.id])
    if (!seated) throw bad('Sit at the table first.')
    const state = JSON.parse(table.state)
    holdem.setAway(state, user.id, Boolean(body.away))
    await saveState(table, state)
    return json(200, { table: await tableView(request, table, user) })
  }

  async function act(request, tableId, body) {
    const user = await requireUser(request)
    const table = await tableRow(tableId)
    const state = JSON.parse(table.state)

    if (table.game !== 'blackjack') {
      const engine = engineOf(table)
      if (state.phase === 'draw') throw bad('The draw is on — choose your discards.')
      engine.act(state, user.id, {
        type: String(body.type ?? body.action ?? ''),
        to: body.to ?? body.amount,
      })
      await saveState(table, state)
      await syncStacks(state)
      return json(200, { table: await tableView(request, table, user) })
    }

    // A double or a split puts another bet's worth on the felt; take it now,
    // the same way the deal takes the opening bet.
    const cost = bj.act(state, user.id, String(body.action ?? ''), user.chips)
    if (cost) await db.run('UPDATE users SET chips = chips - ? WHERE id = ?', [cost, user.id])
    if (state.phase === 'dealer') await finishRound(table, state)
    await saveState(table, state)
    return json(200, { table: await tableView(request, table, user) })
  }

  async function discardCards(request, tableId, body) {
    const user = await requireUser(request)
    const table = await tableRow(tableId)
    if (table.game !== 'draw') throw bad('Only five-card draw has a draw.')
    const state = JSON.parse(table.state)
    drawPoker.discard(state, user.id, body.indices)
    await saveState(table, state)
    await syncStacks(state)
    return json(200, { table: await tableView(request, table, user) })
  }

  // ---- table chat ---------------------------------------------------------

  /** Seated players only, one message at a time, plain text. */
  async function sendChat(request, tableId, body) {
    const user = await requireUser(request)
    const table = await tableRow(tableId)
    const seated = await db.first(
      'SELECT 1 AS yes FROM table_players WHERE table_id = ? AND user_id = ?',
      [table.id, user.id],
    )
    if (!seated) throw bad('Sit at the table before chatting.')

    const message = String(body.body ?? '').replace(/\s+/g, ' ').trim()
    if (!message) throw bad('Type something first.')
    if (message.length > CHAT_MAX) throw bad(`Keep it under ${CHAT_MAX} characters.`)

    const now = Date.now()
    const last = await db.first(
      'SELECT created_at FROM table_messages WHERE table_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1',
      [table.id, user.id],
    )
    if (last && now - last.created_at < CHAT_GAP) {
      throw new HttpError(429, 'One message at a time — give it a second.')
    }

    await db.run(
      'INSERT INTO table_messages (id, table_id, user_id, login, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [crypto.randomUUID(), table.id, user.id, user.login, message, now],
    )
    await db.run('DELETE FROM table_messages WHERE table_id = ? AND created_at < ?', [table.id, now - TABLE_TTL])
    return json(200, { chat: await chatRows(table.id) })
  }

  // ---- invites ------------------------------------------------------------

  async function invite(request, body) {
    const user = await requireUser(request)
    const friend = await findUserByLogin(body.login)
    if (!friend) throw notFound('No player goes by that login.')
    const friends = await db.first('SELECT 1 AS yes FROM friends WHERE user_id = ? AND friend_id = ?', [user.id, friend.id])
    if (!friends) throw bad('You can only invite friends.')
    const table = await tableRow(String(body.tableId ?? ''))
    const member = await db.first('SELECT 1 AS yes FROM table_players WHERE table_id = ? AND user_id = ?', [table.id, user.id])
    if (!member) throw bad('Sit at the table before inviting anyone.')
    await db.run('DELETE FROM invites WHERE table_id = ? AND to_id = ? AND status = ?', [table.id, friend.id, 'open'])
    const id = crypto.randomUUID()
    await db.run(
      'INSERT INTO invites (id, from_id, to_id, table_id, game, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, user.id, friend.id, table.id, table.game, 'open', Date.now()],
    )
    return json(201, { invite: { id, tableId: table.id, code: table.code, to: friend.login } })
  }

  async function answerInvite(request, inviteId, accept) {
    const user = await requireUser(request)
    const row = await db.first('SELECT * FROM invites WHERE id = ? AND to_id = ?', [inviteId, user.id])
    if (!row) throw notFound('That invite is gone.')
    await db.run('UPDATE invites SET status = ? WHERE id = ?', [accept ? 'accepted' : 'declined', row.id])
    if (!accept) return json(200, { status: 'declined' })
    const table = await tableRow(row.table_id)
    await joinTable(request, table.id, user)
    return json(200, { status: 'accepted', table: await tableView(request, table, user) })
  }

  // ---- router -------------------------------------------------------------

  async function route(request) {
    const url = new URL(request.url)
    const method = request.method.toUpperCase()
    const path = url.pathname
    if (!path.startsWith('/api/')) return json(404, { error: 'Not found.' })

    if (method === 'POST' && path === '/api/auth/signup') return signup(request, await readBody(request))
    if (method === 'POST' && path === '/api/auth/login') return login(request, await readBody(request))
    if (method === 'POST' && path === '/api/auth/logout') return logout(request)
    if (method === 'POST' && path === '/api/auth/password') return changePassword(request, await readBody(request))
    if (method === 'POST' && path === '/api/auth/recovery') return newRecoveryCode(request, await readBody(request))
    if (method === 'POST' && path === '/api/auth/reset') return resetPassword(request, await readBody(request))
    if (method === 'POST' && path === '/api/me/first-recovery') return firstRecoveryCode(request)
    if (method === 'POST' && path === '/api/admin/recovery') return adminRecoveryCode(request, await readBody(request))
    if (method === 'GET' && path === '/api/me') return me(request)
    if (method === 'GET' && path === '/api/me/chips') return myChips(request)
    if (method === 'POST' && path === '/api/me/chips') return setChips(request, await readBody(request))
    if (method === 'POST' && path === '/api/me/grant') return grantChips(request, await readBody(request))
    if (method === 'POST' && path === '/api/friends/request') return addFriend(request, await readBody(request))
    if (method === 'POST' && path === '/api/friends/accept') return acceptFriend(request, await readBody(request))
    if (method === 'POST' && path === '/api/friends/remove') return removeFriend(request, await readBody(request))
    if (method === 'GET' && path === '/api/tables') return listTables(request)
    if (method === 'POST' && path === '/api/tables') return createTable(request, await readBody(request))
    if (method === 'POST' && path === '/api/tables/join') return joinByCode(request, await readBody(request))
    if (method === 'POST' && path === '/api/invites') return invite(request, await readBody(request))

    const tableMatch = path.match(/^\/api\/tables\/([A-Za-z0-9-]+)(?:\/([a-z]+))?$/)
    if (tableMatch) {
      const [, tableId, action] = tableMatch
      if (method === 'GET' && !action) return getTable(request, tableId)
      if (method === 'POST' && action === 'leave') return leaveTable(request, tableId)
      if (method === 'POST' && action === 'bet') return bet(request, tableId, await readBody(request))
      if (method === 'POST' && action === 'deal') return deal(request, tableId)
      if (method === 'POST' && action === 'act') return act(request, tableId, await readBody(request))
      if (method === 'POST' && action === 'draw') return discardCards(request, tableId, await readBody(request))
      if (method === 'POST' && action === 'chat') return sendChat(request, tableId, await readBody(request))
      if (method === 'POST' && action === 'away') return sitOut(request, tableId, await readBody(request))
    }

    const inviteMatch = path.match(/^\/api\/invites\/([A-Za-z0-9-]+)\/(accept|decline)$/)
    if (inviteMatch && method === 'POST') return answerInvite(request, inviteMatch[1], inviteMatch[2] === 'accept')

    return json(404, { error: 'Not found.' })
  }

  async function handle(request) {
    try {
      await ready()
      return await route(request)
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      if (status >= 500) console.error('[api]', error)
      if (status >= 500) return json(status, { error: 'Something went wrong at the table.' })
      return json(status, { error: error.message, ...(error.field ? { field: error.field } : {}) })
    }
  }

  return { handle }
}
