import { fmt } from './dom.js'

/** The panel a table shows when the stack cannot cover its smallest bet. */
export function brokePanelHTML({ balance, minimum, retry = true }) {
  return `<div class="panel broke-screen">
    <p class="kicker">Short stack</p>
    <h2>You need ${fmt(minimum)} chips to sit in</h2>
    <p class="muted">You have ${fmt(balance)}. The cage has your daily drop, a rewarded ad and a house tick if it comes to that.</p>
    <div class="broke-actions">
      <button class="btn gold" data-cage>Open the chip cage</button>
      ${retry ? '<button class="btn ghost" data-retry>Try the table again</button>' : ''}
      <button class="btn ghost" data-leave>Leave table</button>
    </div>
  </div>`
}

export function wireBroke(root, ctx) {
  root.querySelector('[data-cage]')?.addEventListener('click', () => ctx.openCage())
  root.querySelector('[data-leave]')?.addEventListener('click', () => ctx.navigate('lobby'))
}
