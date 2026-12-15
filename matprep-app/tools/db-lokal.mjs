// Database lokal untuk uji (LOCAL_DB=1 di .env.local): Postgres di dalam Node (PGlite), disimpan di folder db-lokal.local.
// Driver Neon tetap dipakai apa adanya; hanya pengiriman HTTP-nya diarahkan ke PGlite, jadi Neon produksi tidak tersentuh.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { neonConfig } from '@neondatabase/serverless';
import { DEFAULT_SETTINGS } from '../src/constants/defaults.js';

// Settings contoh (kg per lot besar) untuk database yang masih kosong. Angka perkiraan untuk uji, bukan standar pabrik.
const SETTINGS_CONTOH = {
  ...DEFAULT_SETTINGS,
  materials: {
    '2TR':   { 'LMC': 2.5, 'Inocarb': 1.3, 'Antimon (Sb)': 0.25, 'Fe Sulfur': 0.5, 'Carbon': 45, 'Silicon': 30 },
    '1TR':   { 'LMC': 2.5, 'Inocarb': 1.3, 'Antimon (Sb)': 0.25, 'Fe Sulfur': 0.5, 'Carbon': 45, 'Silicon': 30 },
    'KAI':   { 'Mg Denodule': 8, 'Superseed': 3, 'Sn': 2, 'Cu': 4, 'Carbon': 45, 'Silicon FCD': 30 },
    'CRANK': { 'Mg Lamet': 6, 'Ultraseed CE Inoculant': 3, 'Sn': 2, 'Cu': 4, 'Carbon': 45, 'Silicon FCD': 30 },
  },
  stokMinimum: { 'Carbon': 100, 'Silicon': 60, 'LMC': 5, 'Inocarb': 3 },
};

const path = p => fileURLToPath(new URL(p, import.meta.url));

// Meniru balasan HTTP Neon: nilai berupa teks mentah, baris berupa array; driver yang mengurai tipenya.
const teks = new Proxy({}, { get: () => v => v });
const jalankan = async (tx, q) => {
  const r = await tx.query(q.query, q.params ?? [], { rowMode: 'array', parsers: teks, serializers: teks });
  return { fields: r.fields, rows: r.rows, rowCount: r.affectedRows || r.rows.length, command: '' };
};

export async function pasangDbLokal(dir = path('../db-lokal.local')) {
  // vite memuat ulang modul ini tiap config berubah; folder data hanya boleh dibuka satu kali per proses
  const pg = (globalThis.__dbLokal ??= new PGlite(dir));
  // settings dan shifts sudah ada di Neon; bentuknya disamakan dengan yang dipakai api.mjs
  await pg.exec(`
    create table if not exists settings (id int primary key, data jsonb not null, updated_at timestamptz not null default now());
    create table if not exists shifts (id text primary key, seq bigserial, status text, data jsonb not null);
  `);
  await pg.exec(readFileSync(path('../db/20261215_pemakaian_lot.sql'), 'utf8'));

  await pg.query('insert into settings (id, data) values (1, $1) on conflict (id) do nothing', [SETTINGS_CONTOH]);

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
