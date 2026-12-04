import { defineConfig } from 'vite'

const api = { '/api': { target: 'http://127.0.0.1:8788', changeOrigin: true } }

// The online room is a Worker with a SQLite binding. In development the API
// runs separately (`bun run dev:api`) and Vite proxies to it; without it the
// client shows the room as offline instead of failing hard.
export default defineConfig({
  server: { proxy: api },
  preview: { proxy: api },
})
