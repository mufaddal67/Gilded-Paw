// Players this browser has muted in table chat. Kept per browser, by login,
// lower-cased: a mute is the listener's choice, so it needs no server and
// the muted player is not told.
const STORE = 'gilded-paw.muted.v1'

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE) ?? '[]')
    if (Array.isArray(parsed)) return new Set(parsed.filter((v) => typeof v === 'string'))
  } catch {
    /* bad storage mutes nobody */
  }
  return new Set()
}

let muted = load()

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify([...muted]))
  } catch {
    /* storage can be unavailable; the mute still lasts this visit */
  }
}

const key = (login) => String(login ?? '').trim().toLowerCase()

export const mutes = {
  has: (login) => muted.has(key(login)),
  list: () => [...muted],
  mute(login) {
    if (!key(login)) return
    muted.add(key(login))
    save()
  },
  unmute(login) {
    muted.delete(key(login))
    save()
  },
}
