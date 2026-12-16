// Data contoh pemakaian CASPER untuk satu shift: 45 lot (tapping) dari 20 charge, TR/KAI/CRANK, furnace 1 sampai 4.
// Hanya untuk database lokal (LOCAL_DB=1).
//   node tools/isi-contoh.mjs             isi lot 1 sampai 45 (aman diulang)
//   node tools/isi-contoh.mjs --mulai=3   isi lot 3 sampai 45, bila lot 1 dan 2 sudah ada dari CASPER
//   node tools/isi-contoh.mjs --hapus     hapus lagi, lakukan sebelum shift ditutup
// Server MatPrep harus menyala di port 5999 (port lain: --port=5998).
import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url)));
if (process.env.LOCAL_DB !== '1') {
  console.error('Dibatalkan: LOCAL_DB=1 tidak ada di .env.local, server bisa saja memakai database produksi.');
  process.exit(1);
}

const opsi = (nama, bawaan) => Number(process.argv.find(a => a.startsWith(`--${nama}=`))?.split('=')[1] ?? bawaan);
const hapus = process.argv.includes('--hapus');
const port = opsi('port', 5999);
const mulai = hapus ? 1 : opsi('mulai', 1);
const URL_API = `http://localhost:${port}/api/pemakaian`;

// Dua material pertama dicatat per charge (tapping pertama), sisanya per tapping. CASPER mengirim TR sebagai 2TR.
const KOLOM = {
  '2TR':   ['Carbon', 'Silicon', 'LMC', 'Inocarb', 'Antimon (Sb)', 'Fe Sulfur'],
  'KAI':   ['Carbon', 'Silicon FCD', 'Mg Denodule', 'Superseed', 'Sn', 'Cu'],
  'CRANK': ['Carbon', 'Silicon FCD', 'Mg Lamet', 'Ultraseed CE Inoculant', 'Sn', 'Cu'],
};
// [furnace, charge, produk, [kg per charge], [kg per tapping], …]
const CHARGE = [
  ['1', 1, '2TR',   [45, 30], [2.5, 1.3, 0.25, 0.5], [2.4, 1.2, 0.25, 0.5]],
  ['2', 1, '2TR',   [43, 31], [2.6, 1.3, 0.24, 0.5], [2.5, 1.2, 0.25, 0.4], [2.4, 1.3, 0.25, 0.5]],
  ['3', 1, 'KAI',   [44, 29], [8, 3, 2, 3.9], [8.2, 3.1, 1.9, 4], [7.9, 2.9, 2, 3.8]],
  ['4', 1, '2TR',   [47, 29], [2.5, 1.3, 0.26, 0.6], [2.3, 1.2, 0.25, 0.5]],
  ['1', 2, '2TR',   [46, 30], [2.4, 1.2, 0.25, 0.5], [2.5, 1.3, 0.24, 0.5]],
  ['2', 2, '2TR',   [56, 30], [2.5, 1.3, 0.25, 0.5], [2.6, 1.2, 0.25, 0.4], [2.4, 1.2, 0.26, 0.5]],
  ['3', 2, '2TR',   [44, 32], [2.5, 1.2, 0.25, 0.5], [3.3, 1.3, 0.25, 0.5]],
  ['4', 2, 'CRANK', [46, 30], [6, 3, 2, 3.9], [6.2, 2.8, 2, 3.8]],
  ['1', 3, '2TR',   [45, 31], [2.4, 1.2, 0.24, 0.5], [2.5, 1.3, 0.25, 0.6]],
  ['2', 3, '2TR',   [43, 30], [2.3, 1.3, 0.25, 0.5], [2.4, 1.2, 0.4, 0.5]],
  ['3', 3, 'KAI',   [46, 30], [7.8, 3, 2.1, 3.9], [9.6, 3.2, 2, 4]],
  ['4', 3, '2TR',   [45, 29], [2.5, 1.2, 0.25, 0.5], [2.4, 1.3, 0.25, 0.5], [2.5, 1.2, 0.26, 0.4]],
  ['1', 4, '2TR',   [34, 30], [2.4, 1.3, 0.25, 0.5], [2.5, 1.2, 0.25, 0.5]],
  ['2', 4, '2TR',   [46, 31], [2.3, 1.2, 0.24, 0.5], [2.4, 1.3, 0.25, 0.5]],
  ['3', 4, '2TR',   [44, 30], [2.5, 1.2, 0.25, 0.6], [2.4, 1.2, 0.25, 0.5]],
  ['4', 4, 'KAI',   [47, 31], [8, 2.9, 2, 3.9], [8.1, 3, 1.9, 3.8]],
  ['1', 5, '2TR',   [45, 38], [2.5, 1.3, 0.25, 0.5], [2.3, 1.2, 0.26, 0.5]],
  ['2', 5, '2TR',   [46, 30], [2.4, 1.2, 0.25, 0.5], [2.5, 1.3, 0.25, 0.4]],
  ['3', 5, '2TR',   [44, 29], [2.4, 1.2, 0.24, 0.5], [2.5, 1.2, 0.25, 0.5], [2.1, 1.3, 0.25, 0.5]],
  ['4', 5, '2TR',   [45, 30], [2.4, 1.2, 0.25, 0.5], [2.5, 1.3, 0.25, 0.5]],
];
const LOT = CHARGE.flatMap(([furnace, chargeNo, produk, perCharge, ...tapping]) =>
  tapping.map((kg, i) => ({ furnace, chargeNo, produk, kg: [...(i === 0 ? perCharge : [0, 0]), ...kg] })));

const sekarang = Date.now();
let berhasil = 0, menunggu = false;
for (let no = mulai; no <= LOT.length; no++) {
  const { furnace, chargeNo, produk, kg } = LOT[no - 1];
  // satu lot per menit dan berakhir sekarang, supaya tapping baru dari CASPER tampil di ujung kanan grafik
  const waktu = new Date(sekarang - (LOT.length - no) * 60_000);
  const externalId = `CONTOH-${String(no).padStart(2, '0')}`;
  const r = await fetch(hapus ? `${URL_API}/${externalId}` : URL_API, {
    method: hapus ? 'DELETE' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.INGEST_API_KEY}` },
    body: hapus ? undefined : JSON.stringify({
      externalId, produk, lotBesar: 1, waktu: waktu.toISOString(),
      bahan: KOLOM[produk].map((material, k) => ({ material, kg: kg[k] })).filter(b => b.kg > 0),
      casper: { productionDt: new Date(sekarang).toLocaleDateString('sv-SE'), furnace, chargeNo, tappingNo: no },
    }),
  }).catch(() => { console.error(`MatPrep belum menyala di port ${port}.`); process.exit(1); });
  const b = await r.json();
  if (r.ok && b.status !== 'duplicate') berhasil++;
  else if (!r.ok && r.status !== 404) console.error(externalId, r.status, JSON.stringify(b));
  menunggu ||= b.menunggu === true;
}
console.log(`${berhasil} lot contoh ${hapus ? 'dihapus' : 'masuk'}.${!hapus && berhasil < LOT.length - mulai + 1 ? ' Sisanya sudah ada atau gagal (lihat pesan di atas).' : ''}`);
if (menunggu) console.log('Belum ada shift terbuka: datanya menunggu dan ikut ke bon berikutnya yang disimpan.');
