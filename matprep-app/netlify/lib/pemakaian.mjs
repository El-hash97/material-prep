// Catatan pemakaian per lot/tapping dari aplikasi lain (CASPER). Kontrak: docs/pemakaian-casper.md
import { DEFAULT_SETTINGS, PRODUCTS } from '../../src/constants/defaults.js';

const norm = s => String(s ?? '').trim().toLowerCase();
const bulat = n => Math.round(n * 1e6) / 1e6;
const angka = n => typeof n === 'number' && Number.isFinite(n);
const balas = (status, body) => ({ status, body });
const salah = detail => ({ galat: balas(422, { error: 'payload_tidak_valid', detail }) });

// body POST/PUT -> { isi } dengan ejaan nama dari Settings, atau { galat }
export function validasi(body, settings) {
  if (!body || typeof body !== 'object') return salah('body harus JSON');
  const lotBesar = body.lotBesar;
  if (!angka(lotBesar) || lotBesar <= 0) return salah('lotBesar harus angka > 0');
  if (!Array.isArray(body.bahan) || !body.bahan.length) return salah('bahan tidak boleh kosong');
  const waktu = body.waktu === undefined ? new Date() : new Date(body.waktu);
  if (isNaN(waktu)) return salah('waktu bukan tanggal yang valid');

  const produk = PRODUCTS.find(p => norm(p) === norm(body.produk));
  const nama = new Map(Object.values(settings.materials).flatMap(m => Object.keys(m)).map(m => [norm(m), m]));
  const asing = [], bahan = [], dipakai = new Set();
  for (const b of body.bahan) {
    const material = nama.get(norm(b?.material));
    if (!material) { asing.push(String(b?.material ?? '')); continue; }
    if (dipakai.has(material)) return salah(`material ${material} muncul dua kali`);
    dipakai.add(material);
    const lot = b.lotBesar ?? lotBesar;
    if (!angka(b.kg) || b.kg < 0) return salah(`kg ${material} harus angka >= 0`);
    if (!angka(lot) || lot <= 0) return salah(`lotBesar ${material} harus angka > 0`);
    bahan.push({ material, kg: b.kg, lot });
  }
  if (!produk || asing.length) {
    return { galat: balas(422, { error: 'nama_tidak_dikenal', produk: produk ? [] : [String(body.produk ?? '')], material: asing }) };
  }
  const casper = body.casper && typeof body.casper === 'object' && !Array.isArray(body.casper) ? body.casper : null;
  return { isi: { produk, waktu: waktu.toISOString(), casper, bahan } };
}

// Baris yang harus ditulis. beku = baris catatan ini di shift Closed (tidak diubah); isi null = hapus.
// Tanpa baris beku: catatan ditulis apa adanya. Dengan baris beku: hanya selisihnya, sebagai penyesuaian.
export function susunBaris(beku, isi) {
  const target = (isi?.bahan ?? []).map(b => ({ jenis: 'lot', produk: isi.produk, ...b }));
  if (!beku.length) return target;
  const selisih = new Map();
  const tambah = (r, tanda) => {
    const k = `${r.produk}|${r.material}`;
    const s = selisih.get(k) ?? { jenis: 'penyesuaian', produk: r.produk, material: r.material, kg: 0, lot: 0 };
    s.kg = bulat(s.kg + tanda * r.kg);
    s.lot = bulat(s.lot + tanda * r.lot);
    selisih.set(k, s);
  };
  target.forEach(r => tambah(r, 1));
  beku.forEach(r => tambah(r, -1));
  return [...selisih.values()].filter(s => s.kg !== 0 || s.lot !== 0);
}

// Material dengan kg persis sama dengan catatan sebelumnya: kemungkinan satu pemakaian terkirim dua kali. Tidak menolak.
async function peringatanKembar(sql, externalId, isi) {
  const lalu = await sql`select distinct on (material) material, kg::float8 as kg, external_id from pemakaian_lot
    where jenis = 'lot' and external_id <> ${externalId} and waktu <= ${isi.waktu}::timestamptz order by material, waktu desc, id desc`;
  return isi.bahan
    .map(b => [b, lalu.find(l => l.material === b.material && l.kg === b.kg)])
    .filter(([, l]) => l)
    .map(([b, l]) => `${b.material} ${b.kg} kg sama dengan catatan sebelumnya (${l.external_id})`);
}

