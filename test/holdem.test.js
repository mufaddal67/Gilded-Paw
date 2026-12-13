import { describe, expect, test } from 'bun:test'
import * as holdem from '../server/holdem.js'
import { cards, deckOf, chipsInPlay } from './helpers.js'

const FIVE = ['a', 'b', 'c', 'd', 'e']
const players = (chips = {}) =>
  FIVE.map((id) => ({ id, login: id.toUpperCase(), chips: chips[id] ?? 1000 }))

/** Five friends, so no house chair is dealt in and every move is ours. */
function deal(chips, state = holdem.freshState()) {
  holdem.startHand(state, players(chips))
  return state
}

/** Gives each seat the named hole cards and stacks the board. */
function rig(state, holes, board) {
  for (const [id, text] of Object.entries(holes)) state.seats[id].cards = cards(text)
  state.deck = deckOf(board)
}

const act = (state, type, to) => holdem.act(state, state.turn, { type, to })

describe('dealing', () => {
  test('the button posts nothing, the next two chairs post the blinds, under the gun opens', () => {
    const state = deal()
    expect(state.order).toEqual(FIVE)
    expect(state.seats.b.totalBet).toBe(holdem.SMALL_BLIND)
    expect(state.seats.c.totalBet).toBe(holdem.BIG_BLIND)
    expect(state.turn).toBe('d')
    expect(state.currentBet).toBe(holdem.BIG_BLIND)
    for (const id of FIVE) expect(state.seats[id].cards).toHaveLength(2)
  })

  test('the button moves one chair each hand', () => {
    const state = deal()
    while (state.phase === 'betting') act(state, 'fold')
    holdem.startHand(state, players())
    expect(state.order[0]).toBe('b')
    expect(state.turn).toBe('e')
  })

  test('a lone friend is joined by the house', () => {
    const state = holdem.freshState()
    holdem.startHand(state, [{ id: 'a', login: 'A', chips: 1000 }])
    expect(state.order).toHaveLength(holdem.MAX_SEATS)
    expect(state.order.filter((id) => state.seats[id].bot)).toHaveLength(4)
  })

  test('a stack under the big blind sits the hand out without paying', () => {
    const state = holdem.freshState()
    holdem.startHand(state, [
      { id: 'a', login: 'A', chips: 15 },
      { id: 'b', login: 'B', chips: 1000 },
    ])
    expect(state.seats.a.sittingOut).toBe(true)
    expect(state.order).not.toContain('a')
    expect(state.seats.a.stack).toBe(15)
  })

  test('a new hand cannot start over a live one', () => {
    const state = deal()
    expect(() => holdem.startHand(state, players())).toThrow('Finish this hand first.')
  })
})

describe('betting', () => {
  test('only the player on turn may act', () => {
    const state = deal()
    expect(() => holdem.act(state, 'a', { type: 'call' })).toThrow('Wait for your turn.')
  })

  test('checking into a bet is refused', () => {
    const state = deal()
    expect(() => act(state, 'check')).toThrow(/You are facing 20/)
  })

  test('everyone folding to the big blind gives it the blinds back plus the small blind', () => {
    const state = deal()
    act(state, 'fold') // d
    act(state, 'fold') // e
    act(state, 'fold') // a
    act(state, 'fold') // b
    expect(state.phase).toBe('showdown')
    expect(state.result.type).toBe('fold')
    expect(state.seats.c.stack).toBe(1000 + holdem.SMALL_BLIND)
    expect(state.seats.b.stack).toBe(1000 - holdem.SMALL_BLIND)
    expect(chipsInPlay(state)).toBe(5000)
  })

  test('the big blind gets its option when everyone limps', () => {
    const state = deal()
    act(state, 'call') // d
    act(state, 'call') // e
    act(state, 'call') // a
    act(state, 'call') // b completes
    expect(state.street).toBe('preflop')
    expect(state.turn).toBe('c')
    act(state, 'check')
    expect(state.street).toBe('flop')
    expect(state.board).toHaveLength(3)
    expect(state.turn).toBe('b') // first live seat left of the button
  })

  test('a raise reopens the action for everyone who already called', () => {
    const state = deal()
    act(state, 'call') // d
    act(state, 'call') // e
    act(state, 'call') // a
    act(state, 'call') // b
    act(state, 'raise', 100) // c
    expect(state.currentBet).toBe(100)
    expect(state.minRaise).toBe(80)
    expect(state.turn).toBe('d')
    expect(holdem.legalActions(state, 'd').minRaiseTo).toBe(180)
  })

  test('a raise below the minimum is lifted to the minimum', () => {
    const state = deal()
    act(state, 'raise', 25)
    expect(state.currentBet).toBe(40)
    expect(state.seats.d.stack).toBe(960)
  })

  test('a raise past the stack is an all-in for the stack', () => {
    const state = deal({ d: 300 })
    act(state, 'raise', 5000)
    expect(state.seats.d.allIn).toBe(true)
    expect(state.currentBet).toBe(300)
  })
})

