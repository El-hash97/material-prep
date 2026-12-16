// Jalankan: node src/lib/dashboard.check.mjs  (modul dimuat lewat Vite karena import tanpa ekstensi)
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ cacheDir: 'node_modules/.vite-cek', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { buildDashboard, addDays, deltaPct, planSummary, bonToday, kgPerLot, materialUsageDaily } = await vite.ssrLoadModule('/src/lib/dashboard.js');
const { DEFAULT_SETTINGS } = await vite.ssrLoadModule('/src/constants/defaults.js');
const { karungOf, karungKeMinimum, tengahShift, gentaniUsage, buildBonLines, statusLot, batasLotSalah, grafikLot } = await vite.ssrLoadModule('/src/lib/calc.js');

// Pemakaian setengah shift: tersedia = sisa 20 + bon 100 = 120, rencana 100
const tl = { sisaStok: 20, bonFinal: 100, bonFinalOverride: null, totalTepat: 100 };
assert.deepEqual(tengahShift(tl, null), { tersedia: 120, stokSekarang: 120, proyeksi: null, kurang: 0, status: null });
assert.equal(tengahShift(tl, 40).status, 'ok');          // proyeksi 80 ≤ rencana
assert.equal(tengahShift(tl, 55).status, 'diatas');      // proyeksi 110 > rencana, ≤ 120
assert.deepEqual(tengahShift(tl, 70), { tersedia: 120, stokSekarang: 50, proyeksi: 140, kurang: 20, status: 'habis' });
assert.equal(tengahShift(tl, 200).stokSekarang, 0);

// Batas pemakaian per lot: nilai tepat di batas masih aman, 0 = tanpa batas, lot tanpa material tidak dinilai
assert.deepEqual([39, 40, 50, 51, 0, null].map(kg => statusLot(kg, { min: 40, max: 50 })), ['bawah', null, null, 'atas', null, null]);
assert.equal(statusLot(999, { min: 40, max: 0 }), null);
assert.equal(statusLot(5, undefined), null);
const setBatas = { materials: { '2TR': { LMC: 1, Carbon: 45 }, KAI: { Cu: 4 } }, batasLot: { '2TR': { Carbon: { min: 40, max: 50 } }, KAI: { Cu: { min: 5, max: 3 } } } };
assert.deepEqual(batasLotSalah(setBatas), ['Cu (KAI)']);
assert.deepEqual(batasLotSalah({ materials: setBatas.materials }), []); // pengaturan lama tanpa batasLot
const gLot = grafikLot([
  { externalId: 'c', jenis: 'lot', produk: '2TR', bahan: [{ material: 'Carbon', kg: 58 }] },
  { externalId: 'x', jenis: 'penyesuaian', produk: '2TR', bahan: [{ material: 'Carbon', kg: -5 }] },
  { externalId: 'b', jenis: 'lot', produk: 'KAI', bahan: [{ material: 'Cu', kg: 4 }] },
  { externalId: 'a', jenis: 'lot', produk: '2TR', bahan: [{ material: 'Lama', kg: 2 }, { material: 'LMC', kg: 1 }, { material: 'Carbon', kg: 0 }] },
], setBatas);
assert.deepEqual(gLot['2TR'].lots.map(r => r.externalId), ['a', 'c']); // terlama di depan, koreksi tidak ikut
assert.deepEqual(Object.keys(gLot['2TR'].materials), ['LMC', 'Carbon', 'Lama']); // urutan Pengaturan, lalu yang sudah dihapus
assert.deepEqual(gLot['2TR'].materials.Carbon.kg, [null, 58]);
assert.deepEqual(gLot['2TR'].materials.Carbon.status, [null, 'atas']);
assert.deepEqual(grafikLot([], setBatas), {});
assert.deepEqual(Object.keys(grafikLot(['CRANK', 'BARU', 'KAI', '1TR'].map(produk => ({ jenis: 'lot', produk, bahan: [] })), setBatas)), ['2TR', 'KAI', 'CRANK', 'BARU']); // TR selalu pertama
// 1TR dan 2TR satu produk TR: lot digabung, batas 1TR lama diabaikan
const gTR = grafikLot([{ jenis: 'lot', produk: '1TR', bahan: [{ material: 'Carbon', kg: 60 }] }, { jenis: 'lot', produk: '2TR', bahan: [{ material: 'Carbon', kg: 45 }] }], setBatas);
assert.deepEqual(Object.keys(gTR), ['2TR']);
assert.deepEqual(gTR['2TR'].materials.Carbon.status, [null, 'atas']);
assert.deepEqual(batasLotSalah({ materials: { '2TR': { C: 1 }, '1TR': { C: 1 } }, batasLot: { '2TR': { C: { min: 2, max: 1 } }, '1TR': { C: { min: 2, max: 1 } } } }), ['C (TR)']);

