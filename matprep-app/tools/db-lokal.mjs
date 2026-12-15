// Database lokal untuk uji (LOCAL_DB=1 di .env.local): Postgres di dalam Node (PGlite), disimpan di folder db-lokal.local.
// Driver Neon tetap dipakai apa adanya; hanya pengiriman HTTP-nya diarahkan ke PGlite, jadi Neon produksi tidak tersentuh.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { neonConfig } from '@neondatabase/serverless';

const path = p => fileURLToPath(new URL(p, import.meta.url));

// Meniru balasan HTTP Neon: nilai berupa teks mentah, baris berupa array; driver yang mengurai tipenya.
const teks = new Proxy({}, { get: () => v => v });
const jalankan = async (tx, q) => {
  const r = await tx.query(q.query, q.params ?? [], { rowMode: 'array', parsers: teks, serializers: teks });
  return { fields: r.fields, rows: r.rows, rowCount: r.affectedRows || r.rows.length, command: '' };
};

export async function pasangDbLokal(dir = path('../db-lokal.local')) {
  const pg = new PGlite(dir);
  // settings dan shifts sudah ada di Neon; bentuknya disamakan dengan yang dipakai api.mjs
  await pg.exec(`
    create table if not exists settings (id int primary key, data jsonb not null, updated_at timestamptz not null default now());
    create table if not exists shifts (id text primary key, seq bigserial, status text, data jsonb not null);
  `);
  await pg.exec(readFileSync(path('../db/20261215_pemakaian_lot.sql'), 'utf8'));

  neonConfig.fetchFunction = async (_url, { body }) => {
    const b = JSON.parse(body);
    try {
      const hasil = await pg.transaction(async tx => {
        if (!b.queries) return jalankan(tx, b);
        const results = [];
        for (const q of b.queries) results.push(await jalankan(tx, q));
        return { results };
      });
      return new Response(JSON.stringify(hasil));
    } catch (e) {
      return new Response(JSON.stringify({ message: e.message, code: e.code }), { status: 400 });
    }
  };
  return pg;
}
