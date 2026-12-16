import { DEFAULT_SETTINGS } from '../constants/defaults';
import { genId, todayStr } from '../lib/calc';

// Data disimpan di Neon lewat /api (Netlify Function). Cache memori diisi sekali oleh db.init(),
// sehingga pembacaan tetap sinkron; penulisan memperbarui cache lalu dikirim ke server berurutan.
const OLD_SHIFTS_KEY   = 'matprep_shifts';
const OLD_SETTINGS_KEY = 'matprep_settings';

const deepCopy = o => JSON.parse(JSON.stringify(o));

let queue = Promise.resolve(); // penulisan ke server, berurutan

let settings = null;   // null = belum pernah disimpan, pakai default
let shifts = [];       // terbaru di depan
let lot = [];          // ringkasan catatan pemakaian CASPER: { shiftId (null = menunggu), produk, material, kg, lot }

async function call(method, path, body) {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw Object.assign(new Error(`API ${method} /${path} gagal (${res.status})`), { status: res.status });
  return res.json();
}

let warned = false;
function persist(method, path, body) {
  queue = queue.then(() => call(method, path, body)).catch(e => {
    console.error(e);
    if (!warned) {
      warned = true;
      alert(e.status === 401
        ? 'Sesi MatPrep berakhir, perubahan terakhir belum tersimpan. Muat ulang halaman lalu masuk lagi.'
        : 'Gagal menyimpan ke database. Periksa koneksi lalu muat ulang halaman.');
    }
  });
}

function readOld(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

// Salinan shift; catatan CASPER menempel di .lot (hanya untuk dibaca, tidak pernah disimpan ke shift).
function baca(s) {
  const l = lot.filter(r => r.shiftId === s.id);
  return l.length ? { ...deepCopy(s), lot: deepCopy(l) } : deepCopy(s);
}

// Jawaban yang sudah usang dibuang: ada pemuatan yang lebih baru, atau ada penulisan selama menunggu (dimuat ulang).
let pemuatan = 0;
async function muat() {
  const nomor = ++pemuatan;
  await queue;
  const antrean = queue;
  const remote = await call('GET', 'data');
  if (nomor !== pemuatan) return;
  if (antrean !== queue) return muat();
  settings = remote.settings;
  shifts = remote.shifts;
  lot = remote.lot ?? [];
}

export const db = {
  // cara: 'casper' { token } | 'pin' { pin }
  masuk: (cara, body) => call('POST', `sesi/${cara}`, body),

  async init() {
    await muat();
    // Impor sekali: database kosong tapi localStorage lama berisi data.
    if (settings === null && shifts.length === 0) {
      const oldSettings = readOld(OLD_SETTINGS_KEY, null);
      const oldShifts = readOld(OLD_SHIFTS_KEY, []);
      if (oldSettings || oldShifts.length) {
        const r = await call('POST', 'import', { settings: oldSettings, shifts: oldShifts });
        if (r.imported) { settings = oldSettings; shifts = oldShifts; }
      }
    }
  },

  getSettings() { return deepCopy(settings ?? DEFAULT_SETTINGS); },
  // Selesai setelah server menjawab; gagal = melempar, supaya layar tidak mengaku tersimpan (alert() tidak tampil di iframe CASPER).
  saveSettings(s) {
    const baru = deepCopy(s);
    const kirim = queue.then(() => call('PUT', 'settings', baru)).then(() => { settings = baru; });
    queue = kirim.catch(() => {});
    return kirim;
  },

  // Ambil ulang dari server (catatan CASPER baru); penulisan yang masih antre diselesaikan dulu.
  refresh: () => muat(),
  getLotMenunggu() { return deepCopy(lot.filter(r => r.shiftId === null)); },
  getCatatanLot: id => call('GET', `catatan-lot/${encodeURIComponent(id)}`),

  getShifts() { return shifts.map(baca); },
  addShift(shift) {
    shifts.unshift(deepCopy(shift));
    if (shift.status === 'Open') for (const r of lot) r.shiftId ??= shift.id; // sama dengan server: catatan menunggu ikut shift baru
    persist('POST', 'shifts', shift);
  },
  // Stok hasil hitung fisik ({ material: kg }): catatan Closed tanpa bon, jadi sisa untuk bon berikutnya dan stok Dashboard.
  async simpanOpname(kg) {
    const now = new Date().toISOString();
    await queue;
    await call('POST', 'shifts', {
      id: genId(), jenis: 'opname', tanggal: todayStr(), shift: '', status: 'Closed', lotKecilMap: {}, lotBesarMap: {},
      bonLines: Object.entries(kg).map(([material, sisaAkhir]) => ({
        material, totalTepat: 0, sisaStok: 0, bonFinal: 0, bonFinalOverride: null, pemakaianAktual: null, sisaAkhir,
      })),
      createdAt: now, closedAt: now,
    });
    await muat();
  },
  // Hapus semua bon dan catatan CASPER (server menyimpan cadangan); pengaturan tetap.
  async resetData(pin) {
    await queue;
    await call('POST', 'reset', { pin });
    localStorage.removeItem(OLD_SHIFTS_KEY); // jangan sampai data lama diimpor lagi oleh init()
    await muat();
  },
  updateShift(id, updates) {
    const i = shifts.findIndex(s => s.id === id);
    if (i < 0) return;
    Object.assign(shifts[i], deepCopy(updates));
    persist('PATCH', `shifts/${encodeURIComponent(id)}`, updates);
  },
  getShiftById(id) { const s = shifts.find(x => x.id === id); return s ? baca(s) : null; },
  deleteShift(id) {
    shifts = shifts.filter(s => s.id !== id);
    for (const r of lot) if (r.shiftId === id) r.shiftId = null;
    persist('DELETE', `shifts/${encodeURIComponent(id)}`);
  },
  getLastClosed() { const s = shifts.find(x => x.status === 'Closed'); return s ? baca(s) : null; },
  hasOpenShift() { return shifts.some(s => s.status === 'Open'); },
};
