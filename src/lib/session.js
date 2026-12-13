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
  /** True for an account made before recovery codes: it gets a one-time pop-up. */
  needsRecoveryCode: false,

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
    this.needsRecoveryCode = false
    this.emit()
  },

  apply(data) {
    this.user = data.user ?? null
    this.friends = data.friends ?? []
    this.incoming = data.incoming ?? []
    this.outgoing = data.outgoing ?? []
    this.invites = data.invites ?? []
    this.sent = data.sent ?? []
    this.needsRecoveryCode = Boolean(data.needsRecoveryCode)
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

  /** Returns the account's first recovery code, to show the player once. */
  async signup(login, password) {
    const data = await api('/api/auth/signup', { method: 'POST', body: { login, password } })
    this.apply(data)
    return data.recoveryCode ?? null
  },

  /** Signs in with a recovery code and a new password; returns the replacement code. */
  async resetPassword(login, code, password) {
    const data = await api('/api/auth/reset', { method: 'POST', body: { login, code, password } })
    await this.refresh()
    return data.recoveryCode ?? null
  },

  /** Other devices are signed out; this one keeps a fresh session. */
  async changePassword(current, password) {
    await api('/api/auth/password', { method: 'POST', body: { current, password } })
  },

  /** Claims the one-time code for an older account; null if another tab got it first. */
  async claimFirstRecoveryCode() {
    this.needsRecoveryCode = false
    try {
      const data = await api('/api/me/first-recovery', { method: 'POST' })
      return data.recoveryCode
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) return null
      // Offline or a server hiccup: try again on the next refresh.
      this.needsRecoveryCode = true
      throw error
    }
  },

  async newRecoveryCode(current) {
    const data = await api('/api/auth/recovery', { method: 'POST', body: { current } })
    return data.recoveryCode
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
