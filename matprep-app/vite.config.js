import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Dev saja: /api/* dilayani handler yang sama dengan Netlify/Vercel (netlify/functions/api.mjs),
// memakai DATABASE_URL dari .env lokal. Tanpa .env: /api tidak ada, sama seperti sebelumnya.
function devApi(env) {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      if (!env.DATABASE_URL) return
      process.env.DATABASE_URL = env.DATABASE_URL
      server.middlewares.use('/api', async (req, res) => {
        try {
          const { handle } = await server.ssrLoadModule('/netlify/functions/api.mjs')
          const chunks = []
          for await (const c of req) chunks.push(c)
          const r = await handle(new Request(`http://localhost/api${req.url}`, {
            method: req.method,
            headers: { 'Content-Type': req.headers['content-type'] ?? 'application/json' },
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }), req.url.split('?')[0].slice(1))
          res.statusCode = r.status
          res.setHeader('Content-Type', r.headers.get('Content-Type') ?? 'application/json')
          res.end(await r.text())
        } catch (e) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: String(e) }))
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), devApi(loadEnv(mode, process.cwd(), ''))],
}))