export async function tanganiPemakaian(sql, method, idPath, body) {
  const externalId = String((method === 'POST' ? body?.externalId : idPath) ?? '').trim();
  if (!externalId || externalId.length > 200) return salah('externalId wajib diisi (maks. 200 karakter)').galat;

  let isi = null;
  if (method !== 'DELETE') {
    const [s] = await sql`select data from settings where id = 1`;
    const v = validasi(body, s?.data ?? DEFAULT_SETTINGS);
    if (v.galat) return v.galat;
    isi = v.isi;
  }

  // ponytail: baca lalu tulis tanpa kunci baris. CASPER mengirim satu per satu; POST kembar yang bersamaan tetap
  // dicegah index unik. Pakai transaksi interaktif bila kelak ada beberapa pengirim untuk externalId yang sama.
  const lama = await sql`select p.shift_id, p.produk, p.material, p.kg::float8 as kg, p.lot_besar::float8 as lot, p.waktu, p.casper, s.status
    from pemakaian_lot p left join shifts s on s.id = p.shift_id where p.external_id = ${externalId}`;
  if (method === 'POST' && lama.length) return balas(200, { status: 'duplicate' });
  if (method === 'DELETE' && !lama.length) return balas(404, { error: 'tidak_ditemukan' });

  const beku = lama.filter(r => r.status === 'Closed');
  const hidup = lama.filter(r => r.status !== 'Closed');
  const [open] = await sql`select id from shifts where status = 'Open' order by seq desc limit 1`;
  const shiftId = hidup[0]?.shift_id ?? open?.id ?? null;
  const waktu = isi?.waktu ?? new Date(lama[0].waktu).toISOString();
  const casper = JSON.stringify(isi?.casper ?? lama[0]?.casper ?? null);
  const peringatan = isi ? await peringatanKembar(sql, externalId, isi) : [];

  await sql.transaction([
    sql`delete from pemakaian_lot p where p.external_id = ${externalId}
        and not exists (select 1 from shifts s where s.id = p.shift_id and s.status = 'Closed')`,
    ...susunBaris(beku, isi).map(r => sql`insert into pemakaian_lot (external_id, shift_id, jenis, produk, material, kg, lot_besar, waktu, casper)
        values (${externalId}, ${shiftId}, ${r.jenis}, ${r.produk}, ${r.material}, ${r.kg}, ${r.lot}, ${waktu}, nullif(${casper}::jsonb, 'null'::jsonb))`),
  ]);

  if (method === 'DELETE') return balas(200, { status: 'deleted', penyesuaian: beku.length > 0 });
  return balas(lama.length ? 200 : 201, {
    status: lama.length ? 'updated' : 'created', shiftId, menunggu: shiftId === null, penyesuaian: beku.length > 0, peringatan,
  });
}

// Ringkasan untuk layar: jumlah kg per shift, produk, material (penyesuaian ikut dijumlahkan).
// lot = lot yang memakai material itu; lotProduk = semua lot produk itu di shift tersebut (satu tapping dihitung sekali).
export const ringkasanLot = sql => sql`with per_tapping as (
    select shift_id, produk, max(lot_besar) as n from pemakaian_lot where jenis = 'lot' group by shift_id, produk, external_id
  ), produksi as (select shift_id, produk, sum(n) as lot from per_tapping group by shift_id, produk)
  select p.shift_id as "shiftId", p.produk, p.material, sum(p.kg)::float8 as kg, sum(p.lot_besar)::float8 as lot,
    coalesce(max(d.lot), 0)::float8 as "lotProduk"
  from pemakaian_lot p left join produksi d on coalesce(d.shift_id, '') = coalesce(p.shift_id, '') and d.produk = p.produk
  group by p.shift_id, p.produk, p.material`;

// Daftar catatan satu shift, terbaru di depan; id 'menunggu' = belum punya shift.
export const daftarCatatan = (sql, id) => sql`select external_id as "externalId", jenis, produk, waktu, casper,
    json_agg(json_build_object('material', material, 'kg', kg::float8) order by id) as bahan
  from pemakaian_lot where shift_id is not distinct from ${id === 'menunggu' ? null : id}::text
  group by external_id, jenis, produk, waktu, casper order by waktu desc, min(id) desc limit 200`;
