import { describe, expect, test } from 'bun:test'
import { evaluate5, evaluateBest, compareEval } from '../src/lib/evaluator.js'
import { hand } from './helpers.js'

const best = (text) => evaluateBest(hand(text))
const beats = (a, b) => compareEval(best(a), best(b))

describe('hand ranking', () => {
  test.each([
    ['Ts Js Qs Ks As', 'Straight flush', 'Royal flush'],
    ['As 2s 3s 4s 5s', 'Straight flush', 'Five-high straight flush'],
    ['9c 9d 9h 9s 2c', 'Four of a kind', null],
    ['Kc Kd Kh 2s 2c', 'Full house', null],
    ['2h 7h 9h Jh Kh', 'Flush', null],
    ['Ac 2d 3h 4s 5c', 'Straight', null],
    ['Tc Jd Qh Ks Ac', 'Straight', null],
    ['7c 7d 7h Ks 2c', 'Three of a kind', null],
    ['7c 7d 2h 2s Kc', 'Two pair', null],
    ['7c 7d 2h 3s Kc', 'Pair', null],
    ['7c 9d 2h 3s Kc', 'High card', null],
  ])('%s is a %s', (cards, category, detail) => {
    const ev = evaluate5(hand(cards))
    expect(ev.catName).toBe(category)
    if (detail) expect(ev.detail).toBe(detail)
  })

  test('the wheel is the lowest straight', () => {
    expect(beats('2c 3d 4h 5s 6c', 'Ac 2d 3h 4s 5c')).toBeGreaterThan(0)
  })

  test('Q-K-A-2-3 does not wrap into a straight', () => {
    expect(evaluate5(hand('Qc Kd Ah 2s 3c')).catName).toBe('High card')
  })

  test('kickers decide a pair against the same pair', () => {
    expect(beats('Ac Ad Kh 9s 4c', 'As Ah Qh Js Tc')).toBeGreaterThan(0)
    expect(beats('Ac Ad Kh 9s 4c', 'As Ah Kd 9c 3h')).toBeGreaterThan(0)
  })

  test('two pair compares top pair, bottom pair, then kicker', () => {
    expect(beats('Kc Kd 2h 2s 3c', 'Qc Qd Jh Js Ac')).toBeGreaterThan(0)
    expect(beats('Kc Kd 3h 3s 2c', 'Ks Kh 2d 2c Ac')).toBeGreaterThan(0)
    expect(beats('Kc Kd 3h 3s 5c', 'Ks Kh 3d 3c 4c')).toBeGreaterThan(0)
  })

  test('full house compares the trips before the pair', () => {
    expect(beats('3c 3d 3h 2s 2c', '2h 2d 2s As Ac')).toBeGreaterThan(0)
  })

  test('identical ranks in different suits tie', () => {
    expect(beats('Ac Kd 9h 7s 4c', 'Ad Kc 9s 7h 4d')).toBe(0)
  })
})

describe('best five of seven', () => {
  test('finds a flush hidden among seven cards', () => {
    expect(best('2h 9h Kc Jh 4h Ah 3s').catName).toBe('Flush')
  })

  test('takes the higher of two possible straights', () => {
    expect(best('4c 5d 6h 7s 8c 9d 2h').detail).toBe('Nine-high straight')
  })

  test('plays the board when the hole cards do not help', () => {
    expect(beats('2c 3d Ts Js Qs Ks As', '2h 3h Ts Js Qs Ks As')).toBe(0)
  })

  test('a full house from two sets of trips keeps the higher set', () => {
    expect(best('9c 9d 9h 4s 4c 4d Ac').detail).toBe('Nines full of Fours')
  })

  test('refuses fewer than five cards', () => {
    expect(() => evaluateBest(hand('As Ks Qs Js'))).toThrow()
  })
})
