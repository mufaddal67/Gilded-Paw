// Daily drops and rewarded-ad grants. Both are tracked per player name, so
// each stack in this browser keeps its own streak and its own ad count.
const STORE = 'gilded-paw.rewards.v1'
const NAME_MAX = 18

/** Day 7 is deliberately the big one: consistency has to pay. */
export const DAILY_REWARDS = [150, 200, 250, 300, 400, 600, 1000]
export const AD_REWARD = 500
export const ADS_PER_DAY = 5

const cleanName = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)

function dayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function shiftDay(from, days) {
  const [y, m, d] = from.split('-').map(Number)
  return dayKey(new Date(y, m - 1, d + days))
}

function gapInDays(from, to) {
  const parse = (key) => {
    const [y, m, d] = key.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((parse(to) - parse(from)) / 86400000)
}

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE) ?? 'null')
    if (parsed && typeof parsed === 'object') return parsed
  } catch {
    /* bad storage starts everyone fresh */
  }
  return {}
}

let store = load()

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(store))
  } catch {
    /* storage can be unavailable */
  }
}

function stateFor(name) {
  const raw = store[cleanName(name) || 'Guest'] ?? {}
  const number = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : fallback)
  return {
    streak: number(raw.streak),
    lastClaim: typeof raw.lastClaim === 'string' ? raw.lastClaim : '',
    adsDay: typeof raw.adsDay === 'string' ? raw.adsDay : '',
    adsUsed: number(raw.adsUsed),
  }
}

function saveState(name, next) {
  store[cleanName(name) || 'Guest'] = next
  save()
}

/**
 * The daily calendar as it stands for this player right now.
 * `claimedDays` is how many squares of the current seven-day card are ticked.
 */
export function dailyFor(name, now = new Date()) {
  const state = stateFor(name)
  const today = dayKey(now)
  const claimedToday = state.lastClaim === today
  const continuing = state.lastClaim === shiftDay(today, -1)

  let streak
  if (claimedToday) streak = Math.max(1, state.streak)
  else if (continuing) streak = Math.max(1, state.streak) + 1
  else streak = 1

  const day = ((streak - 1) % DAILY_REWARDS.length) + 1
  return {
    canClaim: !claimedToday,
    claimedToday,
    streak,
    day,
    reward: DAILY_REWARDS[day - 1],
    rewards: DAILY_REWARDS,
    claimedDays: claimedToday ? day : day - 1,
    lapsed: !claimedToday && !!state.lastClaim && gapInDays(state.lastClaim, today) > 1,
  }
}

/** Claims today's drop. Returns null if it was already taken. */
export function claimDaily(name, now = new Date()) {
  const view = dailyFor(name, now)
  if (!view.canClaim) return null
  saveState(name, { ...stateFor(name), streak: view.streak, lastClaim: dayKey(now) })
  return { amount: view.reward, day: view.day, streak: view.streak }
}

export function adsFor(name, now = new Date()) {
  const state = stateFor(name)
  const used = state.adsDay === dayKey(now) ? Math.min(state.adsUsed, ADS_PER_DAY) : 0
  return { used, left: ADS_PER_DAY - used, limit: ADS_PER_DAY, reward: AD_REWARD }
}

/** Counts one watched ad and returns its payout, or null at the daily cap. */
export function grantAdReward(name, now = new Date()) {
  const state = stateFor(name)
  const today = dayKey(now)
  const used = state.adsDay === today ? state.adsUsed : 0
  if (used >= ADS_PER_DAY) return null
  saveState(name, { ...state, adsDay: today, adsUsed: used + 1 })
  return AD_REWARD
}