describe('settling', () => {
  test('the best hand takes the pot at showdown', () => {
    const state = deal()
    rig(state, { a: 'As Ad', b: 'Kh Kd', c: '2c 7d', d: '3h 8s', e: '4d 9c' }, 'Ac 5h 6s Jd Qc')
    for (const _ of [0, 1, 2]) act(state, 'fold') // d, e folding... and a
    act(state, 'call') // b
    act(state, 'check') // c
    // flop, turn, river: b and c check it down
    while (state.phase === 'betting') act(state, 'check')
    expect(state.result.type).toBe('showdown')
    expect(state.result.winners.map((w) => w.id)).toEqual(['b'])
    expect(state.seats.b.stack).toBe(1020)
    expect(chipsInPlay(state)).toBe(5000)
  })

  test('two short all-ins build a main pot and a side pot, each paid to the right hand', () => {
    // a has the best hand but only 100, b the second best with 300, c covers.
    const state = deal({ a: 100, b: 300, c: 1000 })
    rig(state, { a: 'As Ad', b: 'Ks Kd', c: 'Qs Qd', d: '2c 3c', e: '2d 3d' }, '7h 8h 9c Jd 4s')
    act(state, 'fold') // d
    act(state, 'fold') // e
    act(state, 'raise', 100) // a all-in
    act(state, 'raise', 300) // b all-in
    act(state, 'call') // c calls 300 and the board runs out
    expect(state.phase).toBe('showdown')
    expect(state.board).toHaveLength(5)
    // Main pot 3 × 100 to a, side pot 2 × 200 to b, c gets nothing back.
    expect(state.seats.a.stack).toBe(300)
    expect(state.seats.b.stack).toBe(400)
    expect(state.seats.c.stack).toBe(700)
    expect(chipsInPlay(state)).toBe(100 + 300 + 1000 + 2000)
  })

  test('an all-in nobody can match gets its uncalled part back', () => {
    const state = deal({ a: 1000, c: 200 })
    rig(state, { a: '2c 7d', c: 'As Ad', b: '3h 8s', d: '4h 9s', e: '5h Ts' }, 'Kc Qd 9h 4c 3s')
    act(state, 'fold') // d
    act(state, 'fold') // e
    act(state, 'raise', 1000) // a shoves 1000
    act(state, 'fold') // b
    act(state, 'call') // c calls all-in for 200
    expect(state.phase).toBe('showdown')
    expect(state.seats.c.stack).toBe(200 + 200 + 10) // a's 200 + b's small blind
    expect(state.seats.a.stack).toBe(800)
    expect(chipsInPlay(state)).toBe(1000 + 1000 + 200 + 2000)
  })

  test('a split pot gives the odd chip to the first winner left of the button', () => {
    const state = deal()
    // a, b and c all play the full house on the board; d limps and folds later.
    rig(state, { a: '3c 4d', b: '3d 4c', c: '5h 6h', d: 'As Ks', e: '8c 9c' }, '2c 2d 2h 7s 7c')
    act(state, 'call') // d
    act(state, 'fold') // e
    act(state, 'call') // a
    act(state, 'call') // b
    act(state, 'check') // c
    for (const _ of [0, 1, 2, 3]) act(state, 'check') // flop: b, c, d, a
    act(state, 'check') // turn: b
    act(state, 'check') // c
    act(state, 'fold') // d
    while (state.phase === 'betting') act(state, 'check')
    expect(state.result.pot).toBe(80)
    expect(state.result.winners.map((w) => w.id).sort()).toEqual(['a', 'b', 'c'])
    // 80 / 3 is 26 with two chips over: b and c sit left of the button, a is on it.
    expect(state.seats.b.won).toBe(27)
    expect(state.seats.c.won).toBe(27)
    expect(state.seats.a.won).toBe(26)
    expect(chipsInPlay(state)).toBe(5000)
  })
})

