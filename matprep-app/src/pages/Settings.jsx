import { useEffect, useState } from 'react';
import { Save, RotateCcw, CheckCircle, Info, Plus, Trash2, AlertTriangle, SlidersHorizontal, FlaskConical, Boxes } from 'lucide-react';
import { db } from '../store/db';
import { DEFAULT_SETTINGS, PRODUCTS, PRODUCT_TONES } from '../constants/defaults';
import { getAllMaterials, calcGentani, fmtGentani, batasLotSalah, kunciLot, namaLot } from '../lib/calc';
import useStore from '../store/useStore';

export default function Settings() {
  const { showModal, resetPlanForm } = useStore();
  const [settings, setSettings] = useState(() => db.getSettings());
  const [tersimpan, setTersimpan] = useState(settings); // isi terakhir yang ada di server
  const [notif, setNotif] = useState(''); // '' | 'sibuk' | 'success' | 'info' | pesan galat
  const [draft, setDraft] = useState({ nama: '', produks: ['2TR'], ukuran: 25 });
  const [formErr, setFormErr] = useState('');
  const [pin, setPin] = useState('');
  const [hapus, setHapus] = useState(''); // '' | 'sibuk' | 'selesai' | pesan galat

  const allMats = getAllMaterials(settings);
  const materialAssignments = PRODUCTS.reduce((a, p) => a + Object.keys(settings.materials[p] ?? {}).length, 0);
  const gentaniAuto = calcGentani(settings);
  const activeGentani = PRODUCTS.reduce(
    (a, p) => a + Object.keys(settings.materials[p] ?? {}).filter(m => (settings.materials[p][m] ?? 0) > 0).length,
    0,
  );

  const batasSalah = batasLotSalah(settings);
  const kotor = JSON.stringify(settings) !== JSON.stringify(tersimpan);

  // Pindah menu atau menutup halaman saat masih ada perubahan: tanya dulu (navigate di useStore, beforeunload di browser).
  useEffect(() => {
    if (!kotor) return;
    const tahan = e => e.preventDefault();
    useStore.setState({ belumSimpan: true });
    window.addEventListener('beforeunload', tahan);
    return () => {
      useStore.setState({ belumSimpan: false });
      window.removeEventListener('beforeunload', tahan);
    };
  }, [kotor]);

  function setBatas(p, mat, ujung, nilai) {
    setSettings(s => {
      const milik = s.batasLot?.[p] ?? {};
      return { ...s, batasLot: { ...s.batasLot, [p]: { ...milik, [mat]: { min: 0, max: 0, ...milik[mat], [ujung]: Math.max(0, parseFloat(nilai) || 0) } } } };
    });
  }

  async function simpan(isi, berhasil) {
    setNotif('sibuk');
    try {
      await db.saveSettings(isi);
      setTersimpan(isi);
      setNotif(berhasil);
      setTimeout(() => setNotif(n => (n === berhasil ? '' : n)), 4000);
    } catch (err) {
      console.error(err);
      setNotif(err.status === 401
        ? 'Belum tersimpan: sesi MatPrep berakhir. Catat angkanya, muat ulang halaman, masuk, lalu isi lagi.'
        : 'Belum tersimpan: server tidak menjawab. Periksa koneksi, lalu tekan Simpan Pengaturan lagi.');
    }
  }

  function reset() {
    showModal('Reset Pengaturan', 'Reset semua pengaturan ke nilai default? Nilai yang sudah diubah akan hilang.', () => {
      const def = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      setSettings(def);
      setDraft({ nama: '', produks: ['2TR'], ukuran: 25 });
      setFormErr('');
      simpan(def, 'info');
    });
  }

  function resetData(e) {
    e.preventDefault();
    setHapus('');
    const bon = db.getShifts().length;
    showModal('Reset Data', `${bon} catatan di Riwayat dan semua pemakaian dari CASPER akan dikosongkan untuk semua pengguna. Stok kembali ke 0. Pengaturan tidak berubah. Lanjutkan?`, async () => {
      setHapus('sibuk');
      try {
        await db.resetData(pin);
        resetPlanForm();
        setHapus('selesai');
      } catch (err) {
        console.error(err);
        setHapus(err.status === 403 ? 'PIN salah. Tidak ada data yang dihapus.'
          : err.status === 401 ? 'Sesi MatPrep berakhir. Muat ulang halaman lalu masuk lagi.'
            : 'Reset belum bisa dipastikan. Periksa koneksi, lalu muat ulang halaman untuk melihat datanya.');
      }
      setPin('');
    });
  }

  function addMaterial() {
    const nama = draft.nama.trim();
    if (!nama) {
      setFormErr('Nama material tidak boleh kosong.');
      return;
    }
    const existing = allMats.find(m => m.toLowerCase() === nama.toLowerCase());
    const finalName = existing ?? nama;
    if (!draft.produks.length) {
      setFormErr('Pilih minimal 1 produk.');
      return;
    }
    const dup = draft.produks.filter(p => settings.materials[p]?.[finalName] !== undefined);
    if (dup.length) {
      setFormErr(`Material "${finalName}" sudah ada untuk produk ${dup.join(', ')}.`);
      return;
    }
    setSettings(s => ({
      ...s,
      materials: {
        ...s.materials,
        ...Object.fromEntries(draft.produks.map(p => [p, { ...(s.materials[p] ?? {}), [finalName]: 0 }])),
      },
      ukuranKarung: {
        ...s.ukuranKarung,
        [finalName]: s.ukuranKarung[finalName] ?? (parseFloat(draft.ukuran) || 25),
      },
    }));
    setDraft(d => ({ ...d, nama: '' }));
    setFormErr('');
  }

  function removeMaterial(produk, material) {
    showModal(
      'Hapus Jenis Material',
      `Hapus material "${material}" dari produk ${produk}? Riwayat shift lama tidak berubah.`,
      () => {
        setSettings(s => {
          const mats = { ...(s.materials[produk] ?? {}) };
          delete mats[material];
          const masihDipakai = PRODUCTS.some(p => p !== produk && s.materials[p]?.[material] !== undefined);
          const ukuranKarung = { ...s.ukuranKarung };
          if (!masihDipakai) delete ukuranKarung[material];
          const batas = { ...s.batasLot?.[produk] };
          delete batas[material];
          return { ...s, materials: { ...s.materials, [produk]: mats }, ukuranKarung, batasLot: { ...s.batasLot, [produk]: batas } };
        });
      },
    );
  }

  return (
    <div className="mx-auto max-w-[1480px] p-4 md:p-7">
      <div className="page-head">
        <div>
          <h1 className="page-title">Pengaturan</h1>
          <p className="page-sub">Rasio konversi, kebutuhan material, ukuran karung, gentani, batas stok, dan batas pemakaian per lot.</p>
        </div>
        <span className="chip text-steel-dim">
          <SlidersHorizontal size={12} />{allMats.length} material · {materialAssignments} pemetaan
        </span>
      </div>

      <div className="bento">
        <section className="tile tone-lichen md:col-span-5">
          <div className="tile-head">
            <div>
              <div className="tile-label">Rasio & Ambang</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">Dasar perhitungan bon dan peringatan</div>
            </div>
            <FlaskConical size={15} className="text-steel-faint" />
          </div>
          <div className="tile-body space-y-3">
            <div>
              <label className="form-label" htmlFor="rasio">Rasio konversi</label>
              <input
                id="rasio" type="number" min="1" step="1" className="form-control text-right"
                value={settings.rasioKonversi}
                onChange={e => setSettings(s => ({ ...s, rasioKonversi: parseInt(e.target.value) || 1 }))}
              />
              <p className="mt-1 text-[10px] text-steel-faint">Default 3 — misal 9 lot kecil menjadi 3 lot besar.</p>
            </div>
            <div>
              <label className="form-label" htmlFor="ambang">Ambang waspada gentani (%)</label>
              <input
                id="ambang" type="number" min="1" max="100" step="1" className="form-control text-right"
                value={settings.ambangWaspada ?? 90}
                onChange={e => setSettings(s => ({ ...s, ambangWaspada: parseFloat(e.target.value) || 90 }))}
              />
              <p className="mt-1 text-[10px] text-steel-faint">Warna waspada muncul saat pemakaian mencapai persentase ini.</p>
            </div>
          </div>
        </section>

        <section className="tile tone-blue md:col-span-7">
          <div className="tile-head">
            <div>
              <div className="tile-label">Ringkasan Konfigurasi</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">Cakupan data yang sedang aktif</div>
            </div>
            <Boxes size={15} className="text-steel-faint" />
          </div>
          <div className="tile-body">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Material', value: allMats.length },
                { label: 'Pemetaan', value: materialAssignments },
                { label: 'Gentani aktif', value: activeGentani },
                { label: 'Ukuran karung', value: Object.keys(settings.ukuranKarung ?? {}).length },
              ].map(item => (
                <div key={item.label} className="well">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-steel-faint">{item.label}</div>
                  <div className="readout mt-1 text-3xl">{item.value}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {PRODUCTS.map(p => (
                <span key={p} className="chip text-paper" style={{ borderColor: PRODUCT_TONES[p].soft }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: PRODUCT_TONES[p].color }} />
                  {p}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="tile tone-amber md:col-span-12">
          <div className="tile-head">
            <div>
              <div className="tile-label">Kebutuhan Material per Lot Besar</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">kg material untuk setiap lot besar per produk</div>
            </div>
          </div>
          <div className="tile-body">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {PRODUCTS.map(p => {
                const mats = settings.materials[p] ?? {};
                const tone = PRODUCT_TONES[p];
                return (
                  <div key={p} className="min-w-0">
                    <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tone.color }} />
                        <span className="font-display text-lg font-semibold text-paper">{p}</span>
                      </div>
                      <span className="text-[10px] text-steel-faint">{Object.keys(mats).length} material</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {Object.entries(mats).map(([mat, val]) => (
                        <div key={mat}>
                          <div className="mb-1 flex items-center justify-between gap-1">
                            <label className="block truncate text-[10px] font-semibold text-steel-dim" title={mat}>{mat}</label>
                            <button
                              type="button"
                              onClick={() => removeMaterial(p, mat)}
                              className="shrink-0 text-steel-faint transition-colors hover:text-danger"
                              title={`Hapus ${mat} dari ${p}`}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                          <input
                            type="number" min="0" step="0.1" className="form-control py-1.5 text-right text-xs"
                            value={val}
                            aria-label={`${mat} per lot besar ${p}`}
                            onChange={e => setSettings(s => ({
                              ...s,
                              materials: { ...s.materials, [p]: { ...s.materials[p], [mat]: parseFloat(e.target.value) || 0 } },
                            }))}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="tile tone-lichen md:col-span-12">
          <div className="tile-head">
            <div>
              <div className="tile-label">Tambah Jenis Material</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">Material baru mulai dari kebutuhan 0 kg/lot besar</div>
            </div>
          </div>
          <div className="tile-body">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_120px_auto]">
              <div>
                <label className="form-label" htmlFor="draft-nama">Nama material</label>
                <input
                  id="draft-nama" type="text" className="form-control" placeholder="misal: Ferro Silicon"
                  value={draft.nama}
                  onChange={e => { setDraft(d => ({ ...d, nama: e.target.value })); setFormErr(''); }}
                  onKeyDown={e => { if (e.key === 'Enter') addMaterial(); }}
                />
              </div>
              <div>
                <span className="form-label">Produk</span>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5 py-1.5">
                  {PRODUCTS.map(p => (
                    <label key={p} className="flex cursor-pointer items-center gap-1.5 text-xs text-paper">
                      <input
                        type="checkbox" className="cursor-pointer accent-signal"
                        checked={draft.produks.includes(p)}
                        onChange={e => {
                          setDraft(d => ({
                            ...d,
                            produks: e.target.checked ? [...d.produks, p] : d.produks.filter(x => x !== p),
                          }));
                          setFormErr('');
                        }}
                      />
                      {p}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="form-label" htmlFor="draft-ukuran">Karung (kg)</label>
                <input
                  id="draft-ukuran" type="number" min="1" step="1" className="form-control text-right"
                  value={draft.ukuran}
                  onChange={e => setDraft(d => ({ ...d, ukuran: e.target.value }))}
                />
              </div>
              <button type="button" className="btn btn-outline" onClick={addMaterial}>
                <Plus size={14} />Tambah
              </button>
            </div>
            {formErr && (
              <div className="alert alert-danger mt-3 !mb-0">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{formErr}</span>
              </div>
            )}
          </div>
        </section>

        <section className="tile tone-patina md:col-span-6">
          <div className="tile-head">
            <div>
              <div className="tile-label">Ukuran Karung</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">kg per karung untuk pembulatan bon</div>
            </div>
          </div>
          <div className="tile-body">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {allMats.map(mat => (
                <div key={mat}>
                  <label className="mb-1 block truncate text-[10px] font-semibold text-steel-dim" title={mat}>{mat}</label>
                  <input
                    type="number" min="1" step="1" className="form-control py-1.5 text-right text-xs"
                    value={settings.ukuranKarung[mat] ?? 25}
                    aria-label={`Ukuran karung ${mat}`}
                    onChange={e => setSettings(s => ({
                      ...s,
                      ukuranKarung: { ...s.ukuranKarung, [mat]: parseFloat(e.target.value) || 25 },
                    }))}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="tile tone-patina md:col-span-6">
          <div className="tile-head">
            <div>
              <div className="tile-label">Batas Minimum & Kapasitas Tabung</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">Isi 0 untuk menonaktifkan peringatan</div>
            </div>
          </div>
          <div className="tile-body">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {allMats.map(mat => (
                <div key={mat}>
                  <label className="mb-1 block truncate text-[10px] font-semibold text-steel-dim" title={mat}>{mat}</label>
                  <input
                    type="number" min="0" step="1" className="form-control py-1.5 text-right text-xs"
                    value={settings.stokMinimum?.[mat] ?? 0}
                    aria-label={`Stok minimum ${mat}`}
                    onChange={e => setSettings(s => ({
                      ...s,
                      stokMinimum: { ...s.stokMinimum, [mat]: parseFloat(e.target.value) || 0 },
                    }))}
                  />
                </div>
              ))}
            </div>
            <div className="mb-2 mt-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-steel-dim">
              Kapasitas tabung (kg) · 0 = otomatis
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {allMats.map(mat => (
                <div key={mat}>
                  <label className="mb-1 block truncate text-[10px] font-semibold text-steel-dim" title={mat}>{mat}</label>
                  <input
                    type="number" min="0" step="1" className="form-control py-1.5 text-right text-xs"
                    value={settings.kapasitasTabung?.[mat] ?? 0}
                    aria-label={`Kapasitas tabung ${mat}`}
                    onChange={e => setSettings(s => ({
                      ...s,
                      kapasitasTabung: { ...s.kapasitasTabung, [mat]: parseFloat(e.target.value) || 0 },
                    }))}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="tile tone-signal md:col-span-12">
          <div className="tile-head">
            <div>
              <div className="tile-label">Batas Pemakaian per Lot</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">kg per tapping CASPER, dipakai grafik Pemakaian dari CASPER · isi 0 untuk tanpa batas</div>
            </div>
          </div>
          <div className="tile-body">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {PRODUCTS.filter(p => kunciLot(p) === p).map(p => (
                <div key={p} className="min-w-0">
                  <div className="mb-2 grid grid-cols-[1fr_88px_88px] items-end gap-2 border-b border-white/[0.06] pb-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRODUCT_TONES[p].color }} />
                      <span className="font-display text-lg font-semibold text-paper">{namaLot(p)}</span>
                    </div>
                    <span className="text-right text-[10px] font-semibold text-steel-dim">Min</span>
                    <span className="text-right text-[10px] font-semibold text-steel-dim">Maks</span>
                  </div>
                  <div className="space-y-1.5">
                    {Object.keys(settings.materials[p] ?? {}).map(mat => {
                      const salah = batasSalah.includes(`${mat} (${namaLot(p)})`);
                      return (
                        <div key={mat} className="grid grid-cols-[1fr_88px_88px] items-center gap-2">
                          <span className={`truncate text-xs ${salah ? 'font-semibold text-danger' : 'text-steel'}`} title={mat}>{mat}</span>
                          {[['min', 'minimum'], ['max', 'maksimum']].map(([ujung, nama]) => (
                            <input
                              key={ujung} type="number" min="0" step="any" className="form-control py-1.5 text-right text-xs"
                              value={settings.batasLot?.[p]?.[mat]?.[ujung] ?? 0}
                              aria-label={`Batas ${nama} ${mat} per lot ${namaLot(p)}`} aria-invalid={salah}
                              onChange={e => setBatas(p, mat, ujung, e.target.value)}
                            />
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[10px] leading-relaxed text-steel-faint">
              TR berlaku untuk 2TR dan 1TR. Carbon dan Silicon dicatat per charge, jadi kg-nya bisa terkumpul di tapping pertama.
            </p>
          </div>
        </section>

        <section className="tile tone-amber md:col-span-12">
          <div className="tile-head">
            <div>
              <div className="tile-label">Gentani</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">Otomatis: kg/lot besar ÷ rasio ÷ pcs per lot kecil · di bawah 10 kg ditampilkan g/pcs</div>
            </div>
            <span className="chip text-steel-dim">{activeGentani} material aktif</span>
          </div>
          <div className="tile-body">
            <div className="mb-5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-steel-dim">Pcs per lot kecil</div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {PRODUCTS.map(p => (
                  <div key={p}>
                    <label className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold text-paper">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: PRODUCT_TONES[p].color }} />
                      {p}
                    </label>
                    <input
                      type="number" min="1" step="1" className="form-control py-1.5 text-right text-xs"
                      value={settings.pcsPerLotKecil?.[p] ?? DEFAULT_SETTINGS.pcsPerLotKecil[p]}
                      aria-label={`Pcs per lot kecil ${p}`}
                      onChange={e => setSettings(s => ({
                        ...s,
                        pcsPerLotKecil: { ...s.pcsPerLotKecil, [p]: parseInt(e.target.value) || 1 },
                      }))}
                    />
                  </div>
                ))}
              </div>
            </div>

            <p className="mb-5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[10px] leading-relaxed text-steel-faint">
              Gentani dihitung otomatis dari kebutuhan material:{' '}
              <span className="text-steel-dim">kg per lot besar ÷ rasio ({settings.rasioKonversi}) ÷ pcs per lot kecil</span>.
              Nilai di bawah 10 kg/pcs ditampilkan dalam g/pcs — contoh 2 kg ÷ {settings.rasioKonversi} ÷ 15 pcs = 44,44 g/pcs.
            </p>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {PRODUCTS.map(p => {
                const mats = settings.materials[p] ?? {};
                const pcsPerLot = settings.pcsPerLotKecil?.[p] ?? DEFAULT_SETTINGS.pcsPerLotKecil[p];
                return (
                  <div key={p} className="min-w-0">
                    <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRODUCT_TONES[p].color }} />
                        <span className="font-display text-lg font-semibold text-paper">{p}</span>
                      </div>
                      <span className="text-[10px] text-steel-faint">{pcsPerLot} pcs/lot kecil</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {allMats.map(mat => {
                        const perLot = mats[mat] ?? 0;
                        const shown = fmtGentani(gentaniAuto[p]?.[mat] ?? 0);
                        return (
                          <div key={mat} className={`well ${mats[mat] === undefined ? 'opacity-40' : ''}`}>
                            <label
                              className="mb-1 block truncate text-[10px] font-semibold text-steel-dim"
                              title={`${perLot} kg/lot besar ÷ ${settings.rasioKonversi} ÷ ${pcsPerLot} pcs`}
                            >
                              {mat}
                            </label>
                            <div className="readout text-base">
                              {shown.value.toLocaleString('id-ID', { maximumFractionDigits: shown.unit === 'g/pcs' ? 2 : 3 })}
                            </div>
                            <div className="text-[9px] uppercase tracking-[0.1em] text-steel-faint">{shown.unit}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <form className="tile tone-signal md:col-span-12" onSubmit={resetData} aria-labelledby="reset-title">
          <div className="tile-head">
            <div>
              <div id="reset-title" className="tile-label">Reset Data</div>
              <div className="mt-1.5 text-[11px] text-steel-faint">Mengosongkan bon, riwayat, stok, dan pemakaian dari CASPER untuk semua pengguna. Pengaturan tetap.</div>
            </div>
          </div>
          <div className="tile-body">
            {hapus && hapus !== 'sibuk' && (
              <div className={`alert !mb-4 ${hapus === 'selesai' ? 'alert-success' : 'alert-danger'}`} role="status">
                {hapus === 'selesai' ? <CheckCircle size={16} className="shrink-0" /> : <AlertTriangle size={16} className="shrink-0" />}
                <span>{hapus === 'selesai' ? 'Data sudah kosong dan cadangannya tersimpan di database. Isi Stok Saat Ini di Buat Bon untuk memulai lagi.' : hapus}</span>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="w-full max-w-[220px]">
                <label className="form-label" htmlFor="reset-pin">PIN MatPrep</label>
                <input
                  id="reset-pin" type="password" autoComplete="new-password" required className="form-control"
                  value={pin} onChange={e => setPin(e.target.value)}
                />
              </div>
              <button className="btn btn-outline text-danger" disabled={hapus === 'sibuk'}>
                <Trash2 size={14} />{hapus === 'sibuk' ? 'Mengosongkan…' : 'Reset Data'}
              </button>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-steel-faint">
              Data tapping di CASPER tidak ikut terhapus. Tapping lama tidak dikirim ulang, kecuali diubah di CASPER.
            </p>
          </div>
        </form>
      </div>

      {/* Menempel di bawah layar: tombol simpan selalu terlihat dari bagian mana pun. */}
      <div className={`sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[5px] border bg-iron-850 p-3 shadow-2xl ${kotor ? 'border-signal/60' : 'border-white/[0.12]'}`}>
        <p className="flex min-w-[200px] flex-1 items-start gap-2 text-xs leading-relaxed" role="status">
          {batasSalah.length > 0 ? (
            <><AlertTriangle size={15} className="mt-px shrink-0 text-danger" /><span className="text-danger">Belum bisa disimpan. Maks lebih kecil dari min di Batas Pemakaian per Lot: {batasSalah.join(', ')}.</span></>
          ) : notif === 'sibuk' ? <span className="text-steel">Menyimpan…</span>
            : notif && notif !== 'success' && notif !== 'info' ? (
              <><AlertTriangle size={15} className="mt-px shrink-0 text-danger" /><span className="text-danger">{notif}</span></>
            ) : kotor ? (
              <><Info size={15} className="mt-px shrink-0 text-signal" /><span className="font-semibold text-paper">Ada perubahan yang belum disimpan.</span></>
            ) : notif ? (
              <><CheckCircle size={15} className="mt-px shrink-0 text-success" /><span className="text-success">{notif === 'info' ? 'Pengaturan direset ke nilai default.' : 'Pengaturan berhasil disimpan.'}</span></>
            ) : <span className="text-steel-faint">Semua perubahan sudah tersimpan. Pengaturan berlaku untuk semua pengguna.</span>}
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button className="btn btn-outline" onClick={reset}><RotateCcw size={14} />Reset ke Default</button>
          <button className="btn btn-primary" onClick={() => simpan(settings, 'success')} disabled={!kotor || batasSalah.length > 0 || notif === 'sibuk'}><Save size={14} />Simpan Pengaturan</button>
        </div>
      </div>
    </div>
  );
}
