// Cek kontras palet 60/30/10 (halaman iron, card cast iron, aksen per card): semua tier teks ≥ 4.5:1 di permukaannya. Jalankan: node src/lib/palette.check.mjs
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
const scope = sel => Object.fromEntries([...css.slice(css.indexOf(sel)).split('}')[0].matchAll(/--([\w-]+):\s*(\d+) (\d+) (\d+)/g)].map(m => [m[1], m.slice(2).map(Number)]));
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const iron = scope(':root, .theme-iron'), cast = { ...iron, ...scope('.tile, .card, .cast') };
const bad = [];
for (const [name, p, surfaces] of [['halaman', iron, ['iron-950', 'iron-900', 'iron-800']], ['card', cast, ['iron-850', 'iron-900', 'iron-800']]])
  for (const s of surfaces) for (const t of ['paper', 'steel', 'steel-dim', 'steel-faint', 'signal-ink', 'danger-ink', 'success-ink', 'info-ink']) {
    const r = ratio(p[t], p[s]); if (r < 4.5) bad.push(`${name}: ${t} di ${s} = ${r.toFixed(2)}`);
  }
const r0 = ratio(iron['iron-950'], iron.signal); if (r0 < 4.5) bad.push(`teks di tombol signal = ${r0.toFixed(2)}`);
// label card memakai warna aksen tone-*
for (const m of css.matchAll(/\.tone-(\w+)\s*\{ --accent: (\d+) (\d+) (\d+)/g)) {
  const r = ratio(m.slice(2).map(Number), cast['iron-850']); if (r < 4.5) bad.push(`label tone-${m[1]} di card = ${r.toFixed(2)}`);
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('palette.check: ok');
