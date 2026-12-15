import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Dev saja: /api/* dilayani handler yang sama dengan Netlify/Vercel (netlify/functions/api.mjs),
// memakai DATABASE_URL dari .env lokal. Tanpa .env: /api tidak ada, sama seperti sebelumnya.
// LOCAL_DB=1 (.env.local): database uji di folder db-lokal.local, bukan Neon (tools/db-lokal.mjs).
function devApi(env) {
  return {
    name: 'dev-api',
    apply: 'serve',
    async configureServer(server) {
      if (server.config.server.middlewareMode) return // dipakai skrip cek, bukan server dev: jangan buka database
      if (env.LOCAL_DB === '1') {
        const { pasangDbLokal } = await import('./tools/db-lokal.mjs')
        await pasangDbLokal()
        env.DATABASE_URL = 'postgresql://lokal:lokal@db.localtest.me/lokal'
      }
      if (!env.DATABASE_URL) return
      for (const k of ['DATABASE_URL', 'INGEST_API_KEY', 'CASPER_SSO_SECRET', 'SESSION_SECRET', 'MATPREP_PIN']) {
        if (env[k]) process.env[k] = env[k]
      }
      server.middlewares.use('/api', async (req, res) => {
        try {
          const { handle } = await server.ssrLoadModule('/netlify/functions/api.mjs')
          const chunks = []
          for await (const c of req) chunks.push(c)
          const r = await handle(new Request(`http://localhost/api${req.url}`, {
            method: req.method,
            headers: Object.fromEntries(['content-type', 'authorization', 'cookie'].filter(h => req.headers[h]).map(h => [h, req.headers[h]])),
            body: chunks.length ? Buffer.concat(chunks) : undefined,
          }), req.url.split('?')[0].slice(1))
          res.statusCode = r.status
          r.headers.forEach((v, k) => res.setHeader(k, v))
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
