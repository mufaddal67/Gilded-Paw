import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig } from 'vite'
import { ADS_TXT } from './server/adstxt.js'

const api = { '/api': { target: 'http://127.0.0.1:8788', changeOrigin: true } }

// ads.txt is generated from server/adstxt.js on every build, so a push cannot
// remove the file AdSense checks, and the build fails if it is missing.
function adsTxt() {
  let outDir = 'dist'
  let building = false
  return {
    name: 'ads-txt',
    configResolved(config) {
      building = config.command === 'build'
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.url ?? '').split('?')[0] !== '/ads.txt') return next()
        res.statusCode = 200
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end(ADS_TXT)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'ads.txt', source: ADS_TXT })
    },
    closeBundle() {
      if (!building) return
      const file = join(outDir, 'ads.txt')
      if (!existsSync(file) || readFileSync(file, 'utf8') !== ADS_TXT) {
        throw new Error('dist/ads.txt is missing: AdSense needs it at /ads.txt')
      }
    },
  }
}

// The online room is a Worker with a SQLite binding. In development the API
// runs separately (`bun run dev:api`) and Vite proxies to it; without it the
// client shows the room as offline instead of failing hard.
export default defineConfig({
  plugins: [adsTxt()],
  server: { proxy: api },
  preview: { proxy: api },
})
