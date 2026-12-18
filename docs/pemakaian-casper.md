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

## Grafik per lot dan batas pemakaian

Kartu **Pemakaian dari CASPER** (Dashboard dan Tutup Shift) menampilkan semua material dari satu produk sekaligus, satu kartu grafik
garis per material, urut seperti di Pengaturan. Tombol produk selalu urut TR, KAI, CRANK, dan TR terpilih saat dibuka (tanpa lot TR: produk pertama yang ada). Kartu dengan lot di luar batas bergaris tepi merah dan menyebut no. lotnya. Tabel lama ada
di tombol **Tabel**. Kode: `src/components/GrafikLot.jsx`, hitungannya `grafikLot` dan `statusLot` di `src/lib/calc.js`.

- Satu titik = satu tapping = satu lot besar, sampai sekitar 45 per shift. Sumbu X hanya no. tapping CASPER, yang mulai lagi dari 1 tiap
  shift; waktunya terlihat saat titik disentuh. Ini bukan no. lot Moulding.
- 2TR dan 1TR digabung sebagai **TR** di kartu ini dan di batasnya (tersimpan di kunci `2TR`). Buat Bon, stok, dan Riwayat tetap memisahkannya.
- Isinya hanya lot di shift itu. Koreksi shift tertutup hanya ada di Tabel.
- Lot yang tidak memakai material itu (0 kg) tidak punya titik dan tidak dinilai terhadap batas.
- Batas min dan maks diatur per produk dan material di **Pengaturan → Batas Pemakaian per Lot**, tersimpan di `settings.batasLot`
  (kg, 0 = tanpa batas). Nilai tepat di batas masih aman. Maks yang lebih kecil dari min tidak bisa disimpan.
- Batas baru berlaku setelah **Simpan Pengaturan**. Tombolnya menempel di bawah layar, pindah menu dengan perubahan yang belum disimpan
  ditanya dulu, dan tulisan "berhasil disimpan" baru muncul setelah server menjawab.
- Batas ini hanya menandai grafik; stok, bon, dan batas minimum stok tidak terpengaruh. **Reset ke Default** ikut menghapusnya.

## Pemakaian harian dan produksi hari ini

Kartu **Pemakaian harian** di Dashboard (hitungannya `usageToday` di `src/lib/dashboard.js`):

- "Hari ini" = semua bon bertanggal hari ini, Red dan White dijumlahkan. 2TR dan 1TR digabung sebagai TR.
- Produksi = lot besar (tapping) yang tercatat dari CASPER dibanding lot rencana bon; pcs = lot × rasio konversi × pcs per lot kecil.
  Bon Closed tanpa catatan CASPER memakai lot rencananya. Tapping yang tidak punya catatan material tidak terhitung.
- Tiap material satu batang mendatar terhadap **gentani** (garis tebal = 100%, garis tipis = ambang waspada), urut dari % tertinggi dan
  dibagi warna per produk. Pemakaian dari shift tanpa
  catatan CASPER tampil abu-abu ("Tanpa rincian produk").
- Gentani berjalan selama shift masih *Open*, tidak menunggu Tutup Shift: batas kg = kebutuhan per lot besar di Pengaturan × lot yang sudah
  tercatat memakai material itu (`gentaniUsage` di `src/lib/calc.js`). Material yang diisi sekali per charge, misalnya Carbon, hanya
  menghitung tapping yang membawa catatannya. Tanpa catatan CASPER, material baru terhitung setelah shift ditutup dengan pemakaian aktual.
- Dashboard mengambil data terbaru sendiri tiap menit selama layarnya terlihat. CASPER mengirim tiap 5 menit. Dashboard dibuka pada rentang 1 Hari, tanpa grafik per hari. Pilih 7 atau 30 Hari untuk menampilkannya, lalu klik material.
- Jumlah lot berasal dari `lotProduk` di `GET /api/data` (tanpa perubahan tabel).

## Stok Saat Ini dan Reset Data

**Stok Saat Ini** (Buat Bon, hanya saat tidak ada shift *Open*) menyimpan hasil hitung fisik sebagai catatan *Closed* dengan
`jenis: "opname"` di tabel `shifts`. Bon berikutnya dikurangi stok itu. Catatan ini tampil di Riwayat, tetapi tidak dihitung sebagai bon.
Pemakaian CASPER yang sedang menunggu ikut ke catatan ini karena dianggap sudah termasuk dalam hasil hitung; pemakaian itu tidak masuk
KPI Pemakaian dan Gentani di Dashboard.

