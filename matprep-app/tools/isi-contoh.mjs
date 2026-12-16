// Data contoh pemakaian CASPER: 20 charge, 3 produk, 4 furnace. Hanya untuk database lokal (LOCAL_DB=1).
//   node tools/isi-contoh.mjs           isi (aman diulang)
//   node tools/isi-contoh.mjs --hapus   hapus lagi, lakukan sebelum shift ditutup
// Server MatPrep harus menyala di port 5999 (port lain: --port=5998).
import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url)));
if (process.env.LOCAL_DB !== '1') {
  console.error('Dibatalkan: LOCAL_DB=1 tidak ada di .env.local, server bisa saja memakai database produksi.');
  process.exit(1);
}

const hapus = process.argv.includes('--hapus');
const port = process.argv.find(a => a.startsWith('--port='))?.slice(7) ?? '5999';
const URL_API = `http://localhost:${port}/api/pemakaian`;

const KOLOM = {
  '2TR':   ['Carbon', 'Silicon', 'LMC', 'Inocarb', 'Antimon (Sb)', 'Fe Sulfur'],
  'KAI':   ['Carbon', 'Silicon FCD', 'Mg Denodule', 'Superseed', 'Sn', 'Cu'],
  'CRANK': ['Carbon', 'Silicon FCD', 'Mg Lamet', 'Ultraseed CE Inoculant', 'Sn', 'Cu'],
};
// [hari lalu, furnace, charge, produk, kg sesuai KOLOM]. Charge yang muncul dua kali = tapping kedua, tanpa Carbon dan Silicon.
const TAPPING = [
  [2, '1', 1, '2TR',   [45, 30, 2.5, 1.3, 0.25, 0.5]],
  [2, '1', 1, '2TR',   [0, 0, 2.4, 1.2, 0.25, 0]],
  [2, '2', 1, 'KAI',   [44, 29, 8, 3, 2, 4]],
  [2, '3', 1, '2TR',   [43, 31, 2.6, 1.3, 0.24, 0.5]],
  [2, '4', 1, 'CRANK', [46, 30, 6, 3, 2, 4]],
  [2, '1', 2, '2TR',   [47, 29, 2.5, 1.4, 0.26, 0.6]],
  [2, '2', 2, 'KAI',   [46, 30, 8.2, 3.1, 1.9, 4.1]],
  [2, '3', 2, '2TR',   [56, 30, 2.5, 1.3, 0.25, 0.5]],
  [2, '3', 2, '2TR',   [0, 0, 2.3, 1.2, 0.25, 0]],
  [2, '1', 3, '2TR',   [44, 32, 2.7, 1.3, 0.25, 0.4]],
  [2, '2', 3, '2TR',   [45, 30, 2.5, 1.2, 0.4, 0.5]],
  [2, '4', 2, 'KAI',   [45, 31, 7.8, 2.9, 2.1, 4]],
  [1, '1', 1, '2TR',   [46, 28, 2.4, 1.3, 0.25, 0.5]],
  [1, '3', 1, 'CRANK', [38, 29, 6.2, 2.8, 2, 3.9]],
  [1, '2', 1, '2TR',   [45, 30, 3.3, 1.3, 0.24, 0.5]],
  [1, '2', 1, '2TR',   [0, 0, 2.5, 1.3, 0.25, 0]],
  [1, '4', 1, 'KAI',   [47, 30, 9.6, 3, 2, 4.2]],
  [1, '1', 2, '2TR',   [34, 30, 2.5, 1.3, 0.25, 0.5]],
  [1, '3', 2, '2TR',   [44, 31, 2.6, 1.4, 0.26, 0.5]],
  [1, '2', 2, 'KAI',   [43, 29, 8, 3.2, 2, 3.8]],
  [1, '1', 3, '2TR',   [46, 38, 2.5, 1.3, 0.25, 0.6]],
  [1, '1', 3, '2TR',   [0, 0, 2.6, 1.2, 0.25, 0]],
  [1, '4', 2, 'CRANK', [45, 31, 5.8, 3.1, 2.1, 4]],
  [1, '3', 3, '2TR',   [45, 30, 2.5, 1.3, 0.25, 0.5]],
];

const noTap = {};
let berhasil = 0, menunggu = false, kirim = 0;
for (const [i, [lalu, furnace, chargeNo, produk, kg]] of TAPPING.entries()) {
  const tappingNo = (noTap[lalu] = (noTap[lalu] ?? 0) + 1);
  const waktu = new Date();
  waktu.setDate(waktu.getDate() - lalu);
  waktu.setHours(6, (tappingNo - 1) * 80, 0, 0);
  const productionDt = waktu.toLocaleDateString('sv-SE'); // YYYY-MM-DD waktu lokal
  const externalId = `CONTOH-${String(i + 1).padStart(2, '0')}`;
  const r = await fetch(hapus ? `${URL_API}/${externalId}` : URL_API, {
    method: hapus ? 'DELETE' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.INGEST_API_KEY}` },
    body: hapus ? undefined : JSON.stringify({
      externalId, produk, lotBesar: 1, waktu: waktu.toISOString(),
      bahan: KOLOM[produk].map((material, k) => ({ material, kg: kg[k] })).filter(b => b.kg > 0),
      casper: { productionDt, furnace, chargeNo, tappingNo },
    }),
  }).catch(() => { console.error(`MatPrep belum menyala di port ${port}.`); process.exit(1); });
  const b = await r.json();
  kirim++;
  if (r.ok && b.status !== 'duplicate') berhasil++;
  else if (!r.ok && r.status !== 404) console.error(externalId, r.status, JSON.stringify(b));
  menunggu ||= b.menunggu === true;
}
console.log(`${berhasil} dari ${kirim} tapping contoh ${hapus ? 'dihapus' : 'masuk'}.${berhasil < kirim ? ' Sisanya sudah pernah diproses atau gagal (lihat pesan di atas).' : ''}`);
if (menunggu) console.log('Belum ada shift terbuka: datanya menunggu dan ikut ke bon berikutnya yang disimpan.');
