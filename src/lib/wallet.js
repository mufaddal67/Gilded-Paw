// Play-money chips, kept per named player in this browser. No sign-in: a
// name is enough to get your own stack back the next time you sit down.
const STORE = 'gilded-paw.players.v1'
const LEGACY = 'gilded-paw.wallet.v1'
const STARTING_CHIPS = 1000
const TOP_UP = 500
const DEFAULT_NAME = 'Guest'
const NAME_MAX = 18

function cleanName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
}

function readLegacyChips() {
  try {
    const value = Number.parseInt(localStorage.getItem(LEGACY) ?? '', 10)
    if (Number.isFinite(value) && value >= 0) return value
  } catch {
    /* storage can be unavailable */
  }
  return null
}

function freshStore() {
  return {
    active: DEFAULT_NAME,
    players: { [DEFAULT_NAME]: { chips: readLegacyChips() ?? STARTING_CHIPS } },
  }
}

function load() {
  try {
    const raw = localStorage.getItem(STORE)
    if (raw) {
      const parsed = JSON.parse(raw)
      const players = parsed?.players
      if (players && typeof players === 'object') {
        const cleaned = {}
        for (const [name, info] of Object.entries(players)) {
          const key = cleanName(name)
          const chips = Number(info?.chips)
          if (!key) continue
          cleaned[key] = {
            chips: Number.isFinite(chips) && chips >= 0 ? Math.round(chips) : STARTING_CHIPS,
          }
        }
        const names = Object.keys(cleaned)
        if (names.length) {
          const active = cleanName(parsed.active)
          return { active: cleaned[active] ? active : names[0], players: cleaned }
        }
      }
    }
  } catch {
    /* bad storage falls back to a fresh cage */
  }
  return freshStore()
}

let store = load()
const listeners = new Set()
let syncing = false

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(store))
  } catch {
    /* ignore */
  }
}

function emit() {
  for (const listener of listeners) listener(wallet.balance)
}

export const wallet = {
  get balance() {
    return store.players[store.active]?.chips ?? 0
  },
  get name() {
    return store.active
  },
  set(value) {
    const player = store.players[store.active]
    if (!player) return
    player.chips = Math.max(0, Math.round(Number(value) || 0))
    save()
    syncing = false
    emit()
  },
  /** Write a balance that came from the server: updates storage and the
   *  header without scheduling a push back up. */
  sync(value) {
    const player = store.players[store.active]
    if (!player) return
    player.chips = Math.max(0, Math.round(Number(value) || 0))
    save()
    syncing = true
    emit()
    syncing = false
  },
  /** True while the last emit came from a server sync (no push needed). */
  get syncing() {
    return syncing
  },
  /** Switch the active offline player to the signed-in account and seed it
   *  with the server's chip count, so offline and online share one pool. */
  signIn(login, chips) {
    const clean = cleanName(login)
    if (!clean) return
    if (!store.players[clean]) store.players[clean] = { chips: STARTING_CHIPS }
    store.players[clean].chips = Math.max(0, Math.round(Number(chips) || 0))
    store.active = clean
    save()
    syncing = true
    emit()
    syncing = false
  },
  add(amount) {
    this.set(this.balance + amount)
  },
  /** Returns false when the player cannot afford it. */
  take(amount) {
    if (amount > this.balance) return false
    this.set(this.balance - amount)
    return true
  },
  topUp() {
    this.set(this.balance + TOP_UP)
    return TOP_UP
  },
  reset() {
    this.set(STARTING_CHIPS)
  },
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  names() {
    return Object.keys(store.players).sort((a, b) => a.localeCompare(b))
  },
  chipsFor(name) {
    return store.players[cleanName(name)]?.chips ?? null
  },
  /** Switches to an existing player, or deals a new one in with 1,000. */
  switchTo(name) {
    const clean = cleanName(name)
    if (!clean) return false
    if (!store.players[clean]) store.players[clean] = { chips: STARTING_CHIPS }
    if (store.active === clean) return false
    store.active = clean
    save()
    emit()
    return true
  },
}

export { STARTING_CHIPS, TOP_UP }
