// Freebuff Sites supplies the ASSETS binding for the built website and the DB
// binding for the online room's SQLite. API calls go to the app in server/.
import { createApp } from '../server/app.js'
import { ADS_TXT } from '../server/adstxt.js'

const d1 = (DB) => ({
  all: async (sql, params = []) => (await DB.prepare(sql).bind(...params).all()).results ?? [],
  first: async (sql, params = []) => (await DB.prepare(sql).bind(...params).first()) ?? null,
  run: async (sql, params = []) => {
    await DB.prepare(sql).bind(...params).run()
  },
})

export default {
  fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/ads.txt') {
      return new Response(ADS_TXT, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    if (!env.DB) {
      return new Response(JSON.stringify({ error: 'The online room has no database yet.' }), {
        status: 503,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      })
    }
    return createApp({ db: d1(env.DB) }).handle(request)
  },
}
