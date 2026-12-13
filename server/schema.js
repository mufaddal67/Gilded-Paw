// The online room's tables. Plain SQL so the same statements run on D1 in
// production and on bun:sqlite for local development.
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    login TEXT NOT NULL,
    login_lower TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    chips INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS friend_requests (
    from_id TEXT NOT NULL,
    to_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (from_id, to_id)
  )`,
  `CREATE TABLE IF NOT EXISTS friends (
    user_id TEXT NOT NULL,
    friend_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, friend_id)
  )`,
  `CREATE TABLE IF NOT EXISTS tables (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    game TEXT NOT NULL,
    host_id TEXT NOT NULL,
    state TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS table_players (
    table_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    seat INTEGER NOT NULL,
    joined_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (table_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS invites (
    id TEXT PRIMARY KEY,
    from_id TEXT NOT NULL,
    to_id TEXT NOT NULL,
    table_id TEXT NOT NULL,
    game TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS invites_to ON invites (to_id, status)`,
  `CREATE TABLE IF NOT EXISTS table_messages (
    id TEXT PRIMARY KEY,
    table_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    login TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS table_messages_table ON table_messages (table_id, created_at)`,
  // One live recovery code per player, stored as a SHA-256 of the code. Its
  // own table rather than a users column, because SQLite has no
  // ADD COLUMN IF NOT EXISTS and the schema must stay rerunnable.
  `CREATE TABLE IF NOT EXISTS recovery_codes (
    user_id TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // How much a player's balance has risen from browser-reported (offline)
  // play in the current hour; see OFFLINE_GAIN_PER_HOUR in app.js.
  `CREATE TABLE IF NOT EXISTS chip_allowance (
    user_id TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    gained INTEGER NOT NULL
  )`,
  // One row per account opened, by hashed network address, kept a day; see
  // SIGNUPS_PER_DAY in app.js.
  `CREATE TABLE IF NOT EXISTS signups (
    ip_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS signups_ip ON signups (ip_hash, created_at)`,
]

// One promise per adapter: a process that talks to two databases (the test
// harness does, a serverless instance normally does not) must not let the first
// one's schema stand in for the second's.
const ready = new WeakMap()

/** Runs the schema once per database; every statement is idempotent. */
export function ensureSchema(db) {
  let promise = ready.get(db)
  if (!promise) {
    promise = (async () => {
      for (const sql of STATEMENTS) await db.run(sql)
    })().catch((error) => {
      ready.delete(db)
      throw error
    })
    ready.set(db, promise)
  }
  return promise
}
