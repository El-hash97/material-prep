import { lazy, Suspense } from 'react';
import { db } from '../store/db';
import { todayStr } from '../lib/calc';
import { buildDashboard } from '../lib/dashboard';
import { Skel } from '../components/LoadState';

const MejaInokulasi3D = lazy(() => import('../components/MejaInokulasi3D'));

// Dashboard 3D area inokulasi: meja inokulasi + hopper Silicon FC / Mangan / Silicon FCD, timbangan beroda.
export default function Area3D() {
  const settings = db.getSettings();
  const { activeShift, stock } = buildDashboard(db.getShifts(), settings, 7, todayStr());
  // sama dengan Dashboard: shift Open = sisa + bon; tanpa shift Open = sisa akhir shift terakhir
  const lines = activeShift
    ? activeShift.bonLines
    : stock.map(r => ({ material: r.material, totalTepat: 0, bonFinal: 0, bonFinalOverride: null, sisaStok: r.stok }));

  return (
    <div className="mx-auto max-w-[1480px] p-4 md:p-7">
      <div className="page-head">
        <div>
          <h1 className="page-title">Area 3D</h1>
          <div className="page-sub">Meja inokulasi, hopper Silicon FC · Mangan · Silicon FCD, timbangan beroda, dolly material dan tumpukan carbon</div>
        </div>
      </div>
      <section className="tile">
        <div className="tile-body">
          <Suspense fallback={<div role="status" aria-busy="true"><span className="sr-only">Memuat area 3D…</span><Skel className="h-[480px] w-full md:h-[640px]" /></div>}>
            <MejaInokulasi3D area lines={lines} stokMinimum={settings.stokMinimum} kapasitas={settings.kapasitasTabung} mode={activeShift ? 'saved' : 'pre'} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}
