// Local API server: same app as the Worker, backed by a SQLite file instead of
// D1. Vite proxies /api here, so `bun run dev` plus `bun run dev:api` gives the
// full online room on 127.0.0.1.
import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'

const file = process.env.GP_DB ?? fileURLToPath(new URL('./.data/dev.sqlite', import.meta.url))
mkdirSync(dirname(file), { recursive: true })

const db = new Database(file)
db.run('PRAGMA journal_mode = WAL')

const adapter = {
  all: (sql, params = []) => db.query(sql).all(...params),
  first: (sql, params = []) => db.query(sql).get(...params) ?? null,
  run: (sql, params = []) => db.query(sql).run(...params),
}

const app = createApp({ db: adapter })
const port = Number(process.env.GP_PORT ?? 8788)

const server = Bun.serve({
  hostname: '127.0.0.1',
  port,
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) return app.handle(request)
    return new Response(JSON.stringify({ error: 'The API only answers under /api/.' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  },
})

console.log(`Gilded Paw API on http://127.0.0.1:${server.port} · database ${file}`)
