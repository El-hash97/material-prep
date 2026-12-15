import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { db } from './store/db'

const root = createRoot(document.getElementById('root'))
const render = (boot) => root.render(<StrictMode><App boot={boot} onRetry={start} /></StrictMode>)

// Dibuka dari CASPER: #casper_token=<JWT> ditukar jadi sesi MatPrep, lalu langsung dihapus dari URL.
async function tukarToken() {
  const token = /[#&]casper_token=([^&]+)/.exec(location.hash)?.[1]
  if (!token) return
  history.replaceState(null, '', location.pathname + location.search)
  await db.masuk('casper', { token }).catch(e => console.error(e)) // ditolak: sesi lama bila ada, selain itu layar PIN
}

// Shell + skeleton dashboard langsung tampil; data dari API mengisi setelahnya. Gagal → kartu error + Coba lagi.
function start() {
  render('loading')
  tukarToken()
    .then(() => db.init())
    .then(() => render('ready'))
    .catch(e => { if (e.status === 401) render('masuk'); else { console.error(e); render('error') } })
}
start()
