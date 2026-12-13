import { describe, expect, test } from 'bun:test'
import { BANTER, STREAK, createBanter } from '../src/lib/banter.js'

describe('banter pools', () => {
  test('every bot has a deep pool for winning and losing', () => {
    for (const [id, pools] of Object.entries(BANTER)) {
      expect(pools.win.length, `${id}.win`).toBeGreaterThanOrEqual(10)
      expect(pools.lose.length, `${id}.lose`).toBeGreaterThanOrEqual(10)
    }
  })

  test('lines are short enough for the result panel and have no duplicates', () => {
    for (const [id, pools] of Object.entries(BANTER)) {
      for (const [key, lines] of Object.entries(pools)) {
        if (!Array.isArray(lines)) continue
        expect(new Set(lines).size, `${id}.${key} duplicates`).toBe(lines.length)
        for (const line of lines) expect(line.length, `${id}.${key}: ${line}`).toBeLessThanOrEqual(80)
      }
    }
  })
})

describe('createBanter', () => {
  test('never repeats a line until the pool is used up, nor back to back across bags', () => {
    const voice = createBanter('otto')
    const pool = BANTER.otto.win.length
    const said = []
    // Alternate so the streak pool does not take over.
    for (let i = 0; i < pool * 4; i++) {
      said.push(voice.react({ result: 'win' }))
      voice.react({ result: 'lose' })
    }
    const first = said.slice(0, pool)
    expect(new Set(first).size).toBe(pool)
    for (let i = 1; i < said.length; i++) expect(said[i]).not.toBe(said[i - 1])
  })

  test('fills in the amount', () => {
    const voice = createBanter('vega', { rng: () => 0 })
    for (let i = 0; i < 10; i++) {
      const line = voice.react({ result: 'win', big: true, amount: 1250 })
      expect(line).not.toContain('{amount}')
      voice.react({ result: 'lose' })
    }
  })

  test('streak lines fire on the third win in a row, then the comeback line', () => {
    const voice = createBanter('rusty')
    voice.react({ result: 'win' })
    voice.react({ result: 'win' })
    expect(BANTER.rusty.botStreak).toContain(voice.react({ result: 'win' }))
    expect(voice.streak.bot).toBe(STREAK)
    expect(BANTER.rusty.win).toContain(voice.react({ result: 'win' }))
    expect(BANTER.rusty.comeback).toContain(voice.react({ result: 'lose' }))
    expect(voice.streak).toEqual({ bot: 0, player: 1 })
  })

  test('player streak lines fire on your third win in a row', () => {
    const voice = createBanter('vesper')
    voice.react({ result: 'lose' })
    voice.react({ result: 'lose' })
    expect(BANTER.vesper.playerStreak).toContain(voice.react({ result: 'lose' }))
  })

  test('special moments win over plain results, and folds get their own pool', () => {
    const vesper = createBanter('vesper')
    expect(BANTER.vesper.playerBlackjack).toContain(vesper.react({ result: 'lose', event: 'playerBlackjack' }))
    expect(BANTER.vesper.push).toContain(vesper.react({ result: 'push' }))
    const vega = createBanter('vega')
    expect(BANTER.vega.foldWin).toContain(vega.react({ result: 'win', folded: 'you' }))
    expect(BANTER.vega.foldLose).toContain(vega.react({ result: 'lose', folded: 'bot' }))
  })

  test('nothing to say when nothing happened', () => {
    expect(createBanter('otto').react({ result: null })).toBeNull()
  })
})
