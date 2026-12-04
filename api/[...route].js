// Vercel serverless entry: every /api/* request lands here and is handled by
// the same room as the Cloudflare Worker and the local dev server.
//
// It needs a hosted SQLite. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (the
// Turso integration in the Vercel dashboard injects both). Without them the
// website still loads and the online screens report the room as offline.
import { libsqlDb } from '../server/libsql.js'
import { vercelHandler } from '../server/vercel.js'

let handler = null

export default async function api(req, res) {
  const url = process.env.TURSO_DATABASE_URL
  if (!url) {
    res.statusCode = 503
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify({ error: 'The online room has no database yet.' }))
    return
  }
  handler ??= vercelHandler({ db: libsqlDb(url, process.env.TURSO_AUTH_TOKEN) })
  return handler(req, res)
}