// Saran bon per karung
assert.equal(karungOf(0, 25), 0);
assert.equal(karungOf(25, 25), 1);
assert.equal(karungOf(26, 25), 2);
assert.equal(karungOf(10, 0), 1); // ukuran kosong → 25 kg
const bonLine = { sisaStok: 10, bonFinal: 50, bonFinalOverride: null, totalTepat: 55, ukuranKarung: 25 };
assert.equal(karungKeMinimum(bonLine, 0), 0); // minimum belum diatur
assert.equal(karungKeMinimum(bonLine, 5), 0); // sisa setelah 5 ≥ 5
assert.equal(karungKeMinimum(bonLine, 30), 1); // kurang 25 → 1 karung
assert.equal(karungKeMinimum({ ...bonLine, bonFinalOverride: 75 }, 30), 0); // override sudah menutup

assert.equal(addDays('2026-11-01', -1), '2026-10-31');
assert.equal(addDays('2026-12-31', 1), '2027-01-01');
assert.equal(deltaPct(110, 100), 10);
assert.equal(deltaPct(5, 0), null);

const settings = {
  ...DEFAULT_SETTINGS,
  stokMinimum: { LMC: 100, Sn: 10, Cu: 10 },
  kapasitasTabung: { LMC: 1000 },
};
const line = (material, o) => ({
  material, sisaStok: 0, bonFinal: 0, bonFinalOverride: null, totalTepat: 0, pemakaianAktual: null, sisaAkhir: null, ...o,
});
const closed = (tanggal, shift, lines, lot = 0) => ({
  id: tanggal + shift, tanggal, shift, status: 'Closed', lotBesarMap: { '2TR': lot }, lotKecilMap: {}, bonLines: lines,
});
const today = '2026-11-18';

// Tanpa shift Open: stok = sisa akhir shift Closed terakhir (terbaru di depan).
const shifts = [
  closed('2026-11-18', 'Red', [line('LMC', { pemakaianAktual: 50, sisaAkhir: 120 }), line('Sn', { pemakaianAktual: 4, sisaAkhir: 6 }), line('Cu', { sisaAkhir: 14 })], 10),
  closed('2026-11-17', 'White', [line('LMC', { pemakaianAktual: 30, sisaAkhir: 170 })], 5),
  closed('2026-11-17', 'Red', [line('LMC', { pemakaianAktual: 20 })]),
  closed('2026-11-11', 'Red', [line('LMC', { pemakaianAktual: 40 })], 20), // periode 7 hari sebelumnya
];
const d = buildDashboard(shifts, settings, 7, today);

