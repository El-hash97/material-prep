# Pemakaian material dari CASPER

CASPER (Melting Input) mengirim pemakaian material per tapping. MatPrep menyimpannya di tabel `pemakaian_lot`
dan mengurangi stok berjalan. Kode: `matprep-app/netlify/lib/pemakaian.mjs` (catatan) dan `sesi.mjs` (pintu masuk).

## Endpoint

Header: `Authorization: Bearer <INGEST_API_KEY>`.

| Request | Hasil |
|---|---|
| `POST /api/pemakaian` | `201 created`; `externalId` yang sudah ada = `200 {"status":"duplicate"}` dan stok tidak berubah |
| `PUT /api/pemakaian/:externalId` | mengganti seluruh isi catatan |
| `DELETE /api/pemakaian/:externalId` | membatalkan catatan; tidak dikenal = `404` |
| kunci salah / nama produk atau material tidak ada di Pengaturan | `401` / `422` |

```json
{
  "externalId": "CASPER-1234", "produk": "2TR", "lotBesar": 1, "waktu": "2026-12-15T08:12:00+07:00",
  "bahan": [{ "material": "Carbon", "kg": 12.5 }],
  "casper": { "furnace": "1", "chargeNo": 5, "tappingNo": 2 }
}
```

`casper` disimpan apa adanya untuk tampilan dan tidak pernah ditolak.

## Aturan shift

- Catatan masuk ke shift *Open*. Bila tidak ada, catatan **menunggu** dan ikut ke bon berikutnya yang disimpan.
- Shift *Closed* tidak pernah berubah. Koreksi atau pembatalan catatannya menjadi **penyesuaian** (boleh minus) di shift
  *Open*, atau menunggu bon berikutnya.
- Tutup Shift mengisi pemakaian dari CASPER; operator tetap bisa mengubahnya.
- Menghapus shift tidak menghapus catatan CASPER; catatannya kembali menunggu.

## Pintu masuk

Semua data butuh sesi (cookie `HttpOnly`). Ada dua cara masuk: token dari CASPER (`/#casper_token=<JWT>`, HS256, `iss=casper`,
wajib `exp`) atau PIN. `/api/pemakaian` tidak memakai sesi, hanya Bearer.

| Env | Isi |
|---|---|
| `INGEST_API_KEY`, `CASPER_SSO_SECRET` | sama dengan `backend\.env` CASPER |
| `SESSION_SECRET` | acak, khusus MatPrep |
| `MATPREP_PIN` | PIN untuk pengguna tanpa akun CASPER |

## Uji lokal tanpa Neon

`matprep-app/.env.local` (tidak ikut git) berisi `LOCAL_DB=1` dan empat env di atas. Dengan itu `npm run dev` memakai database
di folder `matprep-app/db-lokal.local/`; Neon tidak disentuh. Pengaturan contoh dan "Silicon FCD" diisi otomatis saat folder itu
baru dibuat. Untuk mulai dari kosong: matikan server, lalu hapus folder itu.

Cek otomatis di `matprep-app`: `node netlify/lib/pemakaian.check.mjs` dan `node src/lib/dashboard.check.mjs`.

## Memasang di produksi

Merge ke `main` langsung men-deploy Netlify, jadi urutannya penting:

1. Jalankan `matprep-app/db/20261215_pemakaian_lot.sql` di Neon.
2. Isi empat env di Netlify. Tanpa `SESSION_SECRET` tidak ada yang bisa masuk.
3. Tambahkan "Silicon FCD" (KAI, CRANK) di Pengaturan, lalu tekan **Simpan Pengaturan**.
4. Merge.

## Menghapus lagi

1. Matikan pengiriman di CASPER (`ENABLED = 'N'`).
2. *Revert* PR di GitHub; Netlify men-deploy versi lama.
3. Opsional: hapus tabel `pemakaian_lot` (perintahnya di baris terakhir berkas migrasi).

Tabel `settings` dan `shifts` tidak diubah migrasi. Dua hal yang perlu diketahui:

- Shift yang ditutup selama fitur aktif tetap menyimpan angka pemakaian dari CASPER.
- Setelah *revert*, MatPrep kembali terbuka tanpa PIN, seperti sebelum fitur ini.

## Belum diuji

Neon dan Netlify sungguhan (hanya PGlite lokal), serta beberapa kiriman yang datang bersamaan.
