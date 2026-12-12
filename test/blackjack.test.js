import { describe, expect, test } from 'bun:test'
import * as bj from '../server/blackjack.js'
import { handValue, isBlackjack } from '../server/cards.js'
import { cards, deckOf } from './helpers.js'

describe('hand values', () => {
  test.each([
    ['As 6d', 17],
    ['As 6d 9c', 16],
    ['As Ad', 12],
    ['As Ad 9c', 21],
    ['Kh Qd', 20],
    ['Kh Qd 2c', 22],
  ])('%s counts %i', (text, total) => {
    expect(handValue(cards(text)).total).toBe(total)
  })

  test('a natural is two cards only', () => {
    expect(isBlackjack(cards('As Kd'))).toBe(true)
    expect(isBlackjack(cards('7s 7d 7c'))).toBe(false)
  })
})

describe('bets', () => {
  test('bets are held to the table limits and the stack', () => {
    const state = bj.freshState()
    expect(() => bj.placeBet(state, 'a', 5, 1000)).toThrow(/minimum is 10/)
    expect(() => bj.placeBet(state, 'a', 600, 1000)).toThrow(/maximum is 500/)
    expect(() => bj.placeBet(state, 'a', 100, 50)).toThrow(/Not enough chips/)
    expect(bj.placeBet(state, 'a', 100, 1000)).toBe(100)
    expect(bj.placeBet(state, 'a', 0, 1000)).toBe(0)
    expect(state.seats.a.bet).toBe(0)
  })

  test('no bets are taken once the cards are out', () => {
    const state = round({ a: '9s Ts' }, '7c 8c')
    expect(() => bj.placeBet(state, 'a', 50, 1000)).toThrow(/already out/)
  })
})

/**
 * Deals a round from a stacked shoe. Seats get their first card, then their
 * second, then the dealer's up card and hole card, as at the table.
 */
function round(seats, dealer, extra = '') {
  const state = bj.freshState()
  const order = Object.keys(seats)
  const first = order.map((id) => seats[id].split(' ')[0])
  const second = order.map((id) => seats[id].split(' ')[1])
  const text = [...first, ...second, dealer, extra].join(' ').trim()
  // Pad under the stacked cards so the shoe is not reshuffled on the deal.
  state.shoe = [...new Array(80).fill({ r: 2, s: 'c' }), ...deckOf(text)]
  // The API seats a player when they bet; startRound expects that seat.
  for (const id of order) bj.seatOf(state, id)
  bj.startRound(state, order.map((id) => ({ id, bet: 100 })))
  return state
}

const result = (state, id) => [state.seats[id].result, state.seats[id].delta]

describe('a round', () => {
  test('seats act in order and a stand passes the turn', () => {
    const state = round({ a: 'Ts 7d', b: '9s 8d' }, 'Kc 7c')
    expect(state.phase).toBe('acting')
    expect(state.turn).toBe('a')
    expect(() => bj.act(state, 'b', 'stand')).toThrow('Wait for your turn.')
    bj.act(state, 'a', 'stand')
    expect(state.turn).toBe('b')
    bj.act(state, 'b', 'stand')
    expect(state.phase).toBe('dealer')
  })

  test('the dealer hole card stays hidden until the round settles', () => {
    const state = round({ a: 'Ts 7d' }, 'Kc 7c')
    const view = bj.publicState(state)
    expect(view.dealer.cards).toEqual(cards('Kc'))
    expect(view.dealer.hidden).toBe(true)
    expect(view.dealer.total).toBe(10)
  })

  test('a natural pays 3:2 and is done before the first decision', () => {
    const state = round({ a: 'As Kd', b: 'Ts 7d' }, '9c 7c', '5h')
    expect(state.seats.a.done).toBe(true)
    expect(state.turn).toBe('b')
    bj.act(state, 'b', 'stand')
    bj.settle(state)
    expect(result(state, 'a')).toEqual(['blackjack', 150])
  })

  test('a natural against the dealer natural is a push', () => {
    const state = round({ a: 'As Kd' }, 'Ac Qc')
    expect(state.phase).toBe('dealer')
    bj.settle(state)
    expect(result(state, 'a')).toEqual(['push', 0])
  })

  test('the dealer peeks: a dealer natural ends the round at the deal', () => {
    // Nobody gets to hit, double or split into a natural, so only the bet is lost.
    const state = round({ a: '7s 7d' }, 'Ac Qc', '7h')
    expect(state.phase).toBe('dealer')
    expect(() => bj.act(state, 'a', 'hit')).toThrow('No hand in play.')
    bj.settle(state)
    expect(result(state, 'a')).toEqual(['lose', -100])
  })

  test('a hit to 21 ends the hand', () => {
    const state = round({ a: '7s 7d' }, 'Tc 8c', '7h')
    bj.act(state, 'a', 'hit')
    expect(handValue(state.seats.a.cards).total).toBe(21)
    expect(state.phase).toBe('dealer')
  })

  test('the dealer stands on soft 17', () => {
    const state = round({ a: 'Ts 8d' }, 'Ac 6c', '9h')
    bj.act(state, 'a', 'stand')
    bj.settle(state)
    expect(state.dealer).toHaveLength(2)
    expect(result(state, 'a')).toEqual(['win', 100])
  })

  test('the dealer hits 16 and can bust', () => {
    const state = round({ a: 'Ts 2d' }, 'Tc 6c', 'Kh')
    bj.act(state, 'a', 'stand')
    bj.settle(state)
    expect(state.dealer).toHaveLength(3)
    expect(result(state, 'a')).toEqual(['win', 100])
  })

  test('a busted player loses even when the dealer busts too', () => {
    const state = round({ a: 'Ts 6d' }, 'Tc 6c', 'Kh Qh')
    bj.act(state, 'a', 'hit')
    expect(state.seats.a.result).toBe('bust')
    bj.settle(state)
    expect(handValue(state.dealer).total).toBeGreaterThan(21)
    expect(result(state, 'a')).toEqual(['bust', -100])
  })

  test('equal totals push', () => {
    const state = round({ a: 'Ts 8d' }, 'Tc 8c')
    bj.act(state, 'a', 'stand')
    bj.settle(state)
    expect(result(state, 'a')).toEqual(['push', 0])
  })

  test('a seat that leaves mid-round loses its bet and does not hold up the table', () => {
    const state = round({ a: 'Ts 8d', b: '9s 9d' }, 'Tc 7c')
    bj.dropSeat(state, 'b')
    bj.act(state, 'a', 'stand')
    expect(state.phase).toBe('dealer')
    bj.settle(state)
    expect(result(state, 'b')).toEqual(['left', -100])
  })

  test('settling pays back stake plus delta, so a whole round never prints chips', () => {
    // The API returns bet + delta to each account: never below zero, never
    // above 2.5 × the bet.
    for (let i = 0; i < 500; i++) {
      const state = bj.freshState()
      bj.seatOf(state, 'a')
      bj.seatOf(state, 'b')
      bj.startRound(state, [{ id: 'a', bet: 100 }, { id: 'b', bet: 25 }])
      while (state.phase === 'acting') {
        bj.act(state, state.turn, handValue(state.seats[state.turn].cards).total < 15 ? 'hit' : 'stand')
      }
      bj.settle(state)
      for (const id of ['a', 'b']) {
        const { bet, delta } = state.seats[id]
        expect(bet + delta).toBeGreaterThanOrEqual(0)
        expect(bet + delta).toBeLessThanOrEqual(Math.round(bet * 2.5))
      }
    }
  })
})
