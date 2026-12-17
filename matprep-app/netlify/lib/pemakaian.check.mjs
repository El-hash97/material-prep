// Jalankan: node netlify/lib/pemakaian.check.mjs  (Postgres dalam memori, tidak menyentuh Neon)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pasangDbLokal } from '../../tools/db-lokal.mjs';
import { tandaTangan } from './sesi.mjs';

Object.assign(process.env, {
  DATABASE_URL: 'postgresql://lokal:lokal@db.localtest.me/lokal',
  INGEST_API_KEY: 'kunci-uji', CASPER_SSO_SECRET: 'rahasia-uji', SESSION_SECRET: 'sesi-uji', MATPREP_PIN: 'pin-uji',
});
const pg = await pasangDbLokal('memory://');
const { handle } = await import('../functions/api.mjs');

let cookie = '';
const panggil = async (method, path, body, headers = {}) => {
  const r = await handle(new Request(`http://localhost/api/${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  }), path);
  return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie') };
};
const kirim = (method, path, body, kunci = 'kunci-uji') => panggil(method, path, body, { Authorization: `Bearer ${kunci}` });
const catatan = (n, bahan, o = {}) => ({ externalId: `CASPER-${n}`, produk: '2TR', lotBesar: 1, waktu: '2026-12-15T08:00:00+07:00', bahan, casper: { furnace: '1', chargeNo: 5, tappingNo: n }, ...o });
const kg = async () => Object.fromEntries((await panggil('GET', 'data')).body.lot.map(r => [`${r.shiftId}/${r.material}`, r.kg]));

// --- gerbang akses ---
const now = Math.floor(Date.now() / 1000);
const token = (o = {}, secret = 'rahasia-uji') => tandaTangan({ iss: 'casper', sub: 'op', name: 'Operator', iat: now, exp: now + 120, ...o }, secret);
for (const [m, p] of [['GET', 'data'], ['PUT', 'settings'], ['POST', 'shifts'], ['POST', 'import'], ['GET', 'catatan-lot/menunggu']]) {
  assert.equal((await panggil(m, p, m === 'GET' ? undefined : {})).status, 401, `${m} ${p} tanpa sesi`);
}
const [h, , s] = token().split('.');
const ditolak = {
  'secret lain': token({}, 'salah'), kedaluwarsa: token({ exp: now - 1 }), 'iss lain': token({ iss: 'matprep' }), 'tanpa exp': token({ exp: undefined }),
  'isi diubah': `${h}.${Buffer.from('{"iss":"casper","exp":9999999999}').toString('base64url')}.${s}`, kosong: '', 'bukan teks': 5,
};
await Promise.all(Object.entries(ditolak).map(async ([k, t]) => assert.equal((await panggil('POST', 'sesi/casper', { token: t })).status, 401, k)));
assert.equal((await panggil('POST', 'sesi/pin', { pin: 'salah' })).status, 401);
assert.equal((await panggil('POST', 'sesi/pin', {})).status, 401);
const pin = await panggil('POST', 'sesi/pin', { pin: 'pin-uji' });
assert.match(pin.cookie, /HttpOnly; Secure; SameSite=Lax/);
// situs demo: TANPA_PIN=1 membuka layar, tetapi kiriman mesin dan reset tetap terkunci
process.env.TANPA_PIN = '1';
assert.equal((await panggil('GET', 'data')).status, 200, 'TANPA_PIN membuka data');
assert.equal((await panggil('POST', 'pemakaian', {})).status, 401, 'TANPA_PIN tidak membuka ingest');
assert.equal((await panggil('POST', 'reset', { pin: 'salah' })).status, 403, 'TANPA_PIN tidak membuka reset');
delete process.env.TANPA_PIN;
assert.equal((await panggil('GET', 'data')).status, 401, 'tanpa env tetap butuh sesi');
// token CASPER mentah tidak bisa dipakai sebagai cookie sesi
assert.equal((await panggil('GET', 'data', undefined, { cookie: `matprep_sesi=${token()}` })).status, 401);
const casper = await panggil('POST', 'sesi/casper', { token: token() });
assert.match(casper.cookie, /HttpOnly; Secure; SameSite=None; Partitioned/); // iframe CASPER di alamat lain
cookie = casper.cookie.split(';')[0];
assert.equal((await panggil('GET', 'data')).status, 200);

// --- ingest: kunci dan validasi ---
const satu = catatan(1, [{ material: ' carbon ', kg: 40 }, { material: 'lmc', kg: 2.4 }], { produk: '2tr' });
await panggil('PUT', 'settings', { materials: { '2TR': { Carbon: 45, LMC: 2.5 }, KAI: { 'Silicon FCD': 30 } } });
assert.equal((await panggil('POST', 'pemakaian', satu)).status, 401, 'cookie sesi bukan kunci ingest');
assert.equal((await kirim('POST', 'pemakaian', satu, 'salah')).status, 401);
assert.deepEqual((await kirim('POST', 'pemakaian', catatan(1, [{ material: 'Karbon', kg: 1 }], { produk: 'XYZ' }))).body,
  { error: 'nama_tidak_dikenal', produk: ['XYZ'], material: ['Karbon'] });
for (const buruk of [catatan(1, []), catatan(1, [{ material: 'LMC', kg: -1 }]), catatan(1, [{ material: 'LMC', kg: '2' }]), catatan(1, [{ material: 'LMC', kg: 1 }], { lotBesar: 0 }),
  catatan(1, [{ material: 'LMC', kg: 1 }], { waktu: 'kemarin' }), catatan(1, [{ material: 'LMC', kg: 1 }, { material: 'LMC', kg: 2 }]), { ...satu, externalId: '' }, 'bukan json']) {
  assert.equal((await kirim('POST', 'pemakaian', buruk)).status, 422, JSON.stringify(buruk));
}
assert.equal((await kirim('GET', 'pemakaian')).status, 404);

// --- menunggu shift, lalu ikut ke shift baru ---
assert.deepEqual((await kirim('POST', 'pemakaian', satu)).body, { status: 'created', shiftId: null, menunggu: true, penyesuaian: false, peringatan: [] });
const ulang = await kirim('POST', 'pemakaian', satu);
assert.deepEqual([ulang.status, ulang.body], [200, { status: 'duplicate' }]);
await panggil('POST', 'shifts', { id: 'A', status: 'Open', bonLines: [] });
assert.deepEqual(await kg(), { 'A/Carbon': 40, 'A/LMC': 2.4 });
const dua = await kirim('POST', 'pemakaian', catatan(2, [{ material: 'LMC', kg: 2.4 }], { waktu: '2026-12-15T08:30:00+07:00' }));
assert.deepEqual([dua.status, dua.body.shiftId, dua.body.peringatan], [201, 'A', ['LMC 2.4 kg sama dengan catatan sebelumnya (CASPER-1)']]);
// jumlah produksi: 2 tapping = 2 lot di setiap baris, walau Carbon hanya tercatat di satu tapping
assert.deepEqual((await panggil('GET', 'data')).body.lot.map(r => [r.material, r.lot, r.lotProduk]).sort(), [['Carbon', 1, 2], ['LMC', 2, 2]]);

// --- koreksi di shift Open: ditulis ulang ---
assert.equal((await kirim('PUT', 'pemakaian/CASPER-2', catatan(2, [{ material: 'LMC', kg: 3 }]))).body.status, 'updated');
assert.deepEqual(await kg(), { 'A/Carbon': 40, 'A/LMC': 5.4 });
assert.equal((await kirim('DELETE', 'pemakaian/CASPER-2')).status, 200);
assert.equal((await kirim('DELETE', 'pemakaian/CASPER-2')).status, 404);
assert.equal((await kirim('PUT', 'pemakaian/CASPER-3', catatan(3, [{ material: 'LMC', kg: 1 }]))).status, 201, 'PUT yang belum ada = dibuat');

// --- koreksi setelah shift Closed: shift A tetap, selisih masuk shift Open berikutnya ---
await panggil('PATCH', 'shifts/A', { status: 'Closed' });
await panggil('POST', 'shifts', { id: 'B', status: 'Open', bonLines: [] });
const beku = { 'A/Carbon': 40, 'A/LMC': 3.4 };
assert.equal((await kirim('PUT', 'pemakaian/CASPER-1', catatan(1, [{ material: 'Carbon', kg: 35 }, { material: 'LMC', kg: 2.4 }]))).body.penyesuaian, true);
assert.deepEqual(await kg(), { ...beku, 'B/Carbon': -5 });
await kirim('PUT', 'pemakaian/CASPER-1', catatan(1, [{ material: 'Carbon', kg: 42 }, { material: 'LMC', kg: 2.4 }])); // koreksi kedua menimpa yang pertama
assert.deepEqual(await kg(), { ...beku, 'B/Carbon': 2 });
await kirim('DELETE', 'pemakaian/CASPER-1');
assert.deepEqual(await kg(), { ...beku, 'B/Carbon': -40, 'B/LMC': -2.4 });
assert.deepEqual((await kirim('POST', 'pemakaian', satu)).body, { status: 'duplicate' }); // CASPER lanjut PUT
await kirim('PUT', 'pemakaian/CASPER-1', satu);
assert.deepEqual(await kg(), beku);

// --- daftar catatan dan hapus shift ---
const daftar = (await panggil('GET', 'catatan-lot/A')).body;
assert.deepEqual(daftar.map(c => [c.externalId, c.casper.tappingNo, c.bahan]), [
  ['CASPER-3', 3, [{ material: 'LMC', kg: 1 }]], ['CASPER-1', 1, [{ material: 'Carbon', kg: 40 }, { material: 'LMC', kg: 2.4 }]]]);
await panggil('DELETE', 'shifts/A');
assert.deepEqual(await kg(), { 'null/Carbon': 40, 'null/LMC': 3.4 });
assert.equal((await panggil('GET', 'catatan-lot/menunggu')).body.length, 2);

// --- stok opname: hanya saat tidak ada shift Open; catatan menunggu dianggap sudah termasuk ---
const opname = { id: 'O', jenis: 'opname', status: 'Closed', bonLines: [{ material: 'LMC', sisaAkhir: 80 }] };
assert.equal((await panggil('POST', 'shifts', opname)).status, 409, 'shift B masih Open');
await panggil('PATCH', 'shifts/B', { status: 'Closed' });
assert.equal((await panggil('POST', 'shifts', opname)).status, 200);
assert.deepEqual(await kg(), { 'O/Carbon': 40, 'O/LMC': 3.4 });
await panggil('POST', 'shifts', { id: 'C', status: 'Open', bonLines: [] });
assert.deepEqual(await kg(), { 'O/Carbon': 40, 'O/LMC': 3.4 }, 'tidak ikut memotong bon berikutnya');

// --- reset: wajib PIN, pengaturan tetap, cadangan bisa dipulihkan ---
const semua = async () => (await panggil('GET', 'data')).body;
const sebelum = await semua();
for (const b of [undefined, {}, { pin: 'salah' }]) assert.equal((await panggil('POST', 'reset', b)).status, 403);
assert.equal((await panggil('POST', 'reset', { pin: 'pin-uji' }, { cookie: '' })).status, 401, 'tanpa sesi');
assert.deepEqual(await semua(), sebelum, 'PIN salah tidak menghapus apa pun');
assert.equal((await panggil('POST', 'reset', { pin: 'pin-uji' })).status, 200);
assert.deepEqual(await semua(), { settings: sebelum.settings, shifts: [], lot: [] });
assert.equal((await panggil('POST', 'reset', { pin: 'pin-uji' })).status, 200); // sudah kosong: cadangan lama tetap yang terakhir
const pulih = readFileSync(new URL('../../db/pulihkan_reset.sql', import.meta.url), 'utf8');
await pg.exec(pulih);
await pg.exec(pulih);
assert.deepEqual(await semua(), sebelum, 'cadangan mengembalikan semuanya');

await pg.close();
console.log('pemakaian check OK');
