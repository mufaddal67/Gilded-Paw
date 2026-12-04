// Vercel's Node runtime hands a function (req, res); the room in server/app.js
// speaks fetch (Request -> Response). This converts between the two so no API
// code has to know which host it is running on.
import { createApp } from './app.js'

const NO_BODY = Symbol('no body')

function originOf(req) {
  const host = String(req.headers?.['x-forwarded-host'] ?? req.headers?.host ?? 'localhost').split(',')[0]
  const proto = String(req.headers?.['x-forwarded-proto'] ?? 'http').split(',')[0]
  return `${proto.trim()}://${host.trim()}`
}

/**
 * A rewrite to the catch-all function keeps the original URL, so the real path
 * is normally right there in req.url. If a host hands over the destination
 * instead, the matched segments are in req.query.route.
 */
function targetOf(req) {
  const raw = req.url ?? '/'
  const cut = raw.indexOf('?')
  const pathname = cut === -1 ? raw : raw.slice(0, cut)
  const search = cut === -1 ? '' : raw.slice(cut)
  if (pathname.startsWith('/api/') && !pathname.includes('[')) return `${pathname}${search}`
  const route = req.query?.route
  if (route) {
    const rest = Array.isArray(route) ? route.join('/') : String(route)
    return `/api/${rest}${search}`
  }
  if (pathname === '/api' || pathname.startsWith('/api/')) return `${pathname}${search}`
  return `/api/${pathname.replace(/^\/+/, '')}${search}`
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(Buffer.from(chunk))
  return chunks.length ? Buffer.concat(chunks) : NO_BODY
}

export async function toRequest(req) {
  const method = String(req.method ?? 'GET').toUpperCase()
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers ?? {})) {
    if (value == null) continue
    for (const item of Array.isArray(value) ? value : [value]) headers.append(key, String(item))
  }
  const body = method === 'GET' || method === 'HEAD' ? NO_BODY : await readBody(req)
  return new Request(new URL(targetOf(req), originOf(req)), {
    method,
    headers,
    body: body === NO_BODY ? undefined : body,
  })
}

export async function sendResponse(res, response) {
  res.statusCode = response.status
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return
    res.setHeader(key, value)
  })
  const cookies =
    typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
  if (cookies.length) res.setHeader('set-cookie', cookies)
  else {
    const single = response.headers.get('set-cookie')
    if (single) res.setHeader('set-cookie', single)
  }
  res.end(Buffer.from(await response.arrayBuffer()))
}

/** Wraps the room in a Vercel function handler backed by any db adapter. */
export function vercelHandler({ db }) {
  const app = createApp({ db })
  return async function handler(req, res) {
    try {
      await sendResponse(res, await app.handle(await toRequest(req)))
    } catch (error) {
      console.error('[api]', error)
      res.statusCode = 500
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(JSON.stringify({ error: 'Something went wrong at the table.' }))
    }
  }
}
