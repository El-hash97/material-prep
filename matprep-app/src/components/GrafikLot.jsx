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
      ctx.fillText(nama, a.right + 5, nama === 'maks' ? py : py + 8); // maks naik, min turun: tidak bertumpuk saat batasnya berdekatan
    }
    ctx.restore();
  },
};

const noLot = r => r.casper?.tappingNo ?? '—';
const tgl = r => new Date(r.casper?.productionDt ? `${r.casper.productionDt}T00:00:00` : r.waktu).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
const jam = r => new Date(r.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

// Satu kartu = satu material. Sumbu X semua kartu sama: seluruh lot produk itu.
function KartuMaterial({ material, produk, lots, data: { batas, kg, status } }) {
  const min = batas?.min ?? 0, max = batas?.max ?? 0;
  const adaBatas = min > 0 || max > 0;
  const warna = PRODUCT_TONES[produk]?.color ?? C.steel;
  const padat = lots.length > 25; // satu shift bisa sampai 45 lot
  const luar = lots.map((r, i) => ({ r, kg: kg[i], s: status[i] })).filter(x => x.s);

  const options = {
    responsive: true, maintainAspectRatio: false, animation: REDUCED ? false : { duration: 400 },
    layout: { padding: { top: 8, right: adaBatas ? 32 : 8 } },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      garisBatas: { min, max },
      tooltip: {
        backgroundColor: C.tip, borderColor: 'rgba(255,255,255,0.14)', borderWidth: 1,
        titleColor: C.paper, bodyColor: C.steel, padding: 10, cornerRadius: 3, displayColors: false,
        callbacks: {
          title: ([it]) => (it ? `Lot ${noLot(lots[it.dataIndex])} · ${tgl(lots[it.dataIndex])} ${jam(lots[it.dataIndex])}` : ''),
          label: it => `${fmtNum(it.raw)} kg${status[it.dataIndex] ? `, di ${status[it.dataIndex]} batas` : ''}`,
          afterLabel: it => `Furnace ${lots[it.dataIndex].casper?.furnace ?? '—'} · Charge ${lots[it.dataIndex].casper?.chargeNo ?? '—'}`,
        },
      },
    },
    scales: {
      y: {
        grace: '15%', suggestedMin: min > 0 ? min : undefined, suggestedMax: max > 0 ? max : undefined,
        afterDataLimits: s => { if (s.min < 0) s.min = 0; },
        grid: { color: C.grid }, border: { display: false },
        ticks: { color: C.faint, font: { size: 10 }, maxTicksLimit: 4, callback: v => fmtNum(v) },
      },
      x: {
        offset: true, grid: { display: false }, border: { display: false },
        ticks: { color: C.faint, font: { size: 10 }, maxRotation: 0, autoSkipPadding: 6 },
      },
    },
  };

  return (
    <article className={`well min-w-0 ${luar.length ? '!border-danger/45' : ''}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="truncate text-xs font-semibold text-paper" title={material}>{material}</h3>
        <span className="shrink-0 text-[10px] tabular-nums text-steel-faint">
          {adaBatas ? [min > 0 && `min ${fmtNum(min)}`, max > 0 && `maks ${fmtNum(max)}`].filter(Boolean).join(' · ') + ' kg' : 'tanpa batas'}
        </span>
      </div>
      <div className="relative h-[160px]">
        <Line
          role="img" aria-label={`Grafik pemakaian ${material} per lot ${namaLot(produk)}. Angka lengkap ada di Tabel.`}
          plugins={[garisBatas]} options={options}
          data={{
            labels: lots.map(r => String(noLot(r))),
            datasets: [{
              data: kg, spanGaps: true, borderColor: warna, borderWidth: 2, clip: false,
              pointRadius: status.map(s => (s ? 5 : padat ? 2.5 : 4)), pointHoverRadius: 6,
              pointStyle: status.map(s => (s ? 'triangle' : 'circle')),
              pointBackgroundColor: status.map(s => (s ? C.danger : warna)),
              pointBorderColor: C.card, pointBorderWidth: padat ? 1 : 2,
            }],
          }}
        />
      </div>
      {luar.length > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-danger">
          <TriangleAlert size={12} className="mt-px shrink-0" />
          <span>
            Di luar batas: {luar.slice(-3).map(({ r, kg: v }) => `lot ${noLot(r)} (${fmtNum(v)} kg)`).join(', ')}
            {luar.length > 3 && `, dan ${luar.length - 3} lot sebelumnya`}
          </span>
        </p>
      )}
    </article>
  );
}

// Pemakaian per lot (1 tapping = 1 lot) untuk satu produk: semua material sekaligus, batas min/maks dari Pengaturan.
export default function GrafikLot({ rows }) {
  const [pilihProduk, setProduk] = useState(null);

  const data = grafikLot(rows, db.getSettings());
  const produk = data[pilihProduk] ? pilihProduk : kunciLot(rows.find(r => r.jenis === 'lot')?.produk); // awal: produk tapping terakhir
  if (!produk) return <p className="text-xs text-steel-faint">Belum ada lot di shift ini. Koreksi shift tertutup ada di Tabel.</p>;
  const { lots, materials } = data[produk];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Produk">
          {Object.entries(data).map(([p, d]) => (
            <button key={p} type="button" className="seg-btn inline-flex items-center gap-1.5 !border !border-solid !border-white/10" data-active={produk === p} aria-pressed={produk === p} onClick={() => setProduk(p)}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: PRODUCT_TONES[p]?.color }} />
              {namaLot(p)}
              {Object.values(d.materials).some(m => m.status.some(Boolean)) && (
                <TriangleAlert size={11} className={produk === p ? '' : 'text-danger'} role="img" aria-label="ada lot di luar batas" />
              )}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-steel-faint">{lots.length} lot {namaLot(produk)} · mendatar: no. lot · tegak: kg</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Object.entries(materials).map(([m, d]) => <KartuMaterial key={`${produk}-${m}`} material={m} produk={produk} lots={lots} data={d} />)}
      </div>
    </div>
  );
}
