import { useState, useEffect, useRef } from 'react';
import {
  Chart, BarElement, CategoryScale, LinearScale, Tooltip,
  LineController, LineElement, PointElement,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import {
  Plus, ArrowRight, ChevronRight, ChevronDown, ChevronUp, Database,
  TriangleAlert, CircleAlert, CircleCheck, CircleDashed, RefreshCw,
} from 'lucide-react';
import useStore from '../store/useStore';
import { db } from '../store/db';
import { PRODUCTS, PRODUCT_TONES } from '../constants/defaults';
import { formatDate, fmtNum, todayStr, isOpname, namaLot } from '../lib/calc';
import { buildDashboard, materialUsageDaily } from '../lib/dashboard';
import { buildStory } from '../lib/story';
import StoryLoop from '../components/StoryLoop';
import MaterialIcon from '../components/MaterialIcon';
import CatatanLot from '../components/CatatanLot';

Chart.register(BarElement, CategoryScale, LinearScale, Tooltip, LineController, LineElement, PointElement);
Chart.defaults.font.family = 'Plus Jakarta Sans, sans-serif';

const C = { paper: '#ECE9E2', steel: '#BEC4C6', dim: '#A8AFB2', faint: '#969EA2', bar: '#59636A', grid: 'rgba(255,255,255,0.07)', signal: '#E86C30', danger: '#EB6A5F', tip: '#1B2125', tipText: '#ECE9E2', tipSub: '#BEC4C6' }; // grafik di card cast iron = token tailwind (lingkup .tile)
const fmt1 = n => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
// Lot dibulatkan ke bawah (0,1) agar stok tidak dilebih-lebihkan.
const fmtLot = n => fmt1(Math.floor(n * 10) / 10);
const pctOf = (v, max) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const stagger = i => ({ '--i': i });

// Angka naik dari nilai sebelumnya ke target (ease-out cubic). Reduced motion: langsung ke target.
function useCountUp(target, ms = 700) {
  const [shown, setShown] = useState(REDUCED ? target : 0);
  const from = useRef(REDUCED ? target : 0);
  useEffect(() => {
    const a = from.current;
    const start = performance.now();
    let raf;
    const tick = now => {
      const t = REDUCED ? 1 : Math.min(1, (now - start) / ms);
      const v = a + (target - a) * (1 - (1 - t) ** 3);
      from.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

const STATUS = {
  crit:  { Icon: TriangleAlert, label: 'Kritis', icon: 'text-danger', fill: 'bg-danger' },
  warn:  { Icon: CircleAlert, label: 'Rendah', icon: 'text-signal', fill: 'bg-signal' },
  ok:    { Icon: CircleCheck, label: 'Aman', icon: 'text-success', fill: 'bg-steel' },
  unset: { Icon: CircleDashed, label: 'Min belum diatur', icon: 'text-steel-faint', fill: 'bg-steel-dim' },
};

const GENTANI_MAX = 120; // ujung kanan batang gentani, %
const GENTANI = {
  over: { Icon: TriangleAlert, label: 'Di atas gentani', icon: 'text-danger' },
  warn: { Icon: CircleAlert, label: 'Waspada', icon: 'text-signal' },
  ok:   { Icon: CircleCheck, label: 'Aman', icon: 'text-success' },
};

function TileHead({ label, meta, children }) {
  return (
    <div className="tile-head">
      <div>
        <div className="tile-label">{label}</div>
        {meta && <div className="mt-1.5 text-[11px] font-medium text-steel-faint">{meta}</div>}
      </div>
      {children}
    </div>
  );
}

function Empty({ children, action }) {
  return (
    <div className="flex min-h-[160px] flex-col items-center justify-center gap-2 px-6 text-center">
      <span className="grid h-8 w-8 place-items-center rounded-full border border-white/10 text-steel-faint">
        <Database size={14} />
      </span>
      <p className="max-w-[260px] text-xs leading-relaxed text-steel-faint">{children}</p>
      {action}
    </div>
  );
}

function Delta({ value, label }) {
  if (value === null) return <span>belum ada pembanding</span>;
  return (
    <>
      <span className="font-bold text-paper">{value >= 0 ? '▲' : '▼'} {fmt1(Math.abs(value))}%</span>
      <span>vs {label}</span>
    </>
  );
}

function Spark({ values }) {
  const max = Math.max(...values);
  if (max <= 0) return <div className="h-[26px]" />;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 118 + 1, 23 - (v / max) * 20]);
  const [lx, ly] = pts.at(-1);
  return (
    <svg viewBox="0 0 120 26" className="h-[26px] w-full" preserveAspectRatio="none" aria-hidden="true">
      <polyline className="anim-draw" pathLength="1" fill="none" stroke={C.steel} strokeWidth="1.5" vectorEffect="non-scaling-stroke" points={pts.map(p => p.join(',')).join(' ')} />
      <circle cx={lx} cy={ly} r="2.5" fill={C.paper} />
    </svg>
  );
}

function Mix({ parts }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className="my-2.5 flex h-1.5 gap-0.5 overflow-hidden rounded-[2px] bg-white/[0.06]">
      {total > 0 && parts.filter(p => p.value > 0).map((p, i) => (
        <i key={p.key} className="anim-grow rounded-[2px]" style={{ ...stagger(i + 2), flex: p.value, backgroundColor: p.color }} title={`${p.key}: ${p.value}`} />
      ))}
    </div>
  );
}

// value: angka (dihitung naik) atau null (tampil "—"). Pembaca layar mendapat nilai akhir saja.
function Kpi({ label, value, unit, children, foot }) {
  const n = useCountUp(value ?? 0);
  return (
    <div className="flex min-w-0 flex-col bg-iron-850 px-4 py-3.5">
      <div className="tile-label">{label}</div>
      <div className="readout mt-2 flex flex-wrap items-baseline text-[24px] sm:text-[28px]">
        {value === null ? '—' : (
          <>
            <span aria-hidden="true">{fmtNum(Math.round(n))}</span>
            <span className="sr-only">{fmtNum(value)}</span>
          </>
        )}
        {unit && <span className="ml-1 text-xs font-medium text-steel-faint">{unit}</span>}
      </div>
      {children}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-steel-dim">{foot}</div>
    </div>
  );
}

function StockRow({ r, i }) {
  const st = STATUS[r.status];
  return (
    <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-t border-white/[0.05] py-2.5 first:border-t-0 sm:grid-cols-[28px_minmax(110px,1.1fr)_minmax(120px,2fr)_76px_92px]">
      <MaterialIcon material={r.material} />
      <div className="min-w-0">
        <div className="truncate text-[13px] font-semibold text-paper">{r.material}</div>
        <div className="truncate text-[11px] text-steel-faint">
          <span className="sm:hidden">{fmtNum(r.stok)} kg · </span>
          {r.over && <span className="font-semibold text-danger">over-use {fmtNum(r.terpakai - r.tersedia)} kg · </span>}
          {r.terpakai !== null && !r.over && `terpakai ${fmtNum(r.terpakai)} kg · `}
          {r.min > 0 ? `min ${fmtNum(r.min)} kg` : 'minimum belum diatur'}
          {r.projected && (r.akhir < 0
            ? <span className="font-semibold text-danger"> · akhir shift kurang ±{fmtNum(Math.round(-r.akhir))} kg</span>
            : ` · akhir shift ≈ ${fmtNum(Math.round(r.akhir))} kg`)}
        </div>
      </div>
      <div
        className="relative col-span-2 col-start-2 h-[18px] sm:col-span-1 sm:col-start-auto"
        title={`${fmtNum(r.stok)} kg dari kapasitas ${fmtNum(r.cap)} kg${r.min > 0 ? `, minimum ${fmtNum(r.min)} kg` : ''}`}
      >
        <span className="absolute inset-x-0 top-[7px] h-1 rounded-[2px] bg-iron-700" />
        <span className={`anim-grow absolute left-0 top-[5px] h-2 rounded-r-[4px] transition-[width] duration-700 ease-out ${st.fill}`} style={{ ...stagger(i), width: pctOf(r.stok, r.cap) }} />
        {r.min > 0 && <span className="absolute inset-y-px w-0.5 rounded-[1px] bg-paper" style={{ left: pctOf(r.min, r.cap) }} />}
      </div>
      <div className="readout hidden text-right text-[13px] sm:block">{fmtNum(r.stok)}<span className="ml-0.5 text-[10px] font-medium text-steel-faint">kg</span></div>
      <div className="col-start-3 row-start-1 text-right sm:col-start-auto sm:row-start-auto">
        <div className="readout text-[13px]" title={r.perLot ? `1 lot besar ≈ ${fmt1(r.perLot)} kg (${r.coverBasis})` : 'Material tidak dipakai produk mana pun'}>
          {r.cover === null ? '—' : `${fmtLot(r.cover)} lot`}
        </div>
        <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-steel-dim">
          <st.Icon size={11} className={st.icon} />{st.label}
        </div>
      </div>
    </div>
  );
}

// Detail input planning shift aktif (atau shift terakhir): lot kecil → lot besar → pcs, total bon.
function PlanTile({ plan, navigate }) {
  const open = plan.status === 'Open';
  return (
    <section className="tile tone-amber md:col-span-12">
      <TileHead
        label="Rencana produksi"
        meta={`Shift ${plan.shift} · ${formatDate(plan.tanggal)}${plan.waktu ? ` · ${plan.waktu}` : ''} · ${open ? 'Open' : 'shift terakhir, sudah ditutup'}`}
      >
        <button className="btn btn-ghost btn-xs" onClick={() => navigate('planning')}>Buat Bon<ChevronRight size={12} /></button>
      </TileHead>
      <div className="tile-body grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[4px] border border-white/[0.08] bg-white/[0.08] sm:grid-cols-4">
          {plan.products.map(x => (
            <div key={x.p} className="bg-iron-850 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-paper">
                <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: PRODUCT_TONES[x.p].color }} />{x.p}
              </div>
              <div className={`readout mt-2 text-2xl ${x.lotKecil ? '' : 'text-steel-faint'}`}>
                {fmtNum(x.lotKecil)}<span className="ml-1 text-[11px] font-medium text-steel-faint">lot kecil</span>
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-steel-dim">{fmtNum(x.lotBesar)} lot besar · {fmtNum(x.pcs)} pcs</div>
            </div>
          ))}
        </div>
        <dl className="grid content-start gap-x-4 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="tile-label">Total produksi</dt>
            <dd className="readout mt-1.5 text-lg">{fmtNum(plan.total.lotBesar)}<span className="ml-1 text-[11px] font-medium text-steel-faint">lot besar</span></dd>
            <dd className="text-[11px] tabular-nums text-steel-faint">{fmtNum(plan.total.lotKecil)} lot kecil · {fmtNum(plan.total.pcs)} pcs</dd>
          </div>
          <div>
            <dt className="tile-label">Bon material</dt>
            <dd className="readout mt-1.5 text-lg">{fmtNum(plan.bonKg)}<span className="ml-1 text-[11px] font-medium text-steel-faint">kg</span></dd>
            <dd className="text-[11px] tabular-nums text-steel-faint">{fmtNum(plan.karung)} karung · {plan.materials} material</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

// Pengebonan hari ini per material untuk shift yang dipilih (Red / White): bar kg skala linear,
// identitas material lewat foto karung, kg + karung tampil sekaligus. Bon shift yang sama dijumlahkan.
function BonTodayTile({ data, navigate, defaultShift }) {
  const [shift, setShift] = useState(defaultShift);
  const [all, setAll] = useState(false);
  const total = sh => {
    const bons = data.bons.filter(b => b.shift === sh);
    return { bons, kg: bons.reduce((a, b) => a + b.kg, 0), karung: bons.reduce((a, b) => a + b.karung, 0) };
  };
  const cur = total(shift);
  const idx = new Set(data.bons.map((b, i) => (b.shift === shift ? i : -1)));
  const rows = data.materials
    .map(m => {
      const parts = m.parts.filter(p => idx.has(p.bon));
      return { material: m.material, kg: parts.reduce((a, p) => a + p.kg, 0), karung: parts.reduce((a, p) => a + p.karung, 0) };
    })
    .filter(m => m.kg > 0)
    .sort((a, b) => b.kg - a.kg);
  const max = Math.max(1, ...rows.map(m => m.kg));
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <section className="tile tone-signal md:col-span-5">
      <TileHead
        label="Pengebonan hari ini"
        meta={cur.bons.length ? `Shift ${shift} · ${fmtNum(Math.round(cur.kg))} kg · ${fmtNum(cur.karung)} karung` : formatDate(todayStr())}
      >
        <div className="segmented" role="group" aria-label="Pengebonan per shift">
          {['Red', 'White'].map(sh => (
            <button key={sh} type="button" className="seg-btn" data-active={shift === sh} aria-pressed={shift === sh} onClick={() => { setShift(sh); setAll(false); }}>
              {sh}
            </button>
          ))}
        </div>
      </TileHead>
      <div className="tile-body">
        {cur.bons.length === 0 ? (
          <Empty action={<button className="btn btn-outline btn-sm" onClick={() => navigate('planning')}><Plus size={13} />Buat Bon</button>}>
            Belum ada bon Shift {shift} hari ini.
          </Empty>
        ) : (
          <>
            <ul className="m-0 flex list-none flex-col gap-3 p-0" key={shift}>
              {shown.map((m, i) => (
                <li key={m.material} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3">
                  <MaterialIcon material={m.material} />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-paper">{m.material}</div>
                    <div className="mt-1.5 h-2 rounded-[2px] bg-iron-700">
                      <div className="anim-grow h-full rounded-r-[4px] bg-steel" style={{ ...stagger(i), width: pctOf(m.kg, max) }} />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="readout text-[13px]">{fmtNum(Math.round(m.kg))}<span className="ml-0.5 text-[10px] font-medium text-steel-faint">kg</span></div>
                    <div className="mt-0.5 text-[10px] tabular-nums text-steel-faint">{fmtNum(m.karung)} karung</div>
                  </div>
                </li>
              ))}
            </ul>
            {rows.length > 6 && (
              <button className="btn btn-ghost btn-xs mt-2" onClick={() => setAll(v => !v)}>
                {all ? <>Tampilkan 6 teratas<ChevronUp size={12} /></> : <>Tampilkan {rows.length - 6} material lainnya<ChevronDown size={12} /></>}
              </button>
            )}
            <ol className="m-0 mt-3 flex list-none flex-col gap-1.5 border-t border-white/[0.06] p-0 pt-3">
              {cur.bons.map(b => (
                <li key={b.id} className="flex items-center justify-between gap-3 text-[11px]">
                  <span className="inline-flex min-w-0 items-center gap-2 text-steel">
                    <span className="truncate">Bon Shift {b.shift}{b.waktu ? ` · ${b.waktu}` : ''}</span>
                    <span className="inline-flex items-center gap-1 text-steel-faint">
                      <span className={`h-1.5 w-1.5 rounded-full ${b.status === 'Open' ? 'bg-signal' : 'bg-steel-faint'}`} />{b.status}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-paper">{fmtNum(Math.round(b.kg))} kg · {fmtNum(b.karung)} karung</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </section>
  );
}

function GentaniRow({ r, ambang, i }) {
  const MAX = GENTANI_MAX;
  const fill = r.status === 'over' ? 'bg-danger' : r.status === 'warn' ? 'bg-signal' : 'bg-steel';
  return (
    <div
      className="grid grid-cols-[minmax(84px,120px)_minmax(0,1fr)_48px] items-center gap-2.5 text-xs"
      title={`${r.material}: ${fmtNum(Math.round(r.pemakaian))} kg dari batas ${fmtNum(Math.round(r.batas))} kg`}
    >
      <span className="truncate font-semibold text-paper">{r.material}</span>
      <div className="relative h-3.5">
        <span className="absolute inset-x-0 top-[5px] h-1 rounded-[2px] bg-iron-700" />
        <span className={`anim-grow absolute left-0 top-1 h-1.5 rounded-r-[4px] transition-[width] duration-700 ease-out ${fill}`} style={{ ...stagger(i), width: pctOf(r.pct, MAX) }} />
        <span className="absolute inset-y-0 w-px bg-steel-dim" style={{ left: pctOf(ambang, MAX) }} />
        <span className="absolute inset-y-0 w-0.5 bg-paper" style={{ left: pctOf(100, MAX) }} />
      </div>
      <span className="readout text-right text-xs">{r.pct > MAX && '▸'}{Math.round(r.pct)}%</span>
    </div>
  );
}

function Trend({ daily, nama }) {
  // Stagger kolom hanya saat pertama tampil; ganti rentang waktu memakai transisi biasa Chart.js.
  const entered = useRef(false);
  const worked = daily.filter(d => d.total > 0);
  const avg = worked.length ? worked.reduce((a, d) => a + d.total, 0) / worked.length : 0;
  const last = daily.length - 1;
  const data = {
    labels: daily.map(d => d.date.slice(8)),
    datasets: [
      {
        label: 'Pemakaian',
        data: daily.map(d => d.total),
        backgroundColor: daily.map((_, i) => (i === last ? C.signal : C.bar)),
        hoverBackgroundColor: daily.map((_, i) => (i === last ? C.signal : C.faint)),
        borderRadius: { topLeft: 4, topRight: 4 },
        borderSkipped: 'bottom',
        maxBarThickness: 22,
      },
      {
        type: 'line',
        label: 'Rata-rata',
        data: daily.map(() => avg),
        borderColor: C.steel,
        borderWidth: 1,
        borderDash: [3, 3],
        pointRadius: 0,
        pointHoverRadius: 0,
      },
    ],
  };
  const options = {
    responsive: true, maintainAspectRatio: false,
    animation: REDUCED ? false : {
      duration: 700,
      easing: 'easeOutQuart',
      onComplete: () => { entered.current = true; },
      delay: ctx => (ctx.type === 'data' && ctx.mode === 'default' && !entered.current ? ctx.dataIndex * 35 : 0),
    },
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
          afterLabel: item => {
            const d = daily[item.dataIndex];
            return `Red ${fmtNum(d.red)} kg · White ${fmtNum(d.white)} kg`;
          },
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true, grid: { color: C.grid }, border: { display: false },
        ticks: { color: C.faint, font: { size: 10 }, maxTicksLimit: 5, callback: v => (v >= 1000 ? `${fmt1(v / 1000)}k` : v) },
      },
      x: {
        grid: { display: false }, border: { display: false },
        ticks: { color: C.faint, font: { size: 10 }, maxRotation: 0, autoSkipPadding: 8 },
      },
    },
  };
  return (
    <>
      <div className="mb-3 text-[11px] text-steel-faint">
        {avg > 0 ? <>Garis putus = rata-rata <span className="font-semibold text-steel">{avg < 100 ? fmt1(avg) : fmtNum(Math.round(avg))} kg</span> per hari kerja</> : 'Belum ada pemakaian aktual'}
      </div>
      <div className="relative h-[180px] sm:h-[230px]">
        <Bar data={data} options={options} aria-label={`Pemakaian harian ${nama}`} role="img" />
      </div>
    </>
  );
}

const kg2 = n => fmtNum(Math.round(n * 100) / 100);

// Produksi dan pemakaian hari ini per material terhadap gentani. riwayat (rentang 7 atau 30 hari): tambah grafik per hari, klik material untuk menggantinya.
function HarianTile({ d, shifts, riwayat, ambang }) {
  const [pilih, setPilih] = useState(null); // null = semua material
  const { products, materials, lot, rencana, pcs, kg } = d.usageToday;
  const material = riwayat && materials.some(m => m.material === pilih) ? pilih : null;
  const nama = material ?? 'Semua material';
  const daily = material ? materialUsageDaily(shifts, material, todayStr(), d.daily.length) : d.daily;
  const Baris = riwayat ? 'button' : 'div';
  const klik = m => (riwayat ? { type: 'button', 'aria-pressed': material === m, onClick: () => setPilih(m) } : {});
  return (
    <section className="tile tone-blue md:col-span-12">
      <TileHead label="Pemakaian harian" meta={`Hari ini ${formatDate(todayStr())} · produksi dan pemakaian terhadap gentani`} />
      <div className={`tile-body grid grid-cols-1 gap-x-6 gap-y-5 ${riwayat ? 'xl:grid-cols-2' : ''}`}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="text-xs font-semibold text-steel">Produksi hari ini</h3>
            <span className="readout text-xl">{fmtNum(lot)}</span>
            <span className="text-[11px] text-steel-faint">dari {fmtNum(rencana)} lot besar · {fmtNum(pcs)} pcs</span>
          </div>
          {products.length === 0 ? (
            <p className="mt-2 text-[11px] text-steel-faint">Belum ada bon atau tapping hari ini.</p>
          ) : (
            <ul className="m-0 mt-2.5 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-3">
              {products.map(x => (
                <li key={x.p} className="well !p-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-paper">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRODUCT_TONES[x.p].color }} />{namaLot(x.p)}
                  </div>
                  <div className="mt-1 text-sm font-semibold tabular-nums text-paper">
                    {fmtNum(x.lot)}<span className="text-[11px] font-medium text-steel-faint"> / {fmtNum(x.rencana)} lot</span>
                  </div>
                  <div className="text-[11px] tabular-nums text-steel-faint">{fmtNum(x.pcs)} pcs</div>
                </li>
              ))}
            </ul>
          )}
          {riwayat && (
            <>
              <h3 className="mb-1 mt-5 text-xs font-semibold text-steel">{nama}, kg per hari · {daily.length} hari terakhir</h3>
              <Trend key={nama} daily={daily} nama={nama} />
            </>
          )}
        </div>

        <div className="min-w-0">
          {materials.length === 0 ? (
            <Empty>Pemakaian per material muncul setelah tapping pertama hari ini masuk dari CASPER.</Empty>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="text-xs font-semibold text-steel">Pemakaian hari ini terhadap gentani</h3>
                <Baris {...klik(null)} className={`text-xs font-semibold tabular-nums ${riwayat ? 'transition-colors hover:text-signal' : ''} ${riwayat && material === null ? 'text-signal' : 'text-paper'}`}>
                  Semua material {kg2(kg)} kg
                </Baris>
              </div>
              <ul className="m-0 list-none p-0">
                {materials.map((m, i) => {
                  const aktif = material === m.material;
                  const st = GENTANI[m.status];
                  const bagian = products.filter(x => m.per[x.p] > 0).map(x => ({ nama: namaLot(x.p), kg: m.per[x.p], warna: PRODUCT_TONES[x.p].color }));
                  // pemakaian dari shift tanpa catatan CASPER tidak punya rincian produk
                  const lain = m.kg - bagian.reduce((t, x) => t + x.kg, 0);
                  if (lain > 0.005) bagian.push({ nama: 'Tanpa rincian produk', kg: lain, warna: C.dim });
                  return (
                    <li key={m.material} className="border-t border-white/[0.05]">
                      <Baris {...klik(m.material)}
                        className={`group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-2 py-2 sm:py-1.5 text-left sm:grid-cols-[136px_minmax(0,1fr)_112px] ${riwayat ? 'transition-colors hover:bg-white/[0.04]' : ''} ${aktif ? 'bg-white/[0.06]' : ''}`}>
                        <span className={`truncate text-xs font-semibold ${riwayat ? 'group-hover:text-signal' : ''} ${aktif ? 'text-signal' : 'text-paper'}`} title={m.material}>{m.material}</span>
                        <span className="order-last col-span-2 block min-w-0 sm:order-none sm:col-span-1">
                          {m.pct !== null && (
                            <span className="relative block h-4" aria-hidden="true">
                              <span className="absolute inset-x-0 top-1.5 h-1 rounded-[2px] bg-iron-700" />
                              <span className="anim-grow absolute left-0 top-0.5 flex h-3 gap-0.5 overflow-hidden rounded-r-[4px] transition-[width] duration-700 ease-out" style={{ ...stagger(i), width: pctOf(m.pct, GENTANI_MAX) }}>
                                {bagian.map(x => <i key={x.nama} style={{ flex: x.kg, backgroundColor: x.warna }} title={`${x.nama} ${kg2(x.kg)} kg`} />)}
                              </span>
                              <span className="absolute inset-y-0 w-px bg-steel-dim" style={{ left: pctOf(ambang, GENTANI_MAX) }} />
                              <span className="absolute inset-y-0 w-0.5 bg-paper" style={{ left: pctOf(100, GENTANI_MAX) }} />
                            </span>
                          )}
                          <span className="mt-1 block text-[10px] leading-snug tabular-nums text-steel-faint">
                            {bagian.map(x => `${x.nama} ${kg2(x.kg)}`).join(' · ')}
                          </span>
                        </span>
                        <span className="text-right tabular-nums">
                          <span className="flex items-center justify-end gap-1 text-xs font-semibold text-paper">
                            {st && <st.Icon size={11} className={st.icon} role="img" aria-label={st.label} />}
                            {m.pct === null ? `${kg2(m.kg)} kg` : `${m.pct > GENTANI_MAX ? '▸' : ''}${Math.round(m.pct)}%`}
                          </span>
                          <span className="block text-[10px] text-steel-faint">{m.pct === null ? 'tanpa gentani' : `${kg2(m.kg)} / ${kg2(m.batas)} kg`}</span>
                        </span>
                      </Baris>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-[10px] leading-relaxed text-steel-faint">
                Warna batang = produk, sama dengan kartu produksi. {riwayat ? 'Klik material untuk melihat grafik hariannya.' : 'Pilih 7 atau 30 Hari di atas untuk grafik per hari.'} Garis tipis = waspada {ambang}%, garis tebal = 100% gentani. Batas kg = kebutuhan per lot di Pengaturan × lot yang sudah tercatat memakai material itu.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export default function Dashboard() {
  const navigate = useStore(s => s.navigate);
  const setCurrentBonId = useStore(s => s.setCurrentBonId);
  const [period, setPeriod] = useState(1);
  const [showAllStock, setShowAllStock] = useState(false);
  const [segar, setSegar] = useState({ n: 0, sibuk: false, gagal: false, jam: new Date() }); // n: versi data, jam: terakhir berhasil diambil

  const settings = db.getSettings();
  const shifts = db.getShifts();
  const d = buildDashboard(shifts, settings, period, todayStr());
  const { kpis, activeShift } = d;
  const ambang = settings.ambangWaspada ?? 90;
  const periodLabel = period === 1 ? 'kemarin' : `${period} hari sebelumnya`;
  const hasData = shifts.length > 0;
  const lastClosed = db.getLastClosed();
  const story = buildStory(activeShift ?? shifts.find(s => !isOpname(s)) ?? null, settings);

  const menunggu = new Map();
  for (const r of db.getLotMenunggu()) menunggu.set(r.material, (menunggu.get(r.material) ?? 0) + r.kg);

  async function segarkan(otomatis = false) {
    if (!otomatis) setSegar(s => ({ ...s, sibuk: true }));
    const gagal = await db.refresh().then(() => false, e => { console.error(e); return true; });
    setSegar(s => ({ n: s.n + 1, sibuk: otomatis && s.sibuk, gagal, jam: gagal ? s.jam : new Date() }));
  }
  // Data live: ambil ulang tiap menit, hanya saat layar terlihat (Neon tidak dibangunkan oleh tab yang ditinggal).
  useEffect(() => {
    const ambil = () => { if (!document.hidden) segarkan(true); };
    const t = setInterval(ambil, 60_000);
    document.addEventListener('visibilitychange', ambil);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', ambil); };
  }, []);

  const stockShown = showAllStock ? d.stock : d.stock.slice(0, 6);
  const unsetCount = d.stock.filter(r => r.status === 'unset').length;
  const lotTotal = kpis.lot.value;

  return (
    <div className="mx-auto max-w-[1480px] p-4 md:p-7">
      <div className="page-head">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <div className="page-sub flex flex-wrap items-center gap-2">
            <span>{new Date().toLocaleDateString('id-ID', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</span>
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-white/[0.14] px-2 py-0.5 text-[11px] font-semibold text-paper">
              <span className={`h-1.5 w-1.5 rounded-full ${activeShift ? 'bg-success' : 'bg-steel-faint'}`} />
              {activeShift ? `Shift ${activeShift.shift} · Open${activeShift.waktu ? ` · ${activeShift.waktu}` : ''}` : 'Semua shift tertutup'}
            </span>
            <span className="text-[11px] tabular-nums">Diperbarui {segar.jam.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}, otomatis tiap menit</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented" role="group" aria-label="Rentang waktu">
            {[1, 7, 30].map(n => (
              <button key={n} type="button" className="seg-btn" data-active={period === n} aria-pressed={period === n} onClick={() => setPeriod(n)}>
                {n} Hari
              </button>
            ))}
          </div>
          <button className="btn btn-outline btn-sm" onClick={() => segarkan()} disabled={segar.sibuk}>
            <RefreshCw size={14} className={segar.sibuk ? 'animate-spin' : ''} />{segar.sibuk ? 'Memuat…' : 'Segarkan'}
          </button>
          {activeShift ? (
            <button className="btn btn-primary btn-sm" onClick={() => { setCurrentBonId(activeShift.id); navigate('tutup-shift'); }}>
              Tutup Shift {activeShift.shift}<ArrowRight size={14} />
            </button>
          ) : (
            <button className="btn btn-primary btn-sm" onClick={() => navigate('planning')}>
              <Plus size={14} />Buat Bon
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {segar.gagal && (
          <div className="alert alert-danger !mb-0" role="alert"><TriangleAlert size={16} className="mt-0.5 shrink-0" /><span>Data terbaru belum bisa diambil. Yang tampil adalah data sebelumnya.</span></div>
        )}
        {menunggu.size > 0 && (
          <div className="alert alert-info !mb-0" role="status">
            <CircleAlert size={16} className="mt-0.5 shrink-0" />
            <span>Pemakaian CASPER menunggu shift: <strong>{[...menunggu].map(([m, kg]) => `${m} ${fmtNum(kg)} kg`).join(', ')}</strong>. Otomatis masuk ke bon berikutnya yang disimpan.</span>
          </div>
        )}
        {hasData && (d.attention.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-[5px] border border-danger/30 bg-danger/[0.07] px-3 py-2.5 text-xs text-paper" role="status">
            <span className="mr-1 font-bold">{d.attention.length} perlu tindakan</span>
            {d.attention.slice(0, 5).map(a => {
              const Icon = a.level === 'crit' ? TriangleAlert : CircleAlert;
              return (
                <span key={a.text} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[3px] border border-white/[0.14] bg-iron-850 px-2 py-1 text-[11px] font-semibold">
                  <Icon size={12} className={a.level === 'crit' ? 'text-danger' : 'text-signal'} />{a.text}
                </span>
              );
            })}
            {d.attention.length > 5 && <span className="text-[11px] text-steel">+{d.attention.length - 5} lainnya</span>}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-[5px] border border-white/[0.08] bg-iron-850/60 px-3 py-2 text-xs text-steel" role="status">
            <CircleCheck size={14} className="shrink-0 text-success" />Semua aman: tidak ada stok di bawah minimum atau gentani di atas {ambang}%.
          </div>
        ))}

        <div className="cast grid grid-cols-2 gap-px overflow-hidden rounded-[5px] border border-white/[0.08] bg-white/[0.08] lg:grid-cols-4">
          <Kpi label="Pemakaian" value={kpis.usage.value} unit="kg" foot={<Delta value={kpis.usage.delta} label={periodLabel} />}>
            {period > 1 ? <Spark values={d.daily.map(x => x.total)} /> : <div className="h-[26px]" />}
          </Kpi>
          <Kpi label="Bon" value={kpis.bon.value} foot={`${kpis.bon.closed} closed · ${kpis.bon.open} open`}>
            <Mix parts={[{ key: 'Closed', value: kpis.bon.closed, color: C.dim }, { key: 'Open', value: kpis.bon.open, color: C.paper }]} />
          </Kpi>
          <Kpi label="Lot besar" value={lotTotal} foot={<Delta value={kpis.lot.delta} label={periodLabel} />}>
            <Mix parts={d.productMix.map(x => ({ key: x.p, value: x.value, color: PRODUCT_TONES[x.p].color }))} />
          </Kpi>
          <Kpi
            label="Gentani dalam batas"
            value={kpis.gentani.active ? kpis.gentani.ok : null}
            unit={kpis.gentani.active ? `/ ${kpis.gentani.active} material` : null}
            foot={kpis.gentani.active ? `${kpis.gentani.warn} waspada · ${kpis.gentani.over} over` : 'belum ada pemakaian tercatat'}
          >
            <Mix parts={[
              { key: 'Aman', value: kpis.gentani.ok, color: C.dim },
              { key: 'Waspada', value: kpis.gentani.warn, color: C.signal },
              { key: 'Over', value: kpis.gentani.over, color: C.danger },
            ]} />
          </Kpi>
        </div>

        <div className="bento">
          {d.plan && <PlanTile plan={d.plan} navigate={navigate} />}

          <section className="tile tone-patina md:col-span-8">
            <TileHead
              label="Stok material"
              meta={activeShift
                ? `Shift ${activeShift.shift} ${formatDate(activeShift.tanggal)} · sisa + bon − pemakaian · urut dari paling kritis`
                : lastClosed ? `${isOpname(lastClosed) ? 'Stok opname' : `Sisa akhir shift ${lastClosed.shift}`} ${formatDate(lastClosed.tanggal)} · urut dari paling kritis` : 'Belum ada data stok'}
            />
            <div className="tile-body">
              {!hasData ? (
                <Empty action={<button className="btn btn-outline btn-sm" onClick={() => navigate('planning')}><Plus size={13} />Buat Bon</button>}>
                  Stok per material muncul setelah Stok Saat Ini diisi atau bon pertama dibuat.
                </Empty>
              ) : (
                <>
                  <div className="hidden grid-cols-[28px_minmax(110px,1.1fr)_minmax(120px,2fr)_76px_92px] gap-x-3 pb-2 font-display text-[9px] font-semibold uppercase tracking-[0.16em] text-steel-faint sm:grid">
                    <span /><span>Material</span><span>Stok vs kapasitas · ┃ minimum</span><span className="text-right">Stok</span><span className="text-right">Cukup untuk</span>
                  </div>
                  {stockShown.map((r, i) => <StockRow key={r.material} r={r} i={i} />)}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    {d.stock.length > 6 ? (
                      <button className="btn btn-ghost btn-xs" onClick={() => setShowAllStock(v => !v)}>
                        {showAllStock ? <>Tampilkan 6 teratas<ChevronUp size={12} /></> : <>Tampilkan {d.stock.length - 6} material lainnya<ChevronDown size={12} /></>}
                      </button>
                    ) : <span />}
                    {unsetCount > 0 && (
                      <button className="btn btn-ghost btn-xs" onClick={() => navigate('settings')}>
                        {unsetCount} material belum punya stok minimum · Atur<ChevronRight size={12} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="tile tone-lichen md:col-span-4">
            <TileHead label="Alur shift" meta="Animasi berulang · data shift ini" />
            <div className="tile-body"><StoryLoop story={story} /></div>
          </section>

          {activeShift && <CatatanLot key={activeShift.id} shiftId={activeShift.id} versi={segar.n} />}

          {hasData && <HarianTile d={d} shifts={shifts} riwayat={period > 1} ambang={ambang} />}

          <section className="tile tone-blue md:col-span-7">
            <TileHead label="Pemakaian vs gentani" meta={`Berjalan sejak tapping pertama · % dari batas · ┃ ${ambang}% waspada · ┃ 100% batas`} />
            <div className="tile-body">
              {d.gentani.length === 0 ? (
                <Empty>Belum ada pemakaian pada rentang ini. Gentani langsung terhitung begitu tapping pertama masuk dari CASPER.</Empty>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {d.gentani.map((r, i) => <GentaniRow key={r.material} r={r} ambang={ambang} i={i} />)}
                  <div className="grid grid-cols-[minmax(84px,120px)_minmax(0,1fr)_48px] gap-2.5 text-[10px] text-steel-faint">
                    <span />
                    <div className="relative h-3">
                      <span className="absolute left-0">0%</span>
                      {[50, ambang].map(v => <span key={v} className="absolute -translate-x-1/2" style={{ left: pctOf(v, 120) }}>{v}%</span>)}
                      <span className="absolute pl-1" style={{ left: pctOf(100, 120) }}>100%</span>
                    </div>
                    <span />
                  </div>
                </div>
              )}
              {d.gentaniOff.length > 0 && (
                <p className="mt-3 border-t border-white/[0.06] pt-3 text-[10px] leading-relaxed text-steel-faint">
                  Belum ada data: {d.gentaniOff.join(', ')}
                </p>
              )}
            </div>
          </section>

          <BonTodayTile
            data={d.bonToday}
            navigate={navigate}
            defaultShift={activeShift?.shift ?? d.bonToday.bons.at(-1)?.shift ?? 'Red'}
          />

          <section className="tile tone-lichen md:col-span-12">
            <TileHead label="Aktivitas shift" meta="5 terakhir">
              <button className="btn btn-ghost btn-xs" onClick={() => navigate('riwayat')}>Semua<ChevronRight size={12} /></button>
            </TileHead>
            <div className="tile-body">
              {d.recent.length === 0 ? (
                <Empty>Belum ada aktivitas. Riwayat shift muncul di sini setelah bon pertama dibuat.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-xs">
                    <thead>
                      <tr className="text-left font-display text-[9px] uppercase tracking-[0.16em] text-steel-faint">
                        <th className="pb-2 pr-3 font-semibold">Tanggal</th>
                        <th className="pb-2 pr-3 font-semibold">Shift</th>
                        <th className="pb-2 pr-3 font-semibold">Lot besar</th>
                        <th className="pb-2 pr-3 text-right font-semibold">Bon (kg)</th>
                        <th className="pb-2 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.recent.map(s => (
                        <tr key={s.id} className="border-t border-white/[0.05]">
                          <td className="py-2.5 pr-3 font-semibold text-paper">{formatDate(s.tanggal)}</td>
                          <td className="py-2.5 pr-3">
                            <span className="rounded-[3px] border border-white/[0.15] px-1.5 py-px text-[10px] font-bold uppercase tracking-[0.08em] text-paper">{s.shift}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-steel">
                            {PRODUCTS.filter(p => (s.lotBesarMap?.[p] ?? 0) > 0).map(p => `${p} ${s.lotBesarMap[p]}`).join(' · ') || '—'}
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums text-paper">{fmtNum(s.bonKg)}</td>
                          <td className="py-2.5">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-paper">
                              <span className={`h-1.5 w-1.5 rounded-full ${s.status === 'Open' ? 'bg-signal' : 'bg-steel-faint'}`} />{s.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
