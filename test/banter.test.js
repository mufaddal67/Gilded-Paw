import { describe, expect, test } from 'bun:test'
import {
  BANTER, STREAK, TABLE_TALK, beatLine, createBag, createBanter, grumbleLine, smallTalk,
} from '../src/lib/banter.js'
import { SPEECH_MS, speechHTML } from '../src/ui/speech.js'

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

describe('table talk between the bots', () => {
  test('every exchange is two short lines, and small talk opens with a real bot', () => {
    for (const [winner, pairs] of Object.entries(TABLE_TALK.beats)) {
      expect(BANTER[winner]).toBeDefined()
      for (const pair of pairs) {
        expect(pair).toHaveLength(2)
        for (const line of pair) expect(line.length).toBeLessThanOrEqual(80)
      }
    }
    for (const [opener, line, reply] of TABLE_TALK.smallTalk) {
      expect(['vega', 'otto']).toContain(opener)
      expect(line.length).toBeLessThanOrEqual(80)
      expect(reply.length).toBeLessThanOrEqual(80)
    }
  })

  test('picks walk the whole list before repeating', () => {
    const size = TABLE_TALK.smallTalk.length
    const seen = new Set()
    for (let i = 0; i < size; i++) seen.add(smallTalk())
    expect(seen.size).toBe(size)
    expect(beatLine('vega')).toHaveLength(2)
    expect(TABLE_TALK.grumble.otto).toContain(grumbleLine('otto'))
    expect(beatLine('nobody')).toBeNull()
  })

  test('a bag never repeats across the seam between two shuffles', () => {
    const next = createBag(['a', 'b', 'c'])
    let last = null
    for (let i = 0; i < 300; i++) {
      const pick = next()
      expect(pick).not.toBe(last)
      last = pick
    }
  })
})

describe('speech bubbles', () => {
  test('a bubble keeps fading from where it was and is gone after SPEECH_MS', () => {
    expect(speechHTML('Hi <b>', 1000, 1000)).toContain('Hi &lt;b&gt;')
    expect(speechHTML('Hi', 1000, 3000)).toContain('animation-delay:-2000ms')
    expect(speechHTML('Hi', 1000, 1000 + SPEECH_MS)).toBe('')
    expect(speechHTML(null, 1000, 1000)).toBe('')
  })
})
