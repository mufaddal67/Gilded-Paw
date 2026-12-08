// The signed-in player's online identity: account, friends, invites. Kept in
// one store so the header, the friends menu and the online room agree.
import { api, ApiError } from './api.js'

const listeners = new Set()

export const session = {
  user: null,
  friends: [],
  incoming: [],
  outgoing: [],
  invites: [],
  sent: [],
  ready: false,
  offline: false,

  get signedIn() {
    return Boolean(this.user)
  },

  get chips() {
    return this.user?.chips ?? 0
  },

  emit() {
    for (const listener of listeners) listener(this)
  },

  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  clear() {
    this.user = null
    this.friends = []
    this.incoming = []
    this.outgoing = []
    this.invites = []
    this.sent = []
    this.emit()
  },

  apply(data) {
    this.user = data.user ?? null
    this.friends = data.friends ?? []
    this.incoming = data.incoming ?? []
    this.outgoing = data.outgoing ?? []
    this.invites = data.invites ?? []
    this.sent = data.sent ?? []
    this.offline = false
    this.ready = true
    this.emit()
  },

  async refresh() {
    try {
      this.apply(await api('/api/me'))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        this.user = null
        this.friends = []
        this.incoming = []
        this.outgoing = []
        this.invites = []
        this.sent = []
        this.offline = false
      } else {
        this.offline = true
      }
      this.ready = true
      this.emit()
    }
    return this.user
  },

  async signup(login, password) {
    this.apply(await api('/api/auth/signup', { method: 'POST', body: { login, password } }))
  },

  async login(login, password) {
    await api('/api/auth/login', { method: 'POST', body: { login, password } })
    await this.refresh()
  },

  async logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } finally {
      this.clear()
    }
  },

  /** Re-reads the player's own rows (chips change at the table). */
  async touchChips() {
    if (!this.user) return
    try {
      const data = await api('/api/me/chips')
      this.user = data.user
      this.invites = data.invites ?? this.invites
      this.emit()
    } catch {
      /* the table poll will catch up */
    }
  },

  startPolling(intervalMs = 12_000) {
    const timer = setInterval(() => this.refresh(), intervalMs)
    return () => clearInterval(timer)
  },
}
