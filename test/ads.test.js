// ads.txt is part of the build, not a loose file: these guards keep the
// publisher authorisation and the "no ad code on game screens" rule in place.
import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ADS_TXT } from '../server/adstxt.js'

const root = join(import.meta.dir, '..')

describe('ads.txt', () => {
  test('authorises the publisher and nothing else', () => {
    const lines = ADS_TXT.split('\n').filter((line) => line && !line.startsWith('#'))
    expect(lines).toEqual(['google.com, pub-4384458079001761, DIRECT, f08c47fec0942fa0'])
    expect(ADS_TXT.endsWith('\n')).toBe(true)
  })

  test('is not kept as a loose copy in public/', () => {
    expect(existsSync(join(root, 'public/ads.txt'))).toBe(false)
  })
})

describe('game screens stay free of AdSense code', () => {
  test('the game shell has the account meta but no ad script', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8')
    expect(html).not.toContain('adsbygoogle.js')
    expect(html).toContain('google-adsense-account')
  })
})
