import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { db } from '../store/db';
import logo from '../assets/brand/matprep-symbol.svg';

// Tampil bila belum ada sesi: pengguna CASPER membuka dari menu CASPER, lainnya memakai PIN.
export default function Masuk({ onMasuk }) {
  const [pin, setPin] = useState('');
  const [galat, setGalat] = useState('');
  const [sibuk, setSibuk] = useState(false);

  async function kirim(e) {
    e.preventDefault();
    setSibuk(true);
    setGalat('');
    try {
      await db.masuk('pin', { pin });
      onMasuk();
    } catch (err) {
      setGalat(err.status === 401 ? 'PIN salah.' : 'MatPrep belum bisa dihubungi. Coba lagi.');
      setSibuk(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center p-4 text-paper">
      <form className="tile w-full max-w-sm" onSubmit={kirim}>
        <div className="tile-body flex flex-col gap-4 py-7">
          <div className="flex items-center gap-3">
            <img src={logo} alt="" width="40" height="40" className="h-10 w-10" />
            <h1 className="font-display text-2xl font-semibold">Masuk ke MatPrep</h1>
          </div>
          <p className="text-sm leading-relaxed text-steel">
            Pengguna CASPER: buka lewat menu Other, Material Usage Melting. Selain itu, masukkan PIN.
          </p>
          <div>
            <label className="form-label" htmlFor="pin">PIN</label>
            <input
              id="pin" type="password" autoComplete="current-password" required autoFocus className="form-control"
              value={pin} onChange={e => setPin(e.target.value)}
              aria-invalid={Boolean(galat)} aria-describedby={galat ? 'pin-galat' : undefined}
            />
            {galat && <p id="pin-galat" role="alert" className="mt-1.5 text-xs font-semibold text-danger">{galat}</p>}
          </div>
          <button type="submit" className="btn btn-primary" disabled={sibuk}>
            <LogIn size={15} />{sibuk ? 'Memeriksa…' : 'Masuk'}
          </button>
        </div>
      </form>
    </main>
  );
}