**Reset Data** (Pengaturan, wajib PIN) mengosongkan `shifts` dan `pemakaian_lot` untuk semua pengguna. `settings` tidak berubah.
Isinya disimpan dulu di tabel `cadangan_reset`, yang dibuat otomatis saat reset pertama. Untuk mengembalikan reset terakhir, jalankan
`matprep-app/db/pulihkan_reset.sql` di Neon sebelum membuat bon baru. Tidak ada tombol pemulihan di layar.

Reset tidak menyentuh CASPER. Tapping lama tidak dikirim ulang, tetapi tapping yang diubah di CASPER sesudah reset tercatat lagi dengan
jumlah penuh.

## Pintu masuk

Semua data butuh sesi (cookie `HttpOnly`). Ada dua cara masuk: token dari CASPER (`/#casper_token=<JWT>`, HS256, `iss=casper`,
wajib `exp`) atau PIN. `/api/pemakaian` tidak memakai sesi, hanya Bearer.
Cookie dari token CASPER memakai `SameSite=None; Partitioned` supaya MatPrep tetap masuk di dalam iframe CASPER yang beralamat lain;
cookie dari PIN tetap `SameSite=Lax`.

| Env | Isi |
|---|---|
| `INGEST_API_KEY`, `CASPER_SSO_SECRET` | sama dengan `backend\.env` CASPER |
| `SESSION_SECRET` | acak, khusus MatPrep |
| `MATPREP_PIN` | PIN untuk pengguna tanpa akun CASPER; juga wajib untuk Reset Data |
| `TANPA_PIN` | `1` = siapa pun yang punya tautan bisa melihat dan mengubah data tanpa masuk. **Hanya untuk situs demo**, jangan di produksi |

## Uji lokal tanpa Neon

`matprep-app/.env.local` (tidak ikut git) berisi `LOCAL_DB=1` dan empat env di atas. Dengan itu `npm run dev` memakai database
di folder `matprep-app/db-lokal.local/`; Neon tidak disentuh. Pengaturan contoh dan "Silicon FCD" diisi otomatis saat folder itu
baru dibuat. Untuk mulai dari kosong: matikan server, lalu hapus folder itu.

Data contoh satu shift (45 lot dari 20 charge, TR/KAI/CRANK, furnace 1 sampai 4): `node tools/isi-contoh.mjs`, hapus lagi dengan
`--hapus` sebelum shift ditutup. `--mulai=3` melewati lot 1 dan 2 bila sudah ada dari CASPER. Skrip menolak jalan tanpa `LOCAL_DB=1`.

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

Tabel `settings` dan `shifts` tidak diubah migrasi. Yang perlu diketahui:

- Catatan stok opname tetap ada di `shifts`; versi lama menampilkannya sebagai shift tanpa nama. Hapus lewat Riwayat sebelum *revert*
  bila mengganggu.
- Shift yang ditutup selama fitur aktif tetap menyimpan angka pemakaian dari CASPER.
- Setelah *revert*, MatPrep kembali terbuka tanpa PIN, seperti sebelum fitur ini.

## Belum diuji

Neon dan Netlify sungguhan (hanya PGlite lokal), serta beberapa kiriman yang datang bersamaan.

## Situs presentasi (Vercel)

`https://matprep-theta.vercel.app` terbit otomatis dari `main` dan dipakai untuk presentasi bersama repo `casper-melting`.

- Env di tabel atas harus diisi di Vercel; `INGEST_API_KEY` dan `CASPER_SSO_SECRET` sama dengan `casper-melting`. Setelah env berubah, Redeploy.
- `DATABASE_URL` di Vercel menunjuk branch Neon `demo-presentasi`, bukan `main`, supaya tapping contoh tidak masuk ke bon asli.
- Situs Netlify `material-produksi` tetap versi lama selama commit teratas tiap push ke `main` memuat `[skip netlify]`.

## Container (VPS uji bersama CASPER)

`matprep-app/Dockerfile` + `matprep-app/server.mjs`: satu proses Node menyajikan `dist` dan `/api/*` lewat `handle()` yang sama
dengan Netlify/Vercel. Service `matprep` di `docker-compose.yaml` CASPER mem-build langsung dari GitHub (`main`, folder `matprep-app`);
panduannya di `docs/deploy-vps.md` repo CASPER.

- `DB_LOKAL_DIR` diisi (compose: `/data/pglite`, volume) = PGlite seperti uji lokal, terpisah dari Neon; kosong = `DATABASE_URL`.
- Permintaan lewat http (tanpa `X-Forwarded-Proto: https`): cookie sesi dikirim tanpa `Secure` dan dengan `SameSite=Lax`, karena
  browser membuang cookie `Secure` di http. Cukup untuk server uji; produksi harus https.
- Env sama dengan tabel di atas, ditambah `PORT` (bawaan 8080).
- Coba di laptop: `npm run build`, lalu `DB_LOKAL_DIR=<folder> node server.mjs`.
