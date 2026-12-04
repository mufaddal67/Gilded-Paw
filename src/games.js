import { mountBlackjack } from './ui/blackjack.js'
import { mountHoldem } from './ui/holdem.js'
import { mountDraw } from './ui/draw.js'

/**
 * The room's table list. Adding a game is one screen module plus one entry
 * here: the header nav, the lobby cards and the router all read this array.
 * See ARCHITECTURE.md for the screen contract.
 */
export const GAMES = [
  {
    id: 'blackjack',
    nav: 'Blackjack',
    title: 'Blackjack',
    tag: 'Table 1 · Six-deck shoe',
    blurb: 'Take on the house cat. Splits, doubles and insurance, with a basic-strategy readout on every hand.',
    stat: '3:2 naturals · dealer stands on 17',
    art: 'blackjack',
    mount: mountBlackjack,
  },
  {
    id: 'holdem',
    nav: "Hold'em",
    title: "Texas Hold'em",
    tag: 'Table 3 · No-limit',
    blurb: 'Three-handed against Baroness Vega and Otto Otter. Real blinds, real side pots, no rake.',
    stat: 'Blinds 10 / 20 · 1,000 buy-in',
    art: 'holdem',
    mount: mountHoldem,
  },
  {
    id: 'draw',
    nav: 'Draw',
    title: 'Five-Card Draw',
    tag: 'Table 5 · Single draw',
    blurb: 'Ante up against Rusty Fox, trade your junk, then bet it like you meant it.',
    stat: 'Ante 20 · one draw · two streets',
    art: 'draw',
    mount: mountDraw,
  },
]