// Urutan status: crit (Sn 6 < 10) → warn (LMC 120 < 150, Cu 14 < 15) → unset; dalam status: rasio stok/min terkecil dulu.
assert.deepEqual(d.stock.slice(0, 3).map(r => [r.material, r.status]), [['Sn', 'crit'], ['LMC', 'warn'], ['Cu', 'warn']]);
assert.ok(d.stock.slice(3).every(r => r.status === 'unset'));
// Cukup untuk N lot besar = stok / kebutuhan per lot besar (mix plan shift terakhir: hanya 2TR).
// LMC: 2TR 100 kg/lot → 120 / 100 = 1,2 lot. Cu tidak dipakai 2TR → rata-rata KAI 4 & CRANK 4 = 4 → 14 / 4 = 3,5.
assert.equal(d.stock.find(r => r.material === 'LMC').cover, 1.2);
assert.equal(d.stock.find(r => r.material === 'LMC').coverBasis, 'mix plan');
assert.equal(d.stock.find(r => r.material === 'Cu').cover, 3.5);
assert.equal(kgPerLot('LMC', settings, { '2TR': 3, '1TR': 1 }), 95);   // (100×3 + 80×1) / 4
assert.equal(kgPerLot('LMC', settings, {}), 90);                       // tanpa plan: (100 + 80) / 2
assert.equal(kgPerLot('Tidak ada', settings, { '2TR': 1 }), null);
assert.equal(d.stock.find(r => r.material === 'LMC').cap, 1000);

// KPI + delta vs 7 hari sebelumnya.
assert.equal(d.kpis.usage.value, 104);
assert.equal(d.kpis.usage.delta, 160); // 104 vs 40
assert.equal(d.kpis.lot.value, 15);
assert.equal(d.kpis.lot.delta, -25); // 15 vs 20
assert.deepEqual(d.kpis.bon, { value: 3, closed: 3, open: 0 });
assert.equal(d.daily.length, 7);
assert.deepEqual(d.daily.at(-2), { date: '2026-11-17', red: 20, white: 30, total: 50 });
assert.equal(buildDashboard(shifts, settings, 1, today).daily.length, 7);
// Riwayat per material (Area 3D): hanya material itu, per hari, Red/White terpisah.
const hist = materialUsageDaily(shifts, 'LMC', today, 14);
assert.equal(hist.length, 14);
assert.deepEqual(hist.at(-2), { date: '2026-11-17', red: 20, white: 30, total: 50 });
assert.equal(hist.find(h => h.date === '2026-11-11').total, 40);
assert.equal(materialUsageDaily(shifts, 'Sn', today, 14).at(-1).total, 4);
assert.equal(materialUsageDaily(shifts, 'Cu', today, 14).reduce((a, h) => a + h.total, 0), 0); // pemakaian null = 0
assert.ok(d.attention.some(a => a.level === 'crit' && a.text === 'Sn di bawah minimum'));

// Produksi dan pemakaian hari ini: shift Closed tanpa catatan CASPER memakai lot rencana (10 lot × 3 × pcs 2TR).
assert.equal(d.usageToday.lot, 10);
assert.equal(d.usageToday.kg, 54); // LMC 50 + Sn 4, Cu belum tercatat
assert.equal(d.usageToday.materials[0].perLot, 5); // 50 kg / 10 lot
// Shift Open dengan catatan CASPER: lot = tapping (lotProduk), 1TR masuk TR; kg per produk terpisah; shift hari lain tidak ikut.
const openLot = {
  ...closed(today, 'White', [line('Carbon', {}), line('Cu', {})]), status: 'Open', lotBesarMap: { '2TR': 30, KAI: 7 },
  lot: [
    { produk: '2TR', material: 'Carbon', kg: 90, lot: 1, lotProduk: 3 }, { produk: '1TR', material: 'Carbon', kg: 10, lot: 1, lotProduk: 1 },
    { produk: 'KAI', material: 'Carbon', kg: 44, lot: 1, lotProduk: 2 }, { produk: 'KAI', material: 'Cu', kg: 8, lot: 2, lotProduk: 2 },
  ],
};
const hari = buildDashboard([openLot, shifts[1]], { ...DEFAULT_SETTINGS, rasioKonversi: 3, pcsPerLotKecil: { '2TR': 15, '1TR': 15, KAI: 120, CRANK: 45 } }, 7, today).usageToday;
assert.deepEqual(hari.products, [{ p: '2TR', lot: 4, rencana: 30, pcs: 180 }, { p: 'KAI', lot: 2, rencana: 7, pcs: 720 }]);
assert.deepEqual(hari.materials, [{ material: 'Carbon', kg: 144, per: { '2TR': 100, KAI: 44 }, perLot: 24 }, { material: 'Cu', kg: 8, per: { KAI: 8 }, perLot: 4 }]);
assert.equal(buildDashboard([{ ...openLot, lot: undefined }], settings, 7, today).usageToday.lot, 0); // Open tanpa catatan = belum produksi

