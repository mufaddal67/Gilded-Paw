import { sound } from '../lib/sound.js'

const COLORS = ['#e7c374', '#f4d79a', '#e0695f', '#6fd6a4', '#f7eeda', '#b98a3c']
let live = null

/** Confetti and a small brass flourish when the player takes a hand. */
export function celebrateWin() {
  sound.win()
  if (typeof window === 'undefined') return

  live?.remove()
  const width = window.innerWidth
  const height = window.innerHeight
  const canvas = document.createElement('canvas')
  canvas.className = 'confetti'
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.floor(width * dpr)
  canvas.height = Math.floor(height * dpr)
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  document.body.append(canvas)
  live = canvas

  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.scale(dpr, dpr)

  const pieces = []
  const emitters = [
    { x: width * 0.16, y: height * 0.66 },
    { x: width * 0.84, y: height * 0.66 },
    { x: width * 0.5, y: height * 0.22 },
  ]
  for (let i = 0; i < 110; i++) {
    const emitter = emitters[i % emitters.length]
    const spread = i % 3 === 2 ? 1.9 : 0.9
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread
    const speed = 6 + Math.random() * 9
    pieces.push({
      x: emitter.x,
      y: emitter.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      w: 5 + Math.random() * 7,
      h: 8 + Math.random() * 10,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.35,
      color: COLORS[i % COLORS.length],
      life: 0,
      ttl: 115 + Math.random() * 70,
      round: Math.random() < 0.3,
    })
  }

  let frame = 0
  const tick = () => {
    frame += 1
    ctx.clearRect(0, 0, width, height)
    let alive = 0
    for (const piece of pieces) {
      piece.vy += 0.16
      piece.vx *= 0.995
      piece.vx += Math.sin((frame + piece.x) * 0.01) * 0.02
      piece.x += piece.vx
      piece.y += piece.vy
      piece.rot += piece.spin
      piece.life += 1
      const alpha = Math.min(1, (piece.ttl - piece.life) / 40)
      if (alpha <= 0) continue
      alive += 1
      ctx.save()
      ctx.globalAlpha = Math.max(0, alpha)
      ctx.translate(piece.x, piece.y)
      ctx.rotate(piece.rot)
      ctx.fillStyle = piece.color
      if (piece.round) {
        ctx.beginPath()
        ctx.arc(0, 0, piece.w / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h)
      }
      ctx.restore()
    }
    if (alive > 0 && frame < 200) {
      requestAnimationFrame(tick)
    } else {
      canvas.remove()
      if (live === canvas) live = null
    }
  }
  requestAnimationFrame(tick)
}
