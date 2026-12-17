// Gerbang akses: token singkat CASPER atau PIN -> cookie sesi MatPrep. Kunci mesin (ingest) terpisah dari sesi.
// Env yang belum diisi berarti ditolak, bukan dibuka.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'matprep_sesi';
const UMUR = 12 * 3600; // detik, kira-kira satu shift panjang

const now = () => Math.floor(Date.now() / 1000);
const b64u = s => Buffer.from(s).toString('base64url');
const hash = s => createHash('sha256').update(String(s)).digest();
const sama = (a, b) => timingSafeEqual(hash(a), hash(b)); // di-hash dulu supaya panjangnya selalu sama
const mac = (body, secret) => createHmac('sha256', secret).update(body).digest('base64url');

// JWT HS256
export function tandaTangan(klaim, secret) {
  const body = `${b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64u(JSON.stringify(klaim))}`;
  return `${body}.${mac(body, secret)}`;
}

export function verifikasi(token, secret, iss) {
  if (!secret || typeof token !== 'string') return null;
  const [h, p, s, lebih] = token.split('.');
  if (!h || !p || !s || lebih !== undefined || !sama(s, mac(`${h}.${p}`, secret))) return null;
  try {
    if (JSON.parse(Buffer.from(h, 'base64url')).alg !== 'HS256') return null;
    const k = JSON.parse(Buffer.from(p, 'base64url'));
    return k.iss === iss && typeof k.exp === 'number' && k.exp > now() ? k : null;
  } catch { return null; }
}

export function bacaSesi(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.get('cookie') ?? '');
  return m ? verifikasi(m[1], process.env.SESSION_SECRET, 'matprep') : null;
}

export function kunciIngestSah(req) {
  const key = process.env.INGEST_API_KEY;
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '');
  return Boolean(key && m && sama(m[1].trim(), key));
}

// cara: 'casper' { token } | 'pin' { pin }. Mengembalikan header Set-Cookie, atau null bila ditolak.
export async function masuk(cara, body) {
  if (!process.env.SESSION_SECRET) { console.error('SESSION_SECRET belum diisi'); return null; }
  let orang = null;
  if (cara === 'casper') {
    const k = verifikasi(body?.token, process.env.CASPER_SSO_SECRET, 'casper');
    if (k) orang = { sub: String(k.sub ?? ''), name: String(k.name ?? ''), via: 'casper' };
  } else if (cara === 'pin' && process.env.MATPREP_PIN && sama(body?.pin ?? '', process.env.MATPREP_PIN)) {
    orang = { sub: 'pin', name: 'PIN', via: 'pin' };
  }
  if (!orang) {
    // ponytail: jeda saja, tanpa pembatas percobaan (function tidak menyimpan state); pakai PIN panjang
    await new Promise(r => setTimeout(r, 700));
    return null;
  }
  const iat = now();
  const token = tandaTangan({ iss: 'matprep', ...orang, iat, exp: iat + UMUR }, process.env.SESSION_SECRET);
  // CASPER membuka MatPrep di iframe dari alamat lain: perlu SameSite=None. Partitioned mengikat cookie ke situs CASPER itu saja.
  const lintas = cara === 'casper' ? 'None; Partitioned' : 'Lax';
  return `${COOKIE}=${token}; Path=/; Max-Age=${UMUR}; HttpOnly; Secure; SameSite=${lintas}`;
}