// Shift Open: stok = sisa + bon; status dari stok sekarang, proyeksi akhir shift hanya informasi.
const open = { ...closed(today, 'White', [line('LMC', { sisaStok: 120, bonFinal: 100, totalTepat: 150 })]), status: 'Open' };
const lmc = buildDashboard([open, ...shifts], settings, 7, today).stock.find(r => r.material === 'LMC');
assert.equal(lmc.stok, 220);
assert.equal(lmc.akhir, 70);
assert.equal(lmc.status, 'ok');
assert.equal(lmc.cover, 220 / 90); // shift Open tanpa lot besar → rata-rata LMC 90 kg/lot

// Pemakaian setengah shift mengurangi stok di meja: 220 − 80 = 140; paruh kedua dengan laju sama → akhir 140 − 80 = 60.
const openTengah = { ...open, pemakaianTengah: { LMC: 80 } };
const lmcT = buildDashboard([openTengah, ...shifts], settings, 7, today).stock.find(r => r.material === 'LMC');
assert.equal(lmcT.stok, 140);
assert.equal(lmcT.akhir, 60);

// Ringkasan planning: 2TR 6 lot kecil × 15 pcs = 90 pcs; bon 50 kg / 25 kg = 2 karung + 1000 kg / 1000 = 1.
const planShift = {
  id: 'p1', tanggal: today, shift: 'Red', waktu: 'Day', status: 'Open',
  lotKecilMap: { '2TR': 6, KAI: 3 }, lotBesarMap: { '2TR': 2, KAI: 1 },
  bonLines: [
    { material: 'Inocarb', bonFinal: 50, bonFinalOverride: null, ukuranKarung: 25 },
    { material: 'LMC', bonFinal: 0, bonFinalOverride: 1000, ukuranKarung: 1000 },
    { material: 'Sn', bonFinal: 0, bonFinalOverride: null, ukuranKarung: 50 },
  ],
  pemakaianTengah: { LMC: 400 }, pemakaianTengahAt: '2026-11-18T05:00:00.000Z',
};
const plan = planSummary(planShift, { ...settings, pcsPerLotKecil: { '2TR': 15, KAI: 120 } });
assert.deepEqual(plan.products.find(x => x.p === '2TR'), { p: '2TR', lotKecil: 6, lotBesar: 2, pcs: 90 });
assert.deepEqual(plan.total, { lotKecil: 9, lotBesar: 3, pcs: 450 });
assert.equal(plan.bonKg, 1050);
assert.equal(plan.karung, 3);
assert.equal(plan.materials, 2);
assert.deepEqual(plan.tengah, { at: '2026-11-18T05:00:00.000Z', dicatat: 1, total: 3 });
assert.equal(planSummary(null, settings), null);
assert.equal(buildDashboard([planShift, ...shifts], settings, 7, today).plan.id, 'p1');

// Pengebonan hari ini: 2 bon (terbaru di depan di db), LMC dari keduanya, Sn hanya bon pagi; 0 kg dilewati.
const bt = bonToday([
  { id: 'w', tanggal: today, shift: 'White', status: 'Open', bonLines: [
    { material: 'LMC', bonFinal: 50, bonFinalOverride: null, ukuranKarung: 25 },
    { material: 'Sn', bonFinal: 0, bonFinalOverride: null, ukuranKarung: 50 },
  ] },
  { id: 'r', tanggal: today, shift: 'Red', status: 'Closed', bonLines: [
    { material: 'LMC', bonFinal: 100, bonFinalOverride: 125, ukuranKarung: 25 },
    { material: 'Sn', bonFinal: 60, bonFinalOverride: null, ukuranKarung: 50 },
  ] },
  { id: 'kemarin', tanggal: addDays(today, -1), shift: 'White', status: 'Closed', bonLines: [{ material: 'LMC', bonFinal: 999, bonFinalOverride: null, ukuranKarung: 25 }] },
], today);
assert.deepEqual(bt.bons.map(b => [b.id, b.kg, b.karung]), [['r', 185, 7], ['w', 50, 2]]); // Sn 60 kg / 50 → 2 karung
assert.deepEqual(bt.materials.map(m => [m.material, m.kg, m.karung]), [['LMC', 175, 7], ['Sn', 60, 2]]);
assert.deepEqual(bt.materials[0].parts, [{ bon: 0, kg: 125, karung: 5 }, { bon: 1, kg: 50, karung: 2 }]);
assert.deepEqual([bt.kg, bt.karung], [235, 9]);
assert.deepEqual(bonToday([], today), { bons: [], materials: [], kg: 0, karung: 0 });

