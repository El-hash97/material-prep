// Server untuk VPS/Docker (Coolify, bersama CASPER): dist + /api lewat handler yang sama dengan Netlify/Vercel.
// DB_LOKAL_DIR diisi -> PGlite di folder itu (data uji terpisah dari Neon); kosong -> Neon lewat DATABASE_URL.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.DB_LOKAL_DIR) {
  const { pasangDbLokal } = await import('./tools/db-lokal.mjs');
  await pasangDbLokal(process.env.DB_LOKAL_DIR);
  process.env.DATABASE_URL = 'postgresql://lokal:lokal@db.localtest.me/lokal';
}
// api.mjs membaca DATABASE_URL saat dimuat, jadi baru diimpor setelah database siap
const { handle } = await import('./netlify/functions/api.mjs');

const DIST = fileURLToPath(new URL('./dist/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream',
};

async function api(req, res, url) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const r = await handle(new Request(`http://localhost${req.url}`, {
    method: req.method,
    headers: Object.fromEntries(['content-type', 'authorization', 'cookie'].filter(h => req.headers[h]).map(h => [h, req.headers[h]])),
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  }), url.pathname.slice('/api/'.length));
  // Lewat http (VPS uji tanpa sertifikat) browser membuang cookie Secure, jadi sesi tidak pernah tersimpan.
  // ponytail: cookie tanpa Secure bisa disadap di jaringan; cukup untuk server uji, pasang https untuk produksi.
  const https = req.headers['x-forwarded-proto'] === 'https';
  r.headers.forEach((v, k) => res.setHeader(k, k === 'set-cookie' && !https ? v.replace(/; Secure; SameSite=\w+(; Partitioned)?/, '; SameSite=Lax') : v));
  res.writeHead(r.status).end(Buffer.from(await r.arrayBuffer()));
}

async function file(res, url) {
  let path = normalize(join(DIST, decodeURIComponent(url.pathname)));
  if (!path.startsWith(DIST)) path = join(DIST, 'index.html');
  let body;
  try { body = await readFile(path); } catch { path = join(DIST, 'index.html'); body = await readFile(path); } // rute SPA
  const asset = path.startsWith(join(DIST, 'assets'));
  res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': asset ? 'public, max-age=31536000, immutable' : 'no-cache' });
  res.end(body);
}

const PORT = Number(process.env.PORT) || 8080;
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else await file(res, url);
  } catch (e) {
    console.error('[server]', e);
    if (!res.headersSent) res.writeHead(500).end('error');
  }
}).listen(PORT, () => console.log(`MatPrep di port ${PORT} (${process.env.DB_LOKAL_DIR ? 'PGlite ' + process.env.DB_LOKAL_DIR : 'Neon'})`));
