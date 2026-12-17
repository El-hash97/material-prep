import { neon } from '@neondatabase/serverless';
import { bacaSesi, kunciIngestSah, masuk } from '../lib/sesi.mjs';
import { tanganiPemakaian, ringkasanLot, daftarCatatan } from '../lib/pemakaian.mjs';

// Satu-satunya tempat yang bicara ke Neon. DATABASE_URL hanya ada di env Netlify / Vercel.
// Dipakai Netlify (default export di bawah) dan Vercel (api/index.js memanggil handle()).
const sql = neon(process.env.DATABASE_URL);

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

// path: bagian setelah /api/, mis. 'data' atau 'shifts/<id>'
export async function handle(req, path) {
  const [res, rawId] = path.split('/').filter(Boolean);
  let id;
  try { id = rawId && decodeURIComponent(rawId); } catch { return json({ error: 'not found' }, 404); }
  const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await req.json().catch(() => null) : null;

  try {
    // Kiriman mesin (CASPER): Bearer key, bukan sesi.
    if (res === 'pemakaian') {
      if (!kunciIngestSah(req)) return json({ error: 'tidak_berwenang' }, 401);
      if (!(req.method === 'POST' && !id) && !(['PUT', 'DELETE'].includes(req.method) && id)) return json({ error: 'not found' }, 404);
      const r = await tanganiPemakaian(sql, req.method, id, body);
      return json(r.body, r.status);
    }

    if (req.method === 'POST' && res === 'sesi') {
      const cookie = await masuk(id, body);
      return cookie ? json({ ok: true }, 200, { 'Set-Cookie': cookie }) : json({ error: 'tidak_berwenang' }, 401);
    }

    // Semua endpoint layar di bawah ini butuh sesi. TANPA_PIN=1 (khusus situs demo) membukanya untuk siapa saja yang punya tautan.
    if (!bacaSesi(req) && process.env.TANPA_PIN !== '1') return json({ error: 'perlu_masuk' }, 401);

    if (req.method === 'GET' && res === 'catatan-lot' && id) return json(await daftarCatatan(sql, id));

    if (req.method === 'GET' && res === 'data') {
      const [s] = await sql`select data from settings where id = 1`;
      const shifts = await sql`select data from shifts order by seq desc`;
      return json({ settings: s?.data ?? null, shifts: shifts.map(r => r.data), lot: await ringkasanLot(sql) });
    }

    if (req.method === 'PUT' && res === 'settings' && body) {
      await sql`insert into settings (id, data) values (1, ${JSON.stringify(body)}::jsonb)
                on conflict (id) do update set data = excluded.data, updated_at = now()`;
      return json({ ok: true });
    }

    if (req.method === 'POST' && res === 'shifts' && body?.id) {
      const opname = body.jenis === 'opname';
      if (opname && (await sql`select 1 from shifts where status = 'Open' limit 1`).length) return json({ error: 'shift_masih_open' }, 409);
      await sql`insert into shifts (id, status, data) values (${body.id}, ${body.status ?? null}, ${JSON.stringify(body)}::jsonb)
                on conflict (id) do nothing`;
      // catatan yang datang saat tidak ada shift Open ikut ke shift baru ini; pada stok opname sudah termasuk dalam hasil hitung fisik
      if (body.status === 'Open' || opname) await sql`update pemakaian_lot set shift_id = ${body.id} where shift_id is null`;
      return json({ ok: true });
    }

    if (req.method === 'PATCH' && res === 'shifts' && id && body) {
      await sql`update shifts set data = data || ${JSON.stringify(body)}::jsonb,
                status = coalesce(${body.status ?? null}, status) where id = ${id}`;
      return json({ ok: true });
    }

    if (req.method === 'DELETE' && res === 'shifts' && id) {
      // catatan lot tidak ikut terhapus: kembali menunggu shift berikutnya
      await sql.transaction([
        sql`update pemakaian_lot set shift_id = null where shift_id = ${id}`,
        sql`delete from shifts where id = ${id}`,
      ]);
      return json({ ok: true });
    }

    // Kosongkan bon dan catatan CASPER (pengaturan tetap). Wajib PIN; isinya pindah ke cadangan_reset (db/pulihkan_reset.sql).
    // Satu perintah hapus + simpan: kiriman CASPER yang datang bersamaan tidak bisa terhapus tanpa cadangan.
    if (req.method === 'POST' && res === 'reset') {
      if (!(await masuk('pin', body))) return json({ error: 'pin_salah' }, 403);
      await sql.transaction([
        sql`create table if not exists cadangan_reset (id bigserial primary key, dibuat_at timestamptz not null default now(), data jsonb not null)`,
        sql`with s as (delete from shifts returning *), l as (delete from pemakaian_lot returning *)
            insert into cadangan_reset (data) select jsonb_build_object(
              'shifts', coalesce((select jsonb_agg(to_jsonb(s)) from s), '[]'),
              'pemakaian_lot', coalesce((select jsonb_agg(to_jsonb(l)) from l), '[]'))
            where exists (select 1 from s) or exists (select 1 from l)`,
      ]);
      return json({ ok: true });
    }

    // Impor sekali dari localStorage: hanya jika database masih kosong.
    if (req.method === 'POST' && res === 'import' && body) {
      const [{ n }] = await sql`select (select count(*) from settings) + (select count(*) from shifts) as n`;
      if (Number(n) > 0) return json({ imported: false });
      if (body.settings) await sql`insert into settings (id, data) values (1, ${JSON.stringify(body.settings)}::jsonb)`;
      // localStorage menyimpan terbaru di depan; insert dari yang terlama agar urutan seq benar.
      for (const s of [...(body.shifts ?? [])].reverse()) {
        await sql`insert into shifts (id, status, data) values (${s.id}, ${s.status ?? null}, ${JSON.stringify(s)}::jsonb) on conflict (id) do nothing`;
      }
      return json({ imported: true });
    }

    return json({ error: 'not found' }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: 'database error' }, 500);
  }
}

export default req => handle(req, new URL(req.url).pathname.replace(/^\/api\/?/, ''));

export const config = { path: '/api/*' };
