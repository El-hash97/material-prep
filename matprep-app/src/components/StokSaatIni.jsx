import { useState } from 'react';
import { Save, TriangleAlert } from 'lucide-react';
import { db } from '../store/db';
import { getAllMaterials, formatDate, isOpname } from '../lib/calc';
import MaterialIcon from './MaterialIcon';

// Stok di meja sebelum bon dibuat. Terisi dari sisa shift terakhir; diubah bila hasil hitung fisik berbeda
// atau saat MatPrep pertama kali dipakai. Hanya tampil ketika tidak ada shift Open.
export default function StokSaatIni({ settings, terakhir, sisa, onSimpan }) {
  const mats = getAllMaterials(settings);
  const [draft, setDraft] = useState(() => Object.fromEntries(mats.map(m => [m, String(sisa[m] ?? 0)])));
  const [status, setStatus] = useState(''); // '' | 'sibuk' | pesan galat

  const angka = Object.fromEntries(mats.map(m => [m, draft[m] === '' ? 0 : Number(draft[m])]));
  const salah = mats.filter(m => !(angka[m] >= 0));
  const berubah = mats.some(m => angka[m] !== (sisa[m] ?? 0));
  const menunggu = db.getLotMenunggu().length > 0;

  async function simpan(e) {
    e.preventDefault();
    setStatus('sibuk');
    try {
      await db.simpanOpname(angka);
      onSimpan();
    } catch (err) {
      console.error(err);
      setStatus(err.status === 409
        ? 'Ada shift yang masih Open di perangkat lain. Muat ulang halaman, lalu tutup shift itu dulu.'
        : err.status === 401
          ? 'Sesi MatPrep berakhir, stok belum tersimpan. Muat ulang halaman lalu masuk lagi.'
          : 'Stok belum tersimpan. Periksa koneksi lalu coba lagi.');
    }
  }

  return (
    <form className="tile tone-patina md:col-span-12" onSubmit={simpan} aria-labelledby="stok-title">
      <div className="tile-head">
        <div>
          <div id="stok-title" className="tile-label">Stok Saat Ini</div>
          <div className="mt-1.5 text-[11px] text-steel-faint">
            {!terakhir ? 'Belum ada data. Isi stok yang sudah ada di meja sebelum membuat bon pertama.'
              : isOpname(terakhir) ? `Hasil hitung ${formatDate(terakhir.tanggal)} · ubah bila jumlah di lapangan berbeda`
                : `Sisa shift ${terakhir.shift} ${formatDate(terakhir.tanggal)} · ubah bila jumlah di lapangan berbeda`}
          </div>
        </div>
        <button className="btn btn-primary btn-sm" disabled={!berubah || salah.length > 0 || status === 'sibuk'}>
          <Save size={14} />{status === 'sibuk' ? 'Menyimpan…' : 'Simpan Stok'}
        </button>
      </div>
      <div className="tile-body">
        {(salah.length > 0 || (status && status !== 'sibuk')) && (
          <div className="alert alert-danger !mb-3" role="alert">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" />
            <span>{salah.length > 0 ? `Isi angka 0 atau lebih: ${salah.join(', ')}.` : status}</span>
          </div>
        )}
        <p className="mb-3 text-[11px] leading-relaxed text-steel-faint">
          Bon dikurangi stok ini, jadi material yang sudah cukup tidak dibon ulang.
          {menunggu && ' Pemakaian CASPER yang masih menunggu dianggap sudah termasuk dalam angka yang Anda simpan.'}
        </p>
        <div className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
          {mats.map((m, i) => (
            <div key={m} className="flex items-center justify-between gap-3 border-b border-white/[0.05] py-2">
              <span className="flex min-w-0 items-center gap-2">
                <MaterialIcon material={m} />
                <label htmlFor={`stok-${i}`} title={m} className="truncate text-[13px] font-semibold text-paper">{m}</label>
              </span>
              <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-steel-faint">
                <input
                  id={`stok-${i}`} type="number" min="0" step="any" inputMode="decimal"
                  className="form-control w-24 py-1.5 text-right text-xs font-semibold"
                  value={draft[m]}
                  aria-invalid={salah.includes(m)}
                  onFocus={e => e.target.select()}
                  onChange={e => setDraft(d => ({ ...d, [m]: e.target.value }))}
                />
                kg
              </span>
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}
