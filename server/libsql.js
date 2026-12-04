// Hosted SQLite over HTTP (Turso/libSQL) for the serverless deployment. The
// statements in server/app.js are plain SQLite, so this adapter is the whole
// port: same three methods as the D1 and bun:sqlite adapters.
import { createClient } from '@libsql/client'

export function libsqlDb(url, authToken) {
  const client = createClient({ url, authToken })
  return {
    all: async (sql, params = []) => (await client.execute({ sql, args: params })).rows,
    first: async (sql, params = []) => (await client.execute({ sql, args: params })).rows[0] ?? null,
    run: async (sql, params = []) => {
      await client.execute({ sql, args: params })
    },
  }
}
