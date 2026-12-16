import { useState } from 'react';
import { Chart, CategoryScale, LinearScale, LineController, LineElement, PointElement, Tooltip } from 'chart.js';
import { Line } from 'react-chartjs-2';
import { TriangleAlert } from 'lucide-react';
import { db } from '../store/db';
import { PRODUCT_TONES } from '../constants/defaults';
import { fmtNum, grafikLot, kunciLot, namaLot } from '../lib/calc';

Chart.register(CategoryScale, LinearScale, LineController, LineElement, PointElement, Tooltip);

const C = { card: '#23292D', steel: '#BEC4C6', faint: '#969EA2', grid: 'rgba(255,255,255,0.07)', danger: '#EB6A5F', tip: '#1B2125', paper: '#ECE9E2' };
const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FONT = 'Plus Jakarta Sans, sans-serif';

// Garis batas digambar selebar grafik, bukan sebagai dataset: satu lot saja tetap punya garis.
const garisBatas = {
  id: 'garisBatas',
  afterDatasetsDraw({ ctx, chartArea: a, scales: { y } }, _, { min, max }) {
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = C.steel;
    ctx.setLineDash([5, 4]);
    ctx.font = `600 10px ${FONT}`;
    for (const [nama, v] of [['maks', max], ['min', min]]) {
      if (!(v > 0)) continue;
      const py = y.getPixelForValue(v);
      ctx.beginPath();
      ctx.moveTo(a.left, py);
      ctx.lineTo(a.right, py);
      ctx.stroke();
      ctx.fillText(`${nama} ${fmtNum(v)}`, a.right + 6, py + 3);
    }
    ctx.restore();
  },
};

const noLot = r => r.casper?.tappingNo ?? '—';
const tgl = r => new Date(r.casper?.productionDt ? `${r.casper.productionDt}T00:00:00` : r.waktu).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
const jam = r => new Date(r.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

function Pilihan({ label, items, aktif, onPilih }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {items.map(({ nama, teks = nama, warna, luar }) => (
        <button key={nama} type="button" className="seg-btn inline-flex items-center gap-1.5 !border !border-solid !border-white/10" data-active={aktif === nama} aria-pressed={aktif === nama} onClick={() => onPilih(nama)}>
          {warna && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: warna }} />}
          {teks}
          {luar && <TriangleAlert size={11} className={aktif === nama ? '' : 'text-danger'} role="img" aria-label="ada lot di luar batas" />}
        </button>
      ))}
    </div>
  );
}

