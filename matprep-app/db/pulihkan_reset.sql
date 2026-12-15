-- Mengembalikan isi Reset Data terakhir (tabel cadangan_reset). Aman dijalankan berulang: baris yang sudah ada dilewati.
-- Jalankan sebelum membuat bon baru; bila sudah ada bon Open baru, tutup dulu supaya tidak ada dua shift Open.
insert into shifts
select r.* from cadangan_reset c, jsonb_populate_recordset(null::shifts, c.data->'shifts') r
where c.id = (select max(id) from cadangan_reset) on conflict do nothing;

insert into pemakaian_lot
select r.* from cadangan_reset c, jsonb_populate_recordset(null::pemakaian_lot, c.data->'pemakaian_lot') r
where c.id = (select max(id) from cadangan_reset) on conflict do nothing;
