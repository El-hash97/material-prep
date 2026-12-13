import { lazy, Suspense, useState } from 'react';
import { Chart, BarElement, CategoryScale, LinearScale, Tooltip, LineController, LineElement, PointElement } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { db } from '../store/db';
import { todayStr, fmtNum, formatDate } from '../lib/calc';
import { buildDashboard, materialUsageDaily } from '../lib/dashboard';
import { Skel } from '../components/LoadState';
import MaterialIcon from '../components/MaterialIcon';

const MejaInokulasi3D = lazy(() => import('../components/MejaInokulasi3D'));

Chart.register(BarElement, CategoryScale, LinearScale, Tooltip, LineController, LineElement, PointElement);

const C = { paper: '#ECE9E2', steel: '#BEC4C6', dim: '#A8AFB2', faint: '#969EA2', bar: '#59636A', grid: 'rgba(255,255,255,0.07)', signal: '#E86C30', danger: '#EB6A5F', tip: '#1B2125', tipText: '#ECE9E2', tipSub: '#BEC4C6' }; // grafik di card cast iron = token tailwind (lingkup .tile)
const DAYS = 30;

// Grafik pemakaian aktual harian satu material (shift Closed), rata-rata per hari kerja sebagai garis putus.
function UsageChart({ daily, material }) {
  const worked = daily.filter(d => d.total > 0);
  const total = daily.reduce((a, d) => a + d.total, 0);
  const avg = worked.length ? total / worked.length : 0;
  const data = {
    labels: daily.map(d => d.date.slice(8)),
    datasets: [
      { label: material, data: daily.map(d => d.total), backgroundColor: C.signal, hoverBackgroundColor: '#F07E46', borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 22 },
      { type: 'line', label: 'Rata-rata', data: daily.map(() => avg), borderColor: C.steel, borderWidth: 1, borderDash: [3, 3], pointRadius: 0, pointHoverRadius: 0 },
    ],
  };
  const options = {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        filter: item => item.datasetIndex === 0,
        backgroundColor: C.tip, borderColor: 'rgba(255,255,255,0.14)', borderWidth: 1,
        titleColor: C.tipText, bodyColor: C.tipSub, padding: 10, cornerRadius: 3, displayColors: false,
        callbacks: {
          title: items => formatDate(daily[items[0].dataIndex].date),
          label: item => `${fmtNum(item.raw)} kg`,
          afterLabel: item => { const d = daily[item.dataIndex]; return `Red ${fmtNum(d.red)} kg · White ${fmtNum(d.white)} kg`; },
        },
      },
    },
    scales: {
      y: { beginAtZero: true, grid: { color: C.grid }, border: { display: false }, ticks: { color: C.faint, font: { size: 10 }, maxTicksLimit: 5 } },
      x: { grid: { display: false }, border: { display: false }, ticks: { color: C.faint, font: { size: 10 }, maxRotation: 0, autoSkipPadding: 8 } },
    },
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-steel-faint">
        {total > 0 ? (
          <>
            <span>Total {DAYS} hari <b className="font-semibold text-paper">{fmtNum(total)} kg</b></span>
            <span>Rata-rata <b className="font-semibold text-steel">{fmtNum(Math.round(avg * 10) / 10)} kg</b> per hari kerja (garis putus)</span>
          </>
        ) : `Belum ada pemakaian aktual ${material} dalam ${DAYS} hari terakhir`}
      </div>
      <div className="relative h-[200px] sm:h-[230px]">
        <Bar data={data} options={options} aria-label={`Pemakaian harian ${material}`} role="img" />
      </div>
    </>
  );
}

// Dashboard 3D area inokulasi: meja inokulasi + hopper Silicon FC / Mangan / Silicon FCD, timbangan beroda.
export default function Area3D() {
  const settings = db.getSettings();
  const shifts = db.getShifts();
  const today = todayStr();
  const { activeShift, stock } = buildDashboard(shifts, settings, 7, today);
  // sama dengan Dashboard: shift Open = sisa + bon; tanpa shift Open = sisa akhir shift terakhir
  const lines = activeShift
    ? activeShift.bonLines
    : stock.map(r => ({ material: r.material, totalTepat: 0, bonFinal: 0, bonFinalOverride: null, sisaStok: r.stok }));

  // riwayat per jenis material: default material dengan pemakaian terbesar; klik di 3D/daftar/chip mengganti
  const history = Object.fromEntries(lines.map(l => [l.material, materialUsageDaily(shifts, l.material, today, DAYS)]));
  const sum = m => history[m].reduce((a, d) => a + d.total, 0);
  const [picked, setPicked] = useState(null);
  const material = picked && history[picked] ? picked : [...lines].sort((a, b) => sum(b.material) - sum(a.material))[0]?.material;

  return (
    <div className="mx-auto max-w-[1480px] p-4 md:p-7">
      <div className="page-head">
        <div>
          <h1 className="page-title">Area 3D</h1>
          <div className="page-sub">Meja inokulasi, hopper Silicon FC · Mangan · Silicon FCD, timbangan beroda, dolly material dan tumpukan carbon</div>
        </div>
      </div>
      <section className="tile tone-patina">
        <div className="tile-body">
          <Suspense fallback={<div role="status" aria-busy="true"><span className="sr-only">Memuat area 3D…</span><Skel className="h-[480px] w-full md:h-[640px]" /></div>}>
            <MejaInokulasi3D area lines={lines} stokMinimum={settings.stokMinimum} kapasitas={settings.kapasitasTabung} mode={activeShift ? 'saved' : 'pre'} onSelect={setPicked} />
          </Suspense>
        </div>
      </section>
      {material && (
        <section className="tile tone-blue mt-4">
          <div className="tile-body">
            <h2 className="mb-1 text-[13px] font-semibold text-paper">Riwayat pemakaian per material · {DAYS} hari</h2>
            <p className="mb-3 text-[11px] text-steel-faint">Pemakaian aktual dari bon yang sudah ditutup. Pilih material di sini, di daftar, atau klik di area 3D.</p>
            <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Pilih material">
              {lines.map(l => {
                const on = l.material === material;
                return (
                  <button
                    key={l.material}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(l.material)}
                    className={`flex items-center gap-1.5 rounded-[3px] border px-2 py-1 text-[11px] font-semibold transition-colors ${on ? 'border-signal bg-signal text-iron-950' : 'border-white/[0.14] bg-iron-900/90 text-steel hover:text-paper'}`}
                  >
                    <MaterialIcon material={l.material} viewable={false} className="h-5 w-5 rounded-[2px]" />
                    {l.material}
                    <span className={`tabular-nums ${on ? '' : 'text-steel-faint'}`}>{fmtNum(sum(l.material))}</span>
                  </button>
                );
              })}
            </div>
            <UsageChart daily={history[material]} material={material} />
          </div>
        </section>
      )}
    </div>
  );
}