// Pemakaian satu material per lot (1 tapping = 1 lot) untuk satu produk, dengan batas min/maks dari Pengaturan.
export default function GrafikLot({ rows }) {
  const [pilihProduk, setProduk] = useState(null);
  const [pilihMaterial, setMaterial] = useState(null);

  const data = grafikLot(rows, db.getSettings());
  const produk = data[pilihProduk] ? pilihProduk : kunciLot(rows.find(r => r.jenis === 'lot')?.produk); // awal: produk tapping terakhir
  if (!produk) return <p className="text-xs text-steel-faint">Belum ada lot di shift ini. Koreksi shift tertutup ada di Tabel.</p>;

  const { lots, materials } = data[produk];
  const nama = Object.keys(materials);
  const material = nama.includes(pilihMaterial) ? pilihMaterial : nama[0];
  if (!material) return <p className="text-xs text-steel-faint">Belum ada material terpakai.</p>;

  const { batas, kg, status } = materials[material];
  const min = batas?.min ?? 0, max = batas?.max ?? 0;
  const warna = PRODUCT_TONES[produk]?.color ?? C.steel;
  const luar = lots.map((r, i) => ({ r, kg: kg[i], s: status[i] })).filter(x => x.s).reverse();
  const padat = lots.length > 25; // satu shift bisa sampai 45 lot
  const adaLuar = m => m.status.some(Boolean);

  const options = {
    responsive: true, maintainAspectRatio: false, animation: REDUCED ? false : { duration: 400 },
    layout: { padding: { top: 8, right: min > 0 || max > 0 ? 64 : 8 } },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      garisBatas: { min, max },
      tooltip: {
        backgroundColor: C.tip, borderColor: 'rgba(255,255,255,0.14)', borderWidth: 1,
        titleColor: C.paper, bodyColor: C.steel, padding: 10, cornerRadius: 3, displayColors: false,
        callbacks: {
          title: ([it]) => (it ? `Lot ${noLot(lots[it.dataIndex])} · ${tgl(lots[it.dataIndex])} ${jam(lots[it.dataIndex])}` : ''),
          label: it => `${material} ${fmtNum(it.raw)} kg${status[it.dataIndex] ? `, di ${status[it.dataIndex]} batas` : ''}`,
          afterLabel: it => `Furnace ${lots[it.dataIndex].casper?.furnace ?? '—'} · Charge ${lots[it.dataIndex].casper?.chargeNo ?? '—'}`,
        },
      },
    },
    scales: {
      y: {
        grace: '15%', suggestedMin: min > 0 ? min : undefined, suggestedMax: max > 0 ? max : undefined,
        afterDataLimits: s => { if (s.min < 0) s.min = 0; },
        grid: { color: C.grid }, border: { display: false },
        ticks: { color: C.faint, font: { size: 10 }, maxTicksLimit: 5, callback: v => fmtNum(v) },
      },
      x: {
        offset: true, grid: { display: false }, border: { display: false },
        title: { display: true, text: 'No. lot', color: C.faint, font: { size: 10 } },
        ticks: { color: C.faint, font: { size: 10 }, maxRotation: 0, autoSkipPadding: 4 },
      },
    },
  };

  return (
    <div className="space-y-3">
      <Pilihan label="Produk" aktif={produk} onPilih={setProduk}
        items={Object.entries(data).map(([p, d]) => ({ nama: p, teks: namaLot(p), warna: PRODUCT_TONES[p]?.color, luar: Object.values(d.materials).some(adaLuar) }))} />
      <Pilihan label="Material" aktif={material} onPilih={setMaterial} items={nama.map(m => ({ nama: m, luar: adaLuar(materials[m]) }))} />
      <div className="text-[11px] text-steel-faint">
        {material} {namaLot(produk)}, kg per lot{!(min > 0 || max > 0) && ' · batas min dan maks belum diatur di Pengaturan'}
      </div>
      <div className="relative h-[220px] sm:h-[260px]">
        <Line
          role="img" aria-label={`Grafik pemakaian ${material} per lot ${namaLot(produk)}. Angka lengkap ada di Tabel.`}
          plugins={[garisBatas]} options={options}
          data={{
            labels: lots.map(r => String(noLot(r))),
            datasets: [{
              data: kg, spanGaps: true, borderColor: warna, borderWidth: 2, clip: false,
              pointRadius: status.map(s => (s ? 6 : padat ? 3 : 4)), pointHoverRadius: 7,
              pointStyle: status.map(s => (s ? 'triangle' : 'circle')),
              pointBackgroundColor: status.map(s => (s ? C.danger : warna)),
              pointBorderColor: C.card, pointBorderWidth: padat ? 1 : 2,
            }],
          }}
        />
      </div>
      {luar.length > 0 && (
        <ul className="space-y-1 text-xs text-danger" role="status">
          {luar.slice(0, 3).map(({ r, kg: v, s }) => (
            <li key={r.externalId} className="flex items-start gap-1.5">
              <TriangleAlert size={13} className="mt-px shrink-0" />
              {material} lot {noLot(r)}: {fmtNum(v)} kg, {s === 'atas' ? `di atas maks ${fmtNum(max)}` : `di bawah min ${fmtNum(min)}`} kg
            </li>
          ))}
          {luar.length > 3 && <li className="pl-5 text-steel-faint">dan {luar.length - 3} lot lain, lihat titik merah di grafik</li>}
        </ul>
      )}
    </div>
  );
}