// Catatan CASPER: stok = sisa 20 + bon 200 − terpakai 60; mengalahkan input setengah shift; skala batang tetap dari yang tersedia
const denganLot = (lot, o = {}) => ({
  id: 'L', tanggal: today, shift: 'Red', status: 'Open', lotBesarMap: { '2TR': 2 }, lotKecilMap: { '2TR': 6 }, pemakaianTengah: { LMC: 10 },
  bonLines: [line('LMC', { sisaStok: 20, bonFinal: 200, totalTepat: 200 })], lot, ...o,
});
const lotLmc = [{ shiftId: 'L', produk: '2TR', material: 'LMC', kg: 60, lot: 0.5 }];
const barisLmc = lot => buildDashboard([denganLot(lot)], settings, 7, today).stock.find(r => r.material === 'LMC');
assert.equal(barisLmc(undefined).stok, 210);
const bl = barisLmc(lotLmc);
assert.deepEqual([bl.tersedia, bl.terpakai, bl.stok, bl.akhir, bl.over], [220, 60, 160, 20, false]); // sisa kebutuhan 200 − 60 = 140
assert.equal(buildDashboard([denganLot(lotLmc)], settings, 7, today).kpis.usage.value, 60);
assert.equal(buildDashboard([denganLot(undefined)], settings, 7, today).kpis.usage.value, 0); // Open tanpa catatan: belum dihitung
assert.equal(materialUsageDaily([denganLot(lotLmc)], 'LMC', today, 1)[0].red, 60);
const habis = barisLmc([...lotLmc, { ...lotLmc[0], produk: '1TR', kg: 200 }]);
assert.deepEqual([habis.terpakai, habis.stok, habis.over], [260, 0, true]);
// Gentani ikut catatan, juga di shift Open: batas = 100 kg/lot besar × 0,5 lot
const gl = gentaniUsage([denganLot(lotLmc)], settings).find(g => g.material === 'LMC');
assert.deepEqual([gl.pemakaian, gl.batas, gl.status], [60, 50, 'over']);
assert.equal(gentaniUsage([denganLot(undefined)], settings).find(g => g.material === 'LMC').pct, null);

// Stok opname: mengisi stok dan sisa bon berikutnya, tetapi tidak dihitung sebagai bon
const opname = { id: 'op', jenis: 'opname', tanggal: today, shift: '', status: 'Closed', lotKecilMap: {}, lotBesarMap: {},
  bonLines: [{ material: 'LMC', totalTepat: 0, sisaStok: 0, bonFinal: 0, bonFinalOverride: null, pemakaianAktual: null, sisaAkhir: 80 }] };
const dop = buildDashboard([opname], settings, 7, today);
assert.equal(dop.stock.find(r => r.material === 'LMC').stok, 80);
assert.deepEqual([dop.kpis.bon.value, dop.recent.length, dop.plan, dop.bonToday.bons.length], [0, 0, null, 0]);
const pakaiOpname = buildBonLines({ '2TR': 3 }, { ...DEFAULT_SETTINGS, materials: { ...DEFAULT_SETTINGS.materials, '2TR': { LMC: 100 } } }, opname).bonLines[0];
assert.deepEqual([pakaiOpname.sisaStok, pakaiOpname.bonFinal], [80, 25]); // butuh 100, sisa 80 → 1 karung

