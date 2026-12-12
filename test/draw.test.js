import { describe, expect, test } from 'bun:test'
import * as draw from '../server/draw.js'
import { cards, deckOf, chipsInPlay } from './helpers.js'

const two = (a = 1000, b = 1000) => [
  { id: 'a', login: 'A', chips: a },
  { id: 'b', login: 'B', chips: b },
]

function deal(a, b, state = draw.freshState()) {
  draw.startHand(state, two(a, b))
  return state
}

const act = (state, type, to) => draw.act(state, state.turn, { type, to })

describe('dealing', () => {
  test('both players ante, get five cards, and the player after the dealer bets first', () => {
    const state = deal()
    expect(state.order).toEqual(['a', 'b'])
    expect(state.seats.a.cards).toHaveLength(5)
    expect(state.seats.b.cards).toHaveLength(5)
    expect(state.seats.a.stack).toBe(1000 - draw.ANTE)
    expect(state.turn).toBe('b')
  })

  test('the dealer alternates each hand', () => {
    const state = deal()
    act(state, 'fold')
    draw.startHand(state, two())
    expect(state.order).toEqual(['b', 'a'])
    expect(state.turn).toBe('a')
  })

  test('needs exactly two players who can cover the ante', () => {
    expect(() => draw.startHand(draw.freshState(), two().slice(0, 1))).toThrow(/two players/)
    expect(() => draw.startHand(draw.freshState(), two(1000, 15))).toThrow(/needs at least 20/)
  })
})

describe('the hand', () => {
  test('check, check, draw, check, check reaches a showdown the better hand wins', () => {
    const state = deal()
    state.seats.a.cards = cards('As Ad Kc 7h 2s')
    state.seats.b.cards = cards('Qs Qd Jc 8h 3s')
    state.deck = deckOf('4c 5c 6c 9d Th')
    act(state, 'check') // b
    act(state, 'check') // a
    expect(state.phase).toBe('draw')
    draw.discard(state, 'b', [3, 4]) // b throws the 8 and 3
    expect(state.phase).toBe('draw')
    draw.discard(state, 'a', []) // a stands pat
    expect(state.seats.b.cards).toEqual(cards('Qs Qd Jc 4c 5c'))
    expect(state.phase).toBe('betting')
    expect(state.street).toBe(2)
    expect(state.turn).toBe('b')
    act(state, 'check')
    act(state, 'check')
    expect(state.phase).toBe('showdown')
    expect(state.result.winners.map((w) => w.id)).toEqual(['a'])
    expect(state.seats.a.stack).toBe(1020)
    expect(state.seats.b.stack).toBe(980)
  })

  test('a raise from the second player hands the turn back to the first', () => {
    const state = deal()
    act(state, 'raise', 40) // b bets
    expect(state.turn).toBe('a')
    act(state, 'raise', 120) // a raises
    expect(state.turn).toBe('b')
    act(state, 'call')
    expect(state.phase).toBe('draw')
  })

  test('a fold pays the pot to the other player at once', () => {
    const state = deal()
    act(state, 'raise', 60)
    act(state, 'fold')
    expect(state.phase).toBe('showdown')
    expect(state.result.type).toBe('fold')
    expect(state.seats.b.stack).toBe(1020)
    expect(state.seats.a.stack).toBe(980)
  })

  test('a bet bigger than the other stack gives back what could not be called', () => {
    const state = deal(200, 1000)
    state.seats.a.cards = cards('2c 3d 5h 7s 9c')
    state.seats.b.cards = cards('Ac Ad Ah As Kc')
    act(state, 'raise', 500) // b bets 500, a can only call 180 more
    act(state, 'call') // a all-in
    expect(state.phase).toBe('draw')
    draw.discard(state, 'b', [])
    draw.discard(state, 'a', [])
    expect(state.phase).toBe('showdown')
    expect(state.seats.b.stack).toBe(1200)
    expect(state.seats.a.stack).toBe(0)
  })

  test('discards are checked: duplicates and out-of-range indices are dropped', () => {
    const state = deal()
    act(state, 'check')
    act(state, 'check')
    const keep = state.seats.b.cards.slice(1)
    draw.discard(state, 'b', [0, 0, 9, -1, 'x'])
    expect(state.seats.b.discardCount).toBe(1)
    expect(state.seats.b.cards.slice(0, 4)).toEqual(keep)
    expect(() => draw.discard(state, 'b', [])).toThrow('You already drew.')
  })

  test("the other player's discards stay hidden until the draw closes", () => {
    const state = deal()
    act(state, 'check')
    act(state, 'check')
    draw.discard(state, 'b', [0, 1, 2])
    const view = draw.publicState(state, 'a').poker
    expect(view.seats.b.cards).toHaveLength(0)
    expect(view.seats.b.discardCount).toBe(0)
    expect(view.seats.b.drawSubmitted).toBe(true)
    expect(view.drawPending).toEqual(['a'])
  })

  test('the clock stands an idle player pat in the draw', () => {
    const state = deal()
    act(state, 'check')
    act(state, 'check')
    state.turnAt = Date.now() - draw.TIMEOUT_MS - 1
    expect(draw.autoAct(state)).toBe(true)
    expect(state.phase).toBe('betting')
    expect(state.street).toBe(2)
  })
})

describe('stalls', () => {
  test('a player whose ante is their whole stack still gets a hand', () => {
    const state = deal(1000, draw.ANTE) // b is all in after the ante
    let steps = 0
    while (state.phase !== 'showdown' && steps++ < 10) {
      if (state.phase === 'draw') for (const id of state.draw.pending.slice()) draw.discard(state, id, [])
      else act(state, 'check')
    }
    expect(state.phase).toBe('showdown')
    expect(chipsInPlay(state)).toBe(1000 + draw.ANTE)
  })

  test('leaving during the draw ends the hand for the player who stayed', () => {
    const state = deal()
    act(state, 'check')
    act(state, 'check')
    draw.leave(state, 'a')
    if (state.phase === 'draw') draw.discard(state, 'b', [])
    expect(state.phase).toBe('showdown')
    expect(state.result.winners.map((w) => w.id)).toEqual(['b'])
    expect(state.seats.b.stack).toBe(1020)
  })

  test('leaving out of turn ends the hand', () => {
    const state = deal()
    draw.leave(state, 'a') // b is on turn
    expect(state.phase).toBe('showdown')
    expect(state.seats.b.stack).toBe(1020)
  })
})

describe('many random hands', () => {
  test('never stalls and never creates or loses a chip', () => {
    const state = draw.freshState()
    const players = two(600, 300)
    for (let handNo = 0; handNo < 400; handNo++) {
      for (const p of players) if (p.chips < draw.ANTE) p.chips = 600
      draw.startHand(state, players)
      const before = chipsInPlay(state)
      let steps = 0
      while (state.phase !== 'showdown') {
        expect(++steps).toBeLessThan(60)
        if (state.phase === 'draw') {
          const id = state.draw.pending[0]
          draw.discard(state, id, [0, 1, 2, 3, 4].filter(() => Math.random() < 0.4))
          continue
        }
        const legal = draw.legalActions(state, state.turn)
        expect(legal).not.toBeNull()
        const roll = Math.random()
        if (roll < 0.1) act(state, 'fold')
        else if (roll < 0.35 && legal.canRaise) act(state, 'raise', legal.minRaiseTo + Math.floor(Math.random() * 200))
        else act(state, 'call')
      }
      expect(chipsInPlay(state)).toBe(before)
      for (const p of players) p.chips = state.seats[p.id].stack
    }
  })
})
