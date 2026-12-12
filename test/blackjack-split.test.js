import { describe, expect, test } from 'bun:test'
import * as bj from '../server/blackjack.js'
import { deckOf } from './helpers.js'

/** One seat, a 100 bet, dealt from a stacked shoe: two cards, dealer two, then `extra`. */
function round(player, dealer, extra = '') {
  const state = bj.freshState()
  const [one, two] = player.split(' ')
  state.shoe = [...new Array(80).fill({ r: 2, s: 'c' }), ...deckOf(`${one} ${two} ${dealer} ${extra}`.trim())]
  bj.seatOf(state, 'a')
  bj.startRound(state, [{ id: 'a', bet: 100 }])
  return state
}

const hands = (state) => state.seats.a.hands.map((hand) => [hand.result, hand.delta, hand.bet])

describe('double down', () => {
  test('doubles the bet, takes one card and ends the hand', () => {
    const state = round('5s 6d', 'Tc 7c', 'Th')
    expect(bj.options(state, 'a', 900)).toEqual({ double: true, split: false })
    expect(bj.act(state, 'a', 'double', 900)).toBe(100)
    expect(state.seats.a.hands[0].cards).toHaveLength(3)
    expect(state.phase).toBe('dealer')
    bj.settle(state)
    expect(hands(state)).toEqual([['win', 200, 200]])
    expect(bj.stakeOf(state.seats.a) + state.seats.a.delta).toBe(400)
    expect(state.seats.a.bet).toBe(100) // the next round starts from the chosen bet
  })

  test('needs the chips and only the first two cards', () => {
    const state = round('2s 3d', 'Tc 7c', '4h')
    expect(() => bj.act(state, 'a', 'double', 50)).toThrow(/Not enough chips/)
    bj.act(state, 'a', 'hit', 900)
    expect(bj.options(state, 'a', 900).double).toBe(false)
    expect(() => bj.act(state, 'a', 'double', 900)).toThrow(/first two cards/)
  })

  test('a doubled bust loses both bets', () => {
    const state = round('Ts 2d', 'Tc 7c', 'Kh')
    bj.act(state, 'a', 'double', 900)
    expect(state.seats.a.result).toBe('bust')
    bj.settle(state)
    expect(state.seats.a.delta).toBe(-200)
  })
})

describe('split', () => {
  test('plays each hand in turn, with double after split', () => {
    const state = round('8s 8d', 'Kc 7c', '3h Td Th')
    expect(bj.options(state, 'a', 900).split).toBe(true)
    expect(bj.act(state, 'a', 'split', 900)).toBe(100)
    expect(state.seats.a.active).toBe(0)
    expect(bj.act(state, 'a', 'double', 800)).toBe(100) // 8 3 + T = 21
    expect(state.seats.a.active).toBe(1)
    expect(state.turn).toBe('a')
    bj.act(state, 'a', 'stand', 700) // 8 T = 18
    bj.settle(state)
    expect(hands(state)).toEqual([['win', 200, 200], ['win', 100, 100]])
    expect(bj.stakeOf(state.seats.a)).toBe(300)
    expect(state.seats.a.result).toBe('win')
  })

  test('split aces take one card each, and ace-ten after a split is not a natural', () => {
    const state = round('As Ad', 'Tc 7c', 'Kh 5d')
    bj.act(state, 'a', 'split', 900)
    expect(state.phase).toBe('dealer')
    bj.settle(state)
    expect(hands(state)).toEqual([['win', 100, 100], ['lose', -100, 100]])
    expect(state.seats.a.result).toBe('push')
  })

  test('stops at four hands and needs the chips', () => {
    const state = round('8s 8d', 'Tc 7c', '8h 8c 8s 8c 8d 2s')
    expect(() => bj.act(state, 'a', 'split', 50)).toThrow(/Not enough chips/)
    bj.act(state, 'a', 'split', 900)
    bj.act(state, 'a', 'split', 900)
    bj.act(state, 'a', 'split', 900)
    expect(state.seats.a.hands).toHaveLength(4)
    expect(bj.options(state, 'a', 900).split).toBe(false)
    expect(() => bj.act(state, 'a', 'split', 900)).toThrow(/Four hands/)
  })

  test('only a pair splits', () => {
    const state = round('8s 9d', 'Tc 7c')
    expect(() => bj.act(state, 'a', 'split', 900)).toThrow(/Only a pair/)
  })

  test('the 45-second clock stands every open hand', () => {
    const state = round('8s 8d', 'Tc 7c', '3h 4h')
    bj.act(state, 'a', 'split', 900)
    bj.standAll(state, 'a')
    expect(state.phase).toBe('dealer')
  })

  test('a leaver forfeits every hand they split into', () => {
    const state = round('8s 8d', 'Tc 7c', '3h 4h')
    bj.act(state, 'a', 'split', 900)
    bj.dropSeat(state, 'a')
    bj.settle(state)
    expect(state.seats.a.delta).toBe(-200)
  })

  test('the table sees every hand', () => {
    const state = round('8s 8d', 'Tc 7c', '3h 4h')
    bj.act(state, 'a', 'split', 900)
    const seat = bj.publicState(state).seats.a
    expect(seat.hands.map((hand) => hand.total)).toEqual([11, 12])
    expect(seat.stake).toBe(200)
  })
})