// Animasi alur shift
const { buildStory, beatAt, BEATS, LOOP, PALLET_MAX } = await vite.ssrLoadModule('/src/lib/story.js');
assert.equal(BEATS.length, 9);
assert.equal(LOOP, 36);
assert.deepEqual(beatAt(0), { index: 0, local: 0 });
assert.deepEqual(beatAt(1.5), { index: 0, local: 0.5 });
assert.equal(beatAt(3).index, 1);
assert.equal(beatAt(35.99).index, 8);
assert.deepEqual(beatAt(36), { index: 0, local: 0 }); // berulang
assert.equal(beatAt(-1).index, 8);

const storySettings = { ...DEFAULT_SETTINGS, stokMinimum: { Inocarb: 100 } };
const sOpen = {
  shift: 'White', status: 'Open', lotKecilMap: { '2TR': 6 }, lotBesarMap: { '2TR': 2 },
  bonLines: [
    { material: 'LMC', sisaStok: 20, bonFinal: 200, bonFinalOverride: 250, ukuranKarung: 25, totalTepat: 200 },
    { material: 'Inocarb', sisaStok: 0, bonFinal: 50, bonFinalOverride: null, ukuranKarung: 25, totalTepat: 30 },
  ],
  pemakaianTengah: { LMC: 120, Inocarb: 10 },
};
const st = buildStory(sOpen, storySettings);
assert.equal(st.contoh, false);
assert.equal(st.scene.karung, 12);                       // 250/25 + 50/25
assert.equal(st.scene.palletSacks, Math.min(PALLET_MAX, 12));
assert.equal(st.scene.shiftTo, 'Red');
assert.deepEqual(st.scene.screen.plan.find(x => x.p === '2TR'), { p: '2TR', color: st.scene.screen.plan[0].color, lotKecil: 6, lotBesar: 2, pcs: 90 });
assert.deepEqual(st.scene.screen.saran.map(x => [x.material, x.karung]), [['LMC', 8], ['Inocarb', 2]]);
assert.deepEqual(st.scene.screen.bon, { kg: 300, karung: 12, materials: 2, delta: 2 });
assert.deepEqual(st.beats[2].lines, ['Bon 300 kg · 12 karung · 2 material', '+2 karung disesuaikan operator']);
assert.equal(st.beats[0].lines[1], '2 lot besar · 90 pcs');
assert.deepEqual(st.beats[6].lines, ['LMC 120 kg · Inocarb 10 kg', 'Dari pemakaian ½ shift tercatat']);
assert.equal(st.beats[7].lines[0], 'Stok di meja 320 kg → 190 kg');
assert.equal(st.beats[8].lines[0], 'Shift White · proyeksi sisa 90 kg'); // (270−200) + (50−30)
assert.ok(st.beats[6].target && st.beats[7].target && !st.beats[0].target);
const lmcBar = st.scene.bars.find(b => b.material === 'LMC');
assert.ok(lmcBar.before < lmcBar.full && lmcBar.after < lmcBar.full);
assert.equal(st.scene.bars.find(b => b.material === 'Inocarb').low, true); // 40 < min 100

// Tanpa ½ shift: contoh 1 lot besar produk aktif pertama; tanpa shift: data contoh.
const st2 = buildStory({ ...sOpen, pemakaianTengah: undefined }, storySettings);
assert.equal(st2.beats[6].lines[1], 'Contoh: 1 lot besar 2TR');
const st3 = buildStory(null, DEFAULT_SETTINGS);
assert.equal(st3.contoh, true);
assert.ok(st3.scene.karung > 0 && st3.beats.every(b => b.lines.length > 0));
assert.equal(buildStory({ ...sOpen, status: 'Closed', bonLines: sOpen.bonLines.map(l => ({ ...l, sisaAkhir: 5 })) }, storySettings).beats[8].lines[1],
  'Sisa 10 kg diteruskan ke shift berikutnya');

await vite.close();
console.log('dashboard.check: ok');