describe('hidden cards', () => {
  test("a player sees only their own hole cards while the hand is live", () => {
    const state = deal()
    const view = holdem.publicState(state, 'a').poker
    expect(view.seats.a.cards).toHaveLength(2)
    expect(view.seats.b.cards).toHaveLength(0)
    expect(view.seats.b.hidden).toBe(2)
    expect(view.legal).toBeNull()
    expect(holdem.publicState(state, 'd').poker.legal.toCall).toBe(20)
  })

  test('a folded hand is shown to the table', () => {
    const state = deal()
    act(state, 'fold') // d
    expect(holdem.publicState(state, 'a').poker.seats.d.cards).toHaveLength(2)
  })
})

describe('the house', () => {
  test('a house chair waits for its beat, then acts once', () => {
    const state = holdem.freshState()
    holdem.startHand(state, [{ id: 'a', login: 'A', chips: 1000 }])
    // Walk to the first house turn.
    while (state.phase === 'betting' && !state.seats[state.turn].bot) act(state, 'call')
    if (state.phase !== 'betting') return
    const before = state.turn
    expect(holdem.tick(state, state.turnAt + 10)).toBe(false)
    expect(state.turn).toBe(before)
    expect(holdem.tick(state, state.turnAt + holdem.BOT_DELAY_MS)).toBe(true)
  })

  test('a human seat cannot be moved by the house tick', () => {
    const state = deal()
    expect(holdem.tick(state, Date.now() + 60_000)).toBe(false)
  })

  test('the 45-second clock checks or folds for an idle player', () => {
    const state = deal()
    state.turnAt = Date.now() - holdem.TIMEOUT_MS - 1
    expect(holdem.autoAct(state)).toBe(true)
    expect(state.seats.d.folded).toBe(true)
  })
})

describe('many random hands', () => {
  // Random but legal play, with the house in the mix, to catch stalls and
  // chips that appear or vanish. Every step must leave a seat that can act or
  // a settled hand.
  test('never stalls and never creates or loses a chip', () => {
    const state = holdem.freshState()
    const humans = [
      { id: 'a', login: 'A', chips: 1000 },
      { id: 'b', login: 'B', chips: 400 },
    ]
    for (let handNo = 0; handNo < 300; handNo++) {
      for (const h of humans) if (h.chips < holdem.BIG_BLIND) h.chips = 1000
      holdem.startHand(state, humans)
      const before = chipsInPlay(state, state.order)
      let steps = 0
      while (state.phase === 'betting') {
        expect(++steps).toBeLessThan(200)
        const seat = state.seats[state.turn]
        const legal = holdem.legalActions(state, state.turn)
        expect(legal).not.toBeNull()
        if (seat.bot) {
          expect(holdem.tick(state, state.turnAt + holdem.BOT_DELAY_MS)).toBe(true)
          continue
        }
        const roll = Math.random()
        if (roll < 0.15) act(state, 'fold')
        else if (roll < 0.35 && legal.canRaise) act(state, 'raise', legal.minRaiseTo + Math.floor(Math.random() * 300))
        else act(state, 'call')
      }
      expect(state.phase).toBe('showdown')
      expect(chipsInPlay(state, state.order)).toBe(before)
      for (const id of state.order) expect(state.seats[id].stack).toBeGreaterThanOrEqual(0)
      for (const h of humans) h.chips = state.seats[h.id]?.stack ?? h.chips
    }
  })
})

