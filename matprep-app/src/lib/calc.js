import { PRODUCTS, DEFAULT_SETTINGS } from '../constants/defaults';

export function getAllMaterials(settings) {
  const seen = new Set();
  const list = [];
  for (const p of PRODUCTS) {
    for (const m of Object.keys(settings.materials[p] ?? {})) {
      if (!seen.has(m)) { seen.add(m); list.push(m); }
    }
  }
  return list;
}

export function calcLotBesar(lotKecil, ratio) {
  if (!lotKecil || lotKecil <= 0) return 0;
  return Math.ceil(lotKecil / ratio);
}

// Catatan stok hasil hitung fisik (db.simpanOpname): ikut menentukan stok, bukan bon.
export const isOpname = s => s?.jenis === 'opname';

export function effBonFinal(line) {
  return line.bonFinalOverride !== null ? line.bonFinalOverride : line.bonFinal;
}

export function buildBonLines(lotKecilMap, settings, prevClosed) {
  const ratio = settings.rasioKonversi;
  const lotBesarMap = {};
  for (const p of PRODUCTS) {
    lotBesarMap[p] = calcLotBesar(lotKecilMap[p] ?? 0, ratio);
  }

  const prevSisa = {};
  if (prevClosed) {
    for (const l of prevClosed.bonLines) {
      if (l.sisaAkhir) prevSisa[l.material] = (prevSisa[l.material] ?? 0) + l.sisaAkhir;
    }
  }

  const lines = [];
  for (const mat of getAllMaterials(settings)) {
    const rincian = [];
    let totalTepat = 0;
    for (const p of PRODUCTS) {
      const perLot = settings.materials[p]?.[mat];
      if (perLot !== undefined) {
        const lb = lotBesarMap[p];
        const tt = lb * perLot;
        rincian.push({ produk: p, lotBesar: lb, perLot, totalTepat: tt });
        totalTepat += tt;
      }
    }
    if (!rincian.length) continue;

    const sisaStok = prevSisa[mat] ?? 0;
    const uk = settings.ukuranKarung[mat] ?? 25;
    const netKebutuhan = Math.max(0, totalTepat - sisaStok);
    const bonFinal = netKebutuhan > 0 ? Math.ceil(netKebutuhan / uk) * uk : 0;

    lines.push({
      material: mat, produkRincian: rincian, totalTepat, sisaStok,
      bonFinal, bonFinalOverride: null, ukuranKarung: uk,
      pemakaianAktual: null, sisaAkhir: null,
    });
  }
  return { bonLines: lines, lotBesarMap };
}

// Gentani otomatis (kg/pcs) = kebutuhan per lot besar ÷ rasio ÷ pcs per lot kecil.
// Contoh: 2 kg/lot besar ÷ 3 ÷ 15 pcs = 0,0444 kg/pcs untuk produk 2TR.
export function calcGentani(settings) {
  const ratio = settings.rasioKonversi > 0 ? settings.rasioKonversi : 1;
  const pcs = { ...DEFAULT_SETTINGS.pcsPerLotKecil, ...settings.pcsPerLotKecil };
  const out = {};
  for (const p of PRODUCTS) {
    const pcsPerLot = pcs[p] > 0 ? pcs[p] : 1;
    out[p] = {};
    for (const [mat, perLotBesar] of Object.entries(settings.materials[p] ?? {})) {
      out[p][mat] = (perLotBesar ?? 0) / ratio / pcsPerLot;
    }
  }
  return out;
}

// Tampilkan gentani dalam g/pcs bila nilainya di bawah 10 kg/pcs.
export function fmtGentani(kgPcs) {
  const n = Number(kgPcs) || 0;
  if (n < 10) return { value: n * 1000, unit: 'g/pcs' };
  return { value: n, unit: 'kg/pcs' };
}

// Kg terpakai suatu material menurut catatan CASPER di shift ini (shift.lot); null bila tidak ada catatan.
export function lotKg(shift, material) {
  const r = (shift?.lot ?? []).filter(x => x.material === material);
  return r.length ? Math.round(r.reduce((a, x) => a + x.kg, 0) * 1e6) / 1e6 : null;
}

// Pemakaian aktual vs batas gentani (pcs produksi × kg/pcs) dari bon Closed.
// Gentani dihitung otomatis dari kebutuhan material, rasio konversi, dan pcs per lot kecil.
// Bon dengan pemakaianAktual kosong untuk suatu material tidak dihitung untuk material itu.
// Material yang punya catatan CASPER memakai catatan itu (juga di shift Open): batas = kebutuhan per lot besar × lot tercatat.
export function gentaniUsage(shifts, settings) {
  const pcs = { ...DEFAULT_SETTINGS.pcsPerLotKecil, ...settings.pcsPerLotKecil };
  const gentani = calcGentani(settings);
  const ambang = settings.ambangWaspada ?? 90;
  return getAllMaterials(settings).map(material => {
    let pemakaian = 0, batas = 0;
    for (const s of shifts) {
      const catatan = (s.lot ?? []).filter(r => r.material === material);
      if (catatan.length) {
        for (const r of catatan) {
          pemakaian += r.kg;
          batas += (settings.materials[r.produk]?.[material] ?? 0) * r.lot;
        }
        continue;
      }
      if (s.status === 'Open') continue;
      const line = s.bonLines.find(l => l.material === material);
      if (!line || line.pemakaianAktual === null || line.pemakaianAktual === undefined) continue;
      pemakaian += line.pemakaianAktual;
      for (const p of PRODUCTS) {
        batas += (s.lotKecilMap?.[p] ?? 0) * pcs[p] * (gentani[p]?.[material] ?? 0);
      }
    }
    const pct = batas > 0 ? (pemakaian / batas) * 100 : null;
    const status = pct === null ? 'off' : pct > 100 ? 'over' : pct >= ambang ? 'warn' : 'ok';
    return { material, pemakaian, batas, pct, status };
  });
}

