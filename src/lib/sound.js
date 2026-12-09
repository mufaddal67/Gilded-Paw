// Table sounds, synthesized on the spot so the room works offline and ships
// no audio files: a card flick, clay chips knocking, and a short brass win.
const STORE = 'gilded-paw.sound.v1'

let ctx = null
let noise = null
let muted = readMuted()

function readMuted() {
  try {
    return localStorage.getItem(STORE) === 'off'
  } catch {
    return false
  }
}

function writeMuted() {
  try {
    localStorage.setItem(STORE, muted ? 'off' : 'on')
  } catch {
    /* storage can be unavailable */
  }
}

function ensure() {
  if (ctx) return ctx
  const AudioCtor = window.AudioContext || window.webkitAudioContext
  if (!AudioCtor) return null
  try {
    ctx = new AudioCtor()
  } catch {
    return null
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.35))
  noise = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < length; i++) {
    const fade = 1 - i / length
    data[i] = (Math.random() * 2 - 1) * fade * fade
  }
  return ctx
}

function wake(ac) {
  if (ac.state === 'suspended') ac.resume().catch(() => {})
}

function envelope(gain, at, peak, attack, decay) {
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
}

function burst(ac, at, {
  peak = 0.09, decay = 0.08, type = 'bandpass', frequency = 2200, q = 0.8, rate = 1,
} = {}) {
  const src = ac.createBufferSource()
  src.buffer = noise
  src.playbackRate.value = rate
  const filter = ac.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  filter.Q.value = q
  const gain = ac.createGain()
  envelope(gain, at, peak, 0.003, decay)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(ac.destination)
  src.start(at)
  src.stop(at + decay + 0.06)
}

export const sound = {
  get muted() {
    return muted
  },

  setMuted(value) {
    muted = !!value
    writeMuted()
  },

  toggle() {
    this.setMuted(!muted)
    if (!muted) {
      this.unlock()
      this.chip()
    }
    return muted
  },

  unlock() {
    const ac = ensure()
    if (ac) wake(ac)
  },

  /** A card leaving the deck: a short, slightly different flick each time. */
  flip(delay = 0) {
    if (muted) return
    const ac = ensure()
    if (!ac || !noise) return
    wake(ac)
    const at = ac.currentTime + Math.max(0, Number(delay) || 0) / 1000 + 0.01
    burst(ac, at, {
      peak: 0.085 + Math.random() * 0.03,
      decay: 0.075,
      frequency: 1700 + Math.random() * 1300,
      q: 0.9,
      rate: 0.9 + Math.random() * 0.4,
    })
    if (Math.random() < 0.55) {
      burst(ac, at + 0.045, { peak: 0.025, decay: 0.05, frequency: 900, type: 'highpass' })
    }
  },

  /**
   * A card dragged across the felt: a longer, softer hiss that rises as the
   * paper bites, catches twice on the nap, then trails off.
   */
  scrape(delay = 0) {
    if (muted) return
    const ac = ensure()
    if (!ac || !noise) return
    wake(ac)
    const at = ac.currentTime + Math.max(0, Number(delay) || 0) / 1000 + 0.01
    const src = ac.createBufferSource()
    src.buffer = noise
    src.playbackRate.value = 0.72 + Math.random() * 0.2
    const filter = ac.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.15
    filter.frequency.setValueAtTime(820 + Math.random() * 160, at)
    filter.frequency.linearRampToValueAtTime(2400, at + 0.2)
    filter.frequency.exponentialRampToValueAtTime(1450, at + 0.34)
    const gain = ac.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.015, at + 0.03)
    // Two little catches, so it reads as friction rather than one clean swipe.
    gain.gain.exponentialRampToValueAtTime(0.028, at + 0.13)
    gain.gain.exponentialRampToValueAtTime(0.042, at + 0.21)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.36)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(ac.destination)
    src.start(at)
    src.stop(at + 0.42)
  },

  /** Clay on clay, when the chips hit the felt. */
  chip() {
    if (muted) return
    const ac = ensure()
    if (!ac) return
    wake(ac)
    const start = ac.currentTime + 0.005
    for (let i = 0; i < 3; i++) {
      const at = start + i * 0.026
      const osc = ac.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(2100 + Math.random() * 900, at)
      const gain = ac.createGain()
      envelope(gain, at, 0.022, 0.002, 0.045)
      osc.connect(gain)
      gain.connect(ac.destination)
      osc.start(at)
      osc.stop(at + 0.08)
    }
  },

  /**
   * Two soft bells, a fifth apart, when the table turns to you. Short on
   * purpose: it has to cut through a room without sounding like a win.
   */
  turn() {
    if (muted) return
    const ac = ensure()
    if (!ac) return
    wake(ac)
    const start = ac.currentTime + 0.01
    for (const [i, freq] of [783.99, 1174.66].entries()) {
      const at = start + i * 0.16
      const gain = ac.createGain()
      envelope(gain, at, 0.055, 0.008, 0.42)
      gain.connect(ac.destination)
      for (const [k, shape] of ['triangle', 'sine'].entries()) {
        const osc = ac.createOscillator()
        osc.type = shape
        osc.frequency.setValueAtTime(freq * (k ? 2 : 1), at)
        const voice = ac.createGain()
        voice.gain.value = k ? 0.18 : 1
        osc.connect(voice)
        voice.connect(gain)
        osc.start(at)
        osc.stop(at + 0.55)
      }
    }
  },

  /** Short brass flourish for a winning hand. */
  win() {
    if (muted) return
    const ac = ensure()
    if (!ac || !noise) return
    wake(ac)
    const first = ac.currentTime + 0.02
    for (const [i, freq] of [523.25, 659.25, 783.99, 1046.5].entries()) {
      const at = first + i * 0.08
      const gain = ac.createGain()
      envelope(gain, at, 0.05, 0.012, 0.5)
      const filter = ac.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(1200, at)
      filter.frequency.linearRampToValueAtTime(5200, at + 0.06)
      filter.frequency.exponentialRampToValueAtTime(1600, at + 0.45)
      filter.connect(gain)
      gain.connect(ac.destination)
      for (const [k, shape] of ['sawtooth', 'triangle'].entries()) {
        const osc = ac.createOscillator()
        osc.type = shape
        osc.frequency.setValueAtTime(freq * (k ? 1.004 : 1), at)
        const voice = ac.createGain()
        voice.gain.value = k ? 0.5 : 1
        osc.connect(voice)
        voice.connect(filter)
        osc.start(at)
        osc.stop(at + 0.6)
      }
    }
    burst(ac, first, { peak: 0.06, decay: 0.22, type: 'highpass', frequency: 2600, q: 0.6, rate: 1.4 })
  },
}