describe('dead money', () => {
  test('chips bet past the all-ins by players who then fold go to the live pot', () => {
    // Fuzzing found this: two deep stacks build a side pot over three short
    // all-ins, then both fold. Nobody live could win that side pot, so it was
    // skipped and its chips disappeared.
    const state = deal({ a: 1000, b: 1000, c: 100, d: 100, e: 100 })
    const before = chipsInPlay(state, state.order)
    act(state, 'raise', 100) // d all in
    act(state, 'call') // e all in
    act(state, 'raise', 300) // a
    act(state, 'call') // b
    act(state, 'call') // c all in
    expect(state.street).toBe('flop')
    act(state, 'check')
    act(state, 'check')
    expect(state.street).toBe('turn')
    act(state, 'fold')
    act(state, 'fold')
    expect(state.phase).toBe('showdown')
    expect(chipsInPlay(state, state.order)).toBe(before)
    const won = state.result.winners.reduce((sum, w) => sum + w.amount, 0)
    expect(won).toBe(900)
  })
})

describe('hand history', () => {
  test('each settled hand is filed newest first, cards and all, eight at most', () => {
    const state = holdem.freshState()
    for (let n = 0; n < 10; n++) {
      holdem.startHand(state, players())
      while (state.phase === 'betting') act(state, 'fold')
    }
    const history = holdem.publicState(state, 'a').poker.history
    expect(history.length).toBe(8)
    expect(history[0].hand).toBe(state.hand)
    expect(history[1].hand).toBe(state.hand - 1)
    expect(history[0].summary).toBe(state.result.summary)
    expect(history[0].hands.length).toBe(5)
    for (const hand of history[0].hands) expect(hand.cards.length).toBe(2)
  })
})

describe('sitting out', () => {
  test('a player who sits out is skipped at the next deal and pays no blinds', () => {
    const state = deal()
    holdem.setAway(state, 'c', true)
    while (state.phase === 'betting') act(state, 'fold')
    holdem.startHand(state, players())
    expect(state.seats.c.sittingOut).toBe(true)
    expect(state.seats.c.totalBet).toBe(0)
    expect(state.order).not.toContain('c')
    expect(holdem.publicState(state, 'c').poker.away).toBe(true)
    holdem.setAway(state, 'c', false)
    while (state.phase === 'betting') {
      if (state.seats[state.turn].bot) holdem.tick(state, state.turnAt + holdem.BOT_DELAY_MS)
      else act(state, 'fold')
    }
    holdem.startHand(state, players())
    expect(state.order).toContain('c')
  })

  test('two hands played by the clock sit a player out; acting again clears it', () => {
    const state = holdem.freshState()
    for (let hand = 0; hand < 2; hand++) {
      holdem.startHand(state, players())
      while (state.phase === 'betting') {
        if (state.turn === 'a') {
          state.turnAt = Date.now() - holdem.TIMEOUT_MS - 1
          expect(holdem.autoAct(state)).toBe(true)
        } else act(state, 'call')
      }
    }
    expect(holdem.isAway(state, 'a')).toBe(true)
    expect(holdem.publicState(state, 'a').poker.awayIdle).toBe(true)
    holdem.startHand(state, players())
    expect(state.seats.a.sittingOut).toBe(true)
    holdem.setAway(state, 'a', false)
    expect(holdem.isAway(state, 'a')).toBe(false)
  })

  test('the deal refuses when every friend is away instead of dealing the house alone', () => {
    const state = holdem.freshState()
    holdem.setAway(state, 'a', true)
    expect(() => holdem.startHand(state, players().slice(0, 1))).toThrow(/sitting out/)
  })
})