export function fmtNum(n) {
  if (n === null || n === undefined || isNaN(Number(n))) return '—';
  return Number(n).toLocaleString('id-ID');
}

export function formatDate(s) {
  if (!s) return '—';
  try {
    return new Date(s + 'T00:00:00').toLocaleDateString('id-ID', {
      day: '2-digit', month: 'long', year: 'numeric',
    });
  } catch { return s; }
}

export function todayStr() {
  return new Date().toISOString().split('T')[0];
}

export function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Karung yang dibutuhkan untuk sejumlah kg (dibulatkan ke atas). Ukuran karung 0/kosong dianggap 25 kg.
export function karungOf(kg, ukuranKarung) {
  const uk = ukuranKarung > 0 ? ukuranKarung : 25;
  return kg > 0 ? Math.ceil(kg / uk - 1e-9) : 0;
}

// Karung tambahan agar sisa setelah shift (sisa + bon − kebutuhan) tidak di bawah stok minimum.
// 0 bila minimum belum diatur atau sudah terpenuhi.
export function karungKeMinimum(line, min) {
  if (!(min > 0)) return 0;
  const sisaSetelah = (line.sisaStok ?? 0) + effBonFinal(line) - line.totalTepat;
  return karungOf(min - sisaSetelah, line.ukuranKarung);
}

// Pemakaian setengah shift (shift.pemakaianTengah[material] = kg terpakai sampai tengah shift).
// stokSekarang = tersedia − terpakai; proyeksi 1 shift = terpakai × 2.
// status: 'habis' bila proyeksi melebihi stok tersedia (perlu bon susulan sebelum akhir shift),
//         'diatas' bila proyeksi melebihi rencana (totalTepat) tapi stok masih cukup, 'ok' selain itu,
//         null bila belum diisi.
export function tengahShift(line, kg) {
  const tersedia = (line.sisaStok ?? 0) + effBonFinal(line);
  if (kg === null || kg === undefined || kg === '' || isNaN(Number(kg))) {
    return { tersedia, stokSekarang: tersedia, proyeksi: null, kurang: 0, status: null };
  }
  const pakai = Number(kg);
  const proyeksi = pakai * 2;
  const status = proyeksi > tersedia ? 'habis' : proyeksi > line.totalTepat ? 'diatas' : 'ok';
  return { tersedia, stokSekarang: Math.max(0, tersedia - pakai), proyeksi, kurang: Math.max(0, proyeksi - tersedia), status };
}

// Pemakaian satu lot terhadap batas Pengaturan (settings.batasLot[produk][material]); batas 0/kosong = tidak dipakai.
export function statusLot(kg, batas) {
  if (!(kg > 0)) return null; // lot tidak memakai material ini
  if (batas?.max > 0 && kg > batas.max) return 'atas';
  if (batas?.min > 0 && kg < batas.min) return 'bawah';
  return null;
}

// Melting tidak membedakan 2TR dan 1TR: di catatan CASPER, grafik, dan batas keduanya satu produk "TR", tersimpan di kunci 2TR.
export const kunciLot = p => (p === '1TR' ? '2TR' : p);
export const namaLot = p => (kunciLot(p) === '2TR' ? 'TR' : p);

// Material yang batas maksnya lebih kecil dari minnya: ['Carbon (TR)', …]
export function batasLotSalah(settings) {
  return Object.entries(settings.materials).filter(([p]) => kunciLot(p) === p).flatMap(([p, mats]) => Object.keys(mats)
    .filter(m => { const b = settings.batasLot?.[p]?.[m]; return b?.max > 0 && b.max < b.min; })
    .map(m => `${m} (${namaLot(p)})`));
}

// Catatan CASPER satu shift (terbaru di depan) → { produk: { lots terlama di depan, materials: { nama: { batas, kg[], status[] } } } }.
// Urutan produk tetap: TR, KAI, CRANK, lalu produk lain. Koreksi shift tertutup tidak ikut; kg null = lot tidak memakai material itu.
export function grafikLot(rows, settings) {
  const lots = {};
  for (const r of rows) if (r.jenis === 'lot') (lots[kunciLot(r.produk)] ??= []).unshift(r);
  const urutan = [...new Set([...PRODUCTS, ...Object.keys(lots)])].filter(p => lots[p]);
  return Object.fromEntries(urutan.map(produk => {
    const list = lots[produk];
    const dipakai = new Set(list.flatMap(r => r.bahan.filter(b => b.kg > 0).map(b => b.material)));
    const urut = [...new Set([...Object.keys(settings.materials?.[produk] ?? {}), ...dipakai])].filter(m => dipakai.has(m));
    return [produk, {
      lots: list,
      materials: Object.fromEntries(urut.map(m => {
        const batas = settings.batasLot?.[produk]?.[m];
        const kg = list.map(r => r.bahan.find(b => b.material === m)?.kg || null);
        return [m, { batas, kg, status: kg.map(v => statusLot(v, batas)) }];
      })),
    }];
  }));
}
