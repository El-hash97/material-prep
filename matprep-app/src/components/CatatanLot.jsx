import { useEffect, useState } from 'react';
import { db } from '../store/db';
import { fmtNum, namaLot } from '../lib/calc';
import GrafikLot from './GrafikLot';

const jam = iso => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

// Catatan pemakaian per tapping yang dikirim CASPER untuk satu shift (hanya baca). versi berubah = ambil ulang; isi lama
// tetap tampil selama menunggu, jadi pilihan produk dan Grafik/Tabel tidak kembali ke awal.
export default function CatatanLot({ shiftId, versi, className = 'md:col-span-12' }) {
  const [rows, setRows] = useState(null); // null = memuat, 'gagal' = error
  const [tampil, setTampil] = useState('Grafik');
  useEffect(() => {
    let aktif = true;
    db.getCatatanLot(shiftId)
      .then(r => { if (aktif) setRows(r); })
      .catch(e => { console.error(e); if (aktif) setRows(r => (Array.isArray(r) ? r : 'gagal')); });
    return () => { aktif = false; };
  }, [shiftId, versi]);

  const ada = Array.isArray(rows) && rows.length > 0;
  return (
    <section className={`tile tone-signal ${className}`}>
      <div className="tile-head">
        <div>
          <div className="tile-label">Pemakaian dari CASPER</div>
          <div className="mt-1.5 text-[11px] font-medium text-steel-faint">
            {tampil === 'Grafik' ? 'Per lot di shift ini, 1 tapping = 1 lot' : 'Per tapping melting, terbaru di atas'}{ada ? ` · ${rows.length} catatan` : ''}
          </div>
        </div>
        {ada && (
          <div className="segmented shrink-0" role="group" aria-label="Tampilan pemakaian">
            {['Grafik', 'Tabel'].map(t => (
              <button key={t} type="button" className="seg-btn" data-active={tampil === t} aria-pressed={tampil === t} onClick={() => setTampil(t)}>{t}</button>
            ))}
          </div>
        )}
      </div>
      <div className="tile-body">
        {!ada ? (
          <p className="text-xs text-steel-faint" role="status">
            {rows === null ? 'Memuat catatan…' : rows === 'gagal' ? 'Catatan belum bisa dimuat. Tekan Segarkan atau muat ulang halaman.' : 'Belum ada catatan pemakaian di shift ini.'}
          </p>
        ) : tampil === 'Grafik' ? <GrafikLot rows={rows} /> : (
          <div className="-mx-4 max-h-[360px] overflow-auto px-4">
            <table className="data-table min-w-[640px]">
              <thead>
                <tr className="table-header">
                  {['Waktu', 'Furnace', 'Charge', 'Tapping', 'Produk', 'Material terpakai'].map(h => (
                    <th key={h} className="px-3 py-2.5 text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.externalId}-${r.jenis}-${r.produk}-${i}`} className="table-row" title={r.externalId}>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-steel">{jam(r.waktu)}</td>
                    <td className="px-3 py-2.5 text-paper">{r.casper?.furnace ?? '—'}</td>
                    <td className="px-3 py-2.5 tabular-nums text-paper">{r.casper?.chargeNo ?? '—'}</td>
                    <td className="px-3 py-2.5 tabular-nums text-paper">{r.casper?.tappingNo ?? '—'}</td>
                    <td className="px-3 py-2.5 text-steel">
                      {namaLot(r.produk)}
                      {r.jenis === 'penyesuaian' && <div className="text-[10px] font-semibold text-signal">Koreksi shift tertutup</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {r.bahan.map(b => (
                          <span key={b.material} className="whitespace-nowrap text-xs text-steel">
                            {b.material} <strong className="tabular-nums text-paper">{fmtNum(b.kg)} kg</strong>
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
