-- Catatan pemakaian material per lot/tapping dari CASPER (docs/pemakaian-casper.md). Aman dijalankan berulang.
-- Satu catatan = beberapa baris (satu per material) dengan external_id yang sama.
create table if not exists pemakaian_lot (
  id          bigserial   primary key,
  external_id text        not null,
  shift_id    text        null,                  -- null = menunggu shift Open
  jenis       text        not null default 'lot' check (jenis in ('lot', 'penyesuaian')),
  produk      text        not null,
  material    text        not null,
  kg          numeric     not null,
  lot_besar   numeric     not null,
  waktu       timestamptz not null,
  casper      jsonb       null,                  -- info furnace/charge/tapping, hanya untuk tampilan
  diterima_at timestamptz not null default now(),
  -- penyesuaian (koreksi atas shift Closed) boleh negatif
  check (jenis = 'penyesuaian' or (kg >= 0 and lot_besar > 0))
);
create unique index if not exists pemakaian_lot_lot_uq on pemakaian_lot (external_id, material) where jenis = 'lot';
create index if not exists pemakaian_lot_ext_idx on pemakaian_lot (external_id);
create index if not exists pemakaian_lot_shift_idx on pemakaian_lot (shift_id);

-- Membatalkan seluruh fitur: drop table if exists pemakaian_lot;   (tabel settings dan shifts tidak tersentuh)
