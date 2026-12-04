// A stand-in "rewarded ad" for the browser build. The native app replaces it
// with a real AdMob reward video through src/lib/ads.js; the cage calls the
// same two functions either way, so nothing else changes.
const SECONDS = 5

export function showAdBreak({ reward = 0 } = {}) {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    host.className = 'adbreak'
    host.setAttribute('role', 'dialog')
    host.setAttribute('aria-modal', 'true')
    host.setAttribute('aria-label', 'Sponsored break')
    host.innerHTML = `
      <div class="adbreak-card">
        <p class="adbreak-tag">Sponsored · keeps the lamp lit</p>
        <div class="adbreak-art" aria-hidden="true">✦</div>
        <h2>Vesper's Gin</h2>
        <p class="adbreak-copy">Smooth as a soft seventeen. The cat drinks it on the rocks, naturally.</p>
        <div class="adbreak-progress"><i data-bar></i></div>
        <p class="adbreak-count" data-count>Reward in ${SECONDS}s</p>
        <button class="btn ghost adbreak-skip" data-close>No thanks</button>
        <button class="btn gold hidden" data-collect>Collect ${Number(reward).toLocaleString('en-US')} chips</button>
      </div>`

    const bar = host.querySelector('[data-bar]')
    const count = host.querySelector('[data-count]')
    const collect = host.querySelector('[data-collect]')
    let left = SECONDS
    let timer = null

    const finish = (earned) => {
      window.clearInterval(timer)
      host.remove()
      document.removeEventListener('keydown', onKey)
      resolve(earned)
    }

    const onKey = (event) => {
      if (event.key === 'Escape') finish(false)
    }

    timer = window.setInterval(() => {
      left -= 1
      if (bar) bar.style.width = `${((SECONDS - left) / SECONDS) * 100}%`
      if (left > 0) {
        if (count) count.textContent = `Reward in ${left}s`
        return
      }
      window.clearInterval(timer)
      if (count) count.textContent = 'Reward ready'
      collect?.classList.remove('hidden')
      collect?.focus()
    }, 1000)

    host.querySelector('[data-close]')?.addEventListener('click', () => finish(false))
    collect?.addEventListener('click', () => finish(true))
    document.addEventListener('keydown', onKey)
    document.body.append(host)
    host.querySelector('[data-close]')?.focus()
  })
}
