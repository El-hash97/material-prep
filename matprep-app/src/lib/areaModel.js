import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Area di kiri meja inokulasi (dari foto lantai produksi, folder asset/):
// 3 hopper biru Silicon FC · Mangan · Silicon FCD, timbangan beroda + pallet biru di depan hopper FC,
// Satuan meter, sisi operator ke +z (sama dengan meja).

export const HOPPERS = [
  { id: 'fc', label: ['SILICON', 'FC'], x: -8.0, tall: false, mesh: 'small', labelX: -.42 },
  { id: 'mangan', label: ['MANGAN'], x: -6.65, tall: true, mesh: 'door', labelX: -.42 },
  { id: 'fcd', label: ['SILICON', 'FCD'], x: -5.3, tall: true, mesh: 'narrow', labelX: .42 },
];
export const SCALE_POS = [-8.25, 1.55];
export const FESI_X = -9.55; // jumbo bag Ferro Silicon pertama, di kiri hopper Silicon FC; bag kedua 1,2 m di kirinya
export const CARBON_Z = 4.8; // bak tumpukan carbon, di seberang hopper (saling berhadapan)
export const CARBON_AT = [-6.65, 4.8, 4.2]; // [x, z, lebar] volume klik & label stok Carbon (= tumpukan carbon)
export const DOLLY_POS = [-6.65, 3.0]; // di lorong antara hopper dan tumpukan carbon
export const DOLLY_DST = [-3.1, 1.0]; // simulasi: dolly didorong ke kiri meja inokulasi
export const AISLE = [2.25, 3.95]; // z garis marka kuning lorong
export const AREA_CENTER_X = -4.6; // tengah area + meja

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// Lantai deck produksi: pelat baja bordes (checker plate) per panel 1,2 m + marka kuning zona meja.
// Dipakai meja inokulasi (Dashboard, Buat Bon) dan Area 3D.
export function buildDeckFloor(root) {
  const deckTex = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#4c5357'; g.fillRect(0, 0, w, w);
    const r = mulberry32(9);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * .05})`; g.fillRect(r() * w, r() * w, 6 + r() * 30, 2 + r() * 8); } // aus & noda
    const S = 32; // pola bordes: lonjong miring bergantian
    for (let y = 0; y < w; y += S) for (let x = 0; x < w; x += S) {
      g.save(); g.translate(x + S / 2, y + S / 2); g.rotate(((x + y) / S) % 2 ? Math.PI / 4 : -Math.PI / 4);
      g.fillStyle = '#2f3437'; g.beginPath(); g.ellipse(1.5, 1.5, 11, 3, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#8a9296'; g.beginPath(); g.ellipse(0, 0, 11, 3, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.strokeStyle = '#1c1f21'; g.lineWidth = 6; g.strokeRect(0, 0, w, w); // sambungan panel
    g.fillStyle = '#9aa2a6'; for (const [x, y] of [[14, 14], [w - 14, 14], [14, w - 14], [w - 14, w - 14]]) { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
  });
  deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping; deckTex.repeat.set(40 / 1.2, 40 / 1.2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: deckTex, bumpMap: deckTex, bumpScale: 2, metalness: .35, roughness: .55 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; root.add(floor);
  const paint = new THREE.MeshStandardMaterial({ color: 0xe0b321, roughness: .7 });
  const line = (x0, z0, x1, z1) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0) || .07, .004, Math.abs(z1 - z0) || .07), paint);
    m.position.set((x0 + x1) / 2, .002, (z0 + z1) / 2); m.receiveShadow = true; root.add(m); return m;
  };
  line(-2.4, -1.0, 2.4, -1.0); line(-2.4, 1.4, 2.4, 1.4); line(-2.4, -1.0, -2.4, 1.4); line(2.4, -1.0, 2.4, 1.4); // zona meja
  return line; // untuk marka tambahan (lorong Area 3D)
}

export function buildAreaModel(root) {
  const blue = new THREE.MeshStandardMaterial({ color: 0x2f5f95, metalness: .35, roughness: .6, side: THREE.DoubleSide });
  const blueDark = new THREE.MeshStandardMaterial({ color: 0x24496f, metalness: .35, roughness: .65 });
  const plate = new THREE.MeshStandardMaterial({ color: 0x5b6670, metalness: .6, roughness: .5, side: THREE.DoubleSide });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9b23a, metalness: .3, roughness: .55 });
  const inox = new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: .85, roughness: .3 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: .9 });

  function box(w, h, d, mat, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }
  // corong persegi terbuka: setengah lebar atas/bawah (sumbu x), kedalaman z = lebar × kz
  function frustum(aTop, aBot, h, kz, mat, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(aTop * Math.SQRT2, aBot * Math.SQRT2, h, 4, 1, true), mat);
    m.rotation.y = Math.PI / 4; m.castShadow = true;
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.z = kz; g.add(m); parent.add(g); return g;
  }
  // tumpukan bongkahan silikon/mangan
  function lumps(n, size, color, place, parent, seed) {
    const r = mulberry32(seed);
    const inst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(size, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .55, roughness: .45 }), n);
    const d = new THREE.Object3D(), base = new THREE.Color(color), col = new THREE.Color();
    for (let k = 0; k < n; k++) {
      d.position.set(...place(r)); d.rotation.set(r() * 6.3, r() * 6.3, r() * 6.3);
      d.scale.set(.7 + r() * .6, .6 + r() * .5, .7 + r() * .6); d.updateMatrix(); inst.setMatrixAt(k, d.matrix);
      inst.setColorAt(k, col.copy(base).multiplyScalar(.7 + r() * .55));
    }
    inst.castShadow = true; parent.add(inst); return inst;
  }

  const meshMat = (w, h) => new THREE.MeshStandardMaterial({ metalness: .5, roughness: .6, map: canvasTex(Math.round(w * 400), Math.round(h * 400), (g, cw, ch) => {
    g.fillStyle = '#20262b'; g.fillRect(0, 0, cw, ch); g.strokeStyle = '#7a858d'; g.lineWidth = 3;
    for (let i = -ch; i < cw; i += 18) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + ch, ch); g.stroke(); g.beginPath(); g.moveTo(i + ch, 0); g.lineTo(i, ch); g.stroke(); }
  }) });

  const line = buildDeckFloor(root);
  line(-11.6, AISLE[0], -2.4, AISLE[0]); line(-11.6, AISLE[1], -2.4, AISLE[1]); // lorong hopper ↔ carbon
  const hazard = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#e0b321'; g.fillRect(0, 0, w, h); g.fillStyle = '#16181a'; for (let x = -h; x < w; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 16 + h, 0); g.lineTo(x + h, 0); g.fill(); } });
  hazard.wrapS = THREE.RepeatWrapping; hazard.repeat.x = 8;
  const hz = new THREE.Mesh(new THREE.PlaneGeometry(8.2, .18), new THREE.MeshStandardMaterial({ map: hazard, roughness: .7 }));
  hz.rotation.x = -Math.PI / 2; hz.position.set(-6.65, .003, -1.0); root.add(hz); // batas belakang hopper

  // ---------- hopper ----------
  const trays = {}; // id hopper -> InstancedMesh bongkahan di baki keluaran (simulasi: count turun)
  const W = 1.3, D = 1.2, HX = W / 2, HZ = D / 2, BOX0 = 1.3, BOX1 = 1.95;
  function hopper(h, seed) {
    const g = new THREE.Group(); g.position.x = h.x; root.add(g);
    // kaki & rangka
    for (const x of [-HX + .03, HX - .03]) for (const z of [-HZ + .03, HZ - .03]) box(.06, BOX1, .06, blue, x, BOX1 / 2, z, g);
    for (const y of [.35, BOX0, BOX1]) {
      box(W, .05, .05, blueDark, 0, y, -HZ + .03, g);
      for (const x of [-HX + .03, HX - .03]) box(.05, .05, D, blueDark, x, y, 0, g);
    }
    box(W, .05, .05, blueDark, 0, BOX0, HZ - .03, g);
    // kotak atas: panel belakang, samping, depan + rangka pembagi
    const bh = BOX1 - BOX0, by = (BOX0 + BOX1) / 2;
    box(W - .02, bh, .02, blue, 0, by, -HZ + .01, g);
    for (const x of [-HX + .01, HX - .01]) box(.02, bh, D - .02, blue, x, by, 0, g);
    box(W - .02, bh, .02, blue, 0, by, HZ - .01, g);
    for (const x of [-.24, .24]) box(.04, bh, .03, blueDark, x, by, HZ + .005, g);
    box(W - .04, .04, .03, blueDark, 0, 1.62, HZ + .005, g);
    box(W, .05, .06, blueDark, 0, BOX1, HZ - .01, g);
    // jendela kawat
    const [mw, mh, my] = h.mesh === 'door' ? [.42, .56, 1.6] : h.mesh === 'narrow' ? [.34, .5, 1.58] : [.36, .2, 1.83];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), meshMat(mw, mh));
    mesh.position.set(0, my, HZ + .022); g.add(mesh);
    if (h.mesh === 'small') { // FC: jendela kecil + kaca intip bulat
      const glass = new THREE.Mesh(new THREE.CircleGeometry(.06, 24), new THREE.MeshStandardMaterial({ color: 0x0b1520, metalness: .9, roughness: .15 }));
      glass.position.set(0, 1.42, HZ + .022); g.add(glass);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.065, .012, 8, 24), inox); ring.position.copy(glass.position); g.add(ring);
    }
    if (h.mesh === 'door') { // Mangan: pita hijau-merah di atas pintu
      const tag = canvasTex(64, 16, gg => { gg.fillStyle = '#2e8b4a'; gg.fillRect(0, 0, 32, 16); gg.fillStyle = '#c8352c'; gg.fillRect(32, 0, 32, 16); });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(.2, .04), new THREE.MeshBasicMaterial({ map: tag })); p.position.set(0, 1.91, HZ + .03); g.add(p);
    }
    // corong kecil miring kiri-kanan
    for (const x of [-.44, .44]) {
      box(.2, .16, .14, blueDark, x, 1.78, HZ + .06, g).rotation.x = -.35;
      box(.17, .01, .12, plate, x, 1.72, HZ + .08, g).rotation.x = -.35;
    }
    // tulisan stensil
    const lab = canvasTex(256, 160, (gg, w) => {
      gg.fillStyle = '#e9edf0'; gg.font = 'bold 54px Arial, sans-serif'; gg.textAlign = 'center';
      h.label.forEach((t, k) => gg.fillText(t, w / 2, 62 + k * 62 + (h.label.length === 1 ? 30 : 0)));
    });
    const lp = new THREE.Mesh(new THREE.PlaneGeometry(.38, .24), new THREE.MeshBasicMaterial({ map: lab, transparent: true, depthWrite: false, color: 0xbfc6cc }));
    lp.position.set(h.labelX, 1.46, HZ + .021); g.add(lp);
    // limas bawah (ke mulut keluaran) + corong atas
    frustum(HX, .17, BOX0 - .98, D / W, blue, 0, (BOX0 + .98) / 2, 0, g);
    if (h.tall) {
      frustum(.7, .5, .55, D / W, blue, 0, BOX1 + .275, 0, g);
      // atas terbuka: tanpa plang/atap supaya tidak menghalangi pengisian
    } else {
      frustum(.72, .62, .3, D / W, blue, 0, BOX1 + .15, 0, g);
      lumps(60, .04, 0x8a949c, r => [(r() - .5) * 1.2, BOX1 + .2 + r() * .05, (r() - .5) * 1.05], g, seed + 1);
    }
    // baki keluaran miring berisi bongkahan
    const TZ0 = .3, TZ1 = .95, TY0 = .97, TY1 = .77, TW = .62;
    const side = new THREE.Shape([[TZ0, TY0], [TZ1, TY1], [1.07, .9], [1.0, .97], [TZ0, 1.2]].map(([a, b]) => new THREE.Vector2(a, b)));
    const sideGeo = new THREE.ExtrudeGeometry(side, { depth: .015, bevelEnabled: false });
    for (const x of [-TW, TW + .015]) { const s = new THREE.Mesh(sideGeo, plate); s.rotation.y = -Math.PI / 2; s.position.x = x; s.castShadow = true; g.add(s); }
    const slope = Math.atan2(TY0 - TY1, TZ1 - TZ0), len = Math.hypot(TZ1 - TZ0, TY0 - TY1);
    box(TW * 2, .015, len, plate, 0, (TY0 + TY1) / 2, (TZ0 + TZ1) / 2, g).rotation.x = slope;
    box(TW * 2, .16, .015, plate, 0, .83, 1.01, g).rotation.x = -.55;
    box(TW * 2, .25, .015, plate, 0, 1.08, TZ0, g);
    trays[h.id] = lumps(300, .036, h.id === 'mangan' ? 0x7d7a76 : 0xa3acb4, r => {
      const u = Math.pow(r(), 1.4); // lebih menumpuk di belakang (dekat mulut hopper)
      return [(r() - .5) * (TW * 2 - .08), TY0 - (TY0 - TY1) * u + .03 + (1 - u) * .1 * r(), TZ0 + .04 + (TZ1 - TZ0 - .02) * u];
    }, g, seed);
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .75, 6), inox);
    hook.rotation.set(Math.PI / 2 - .25, 0, .6); hook.position.set(.05, .98, .6); g.add(hook);
    // limas kecil di bawah baki + laci pembuangan beroda
    frustum(.42, .1, .3, .7, blue, 0, .62, .55, g);
    box(.9, .2, .62, plate, 0, .2, .52, g);
    box(.84, .01, .56, rubber, 0, .305, .52, g);
    box(.25, .02, .03, inox, 0, .22, .84, g);
    for (const x of [-.38, .38]) for (const z of [.27, .78]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .03, 14), rubber); w.rotation.z = Math.PI / 2; w.position.set(x, .045, z); g.add(w);
    }
  }
  HOPPERS.forEach((h, i) => hopper(h, 31 + i * 7));

  // ---------- timbangan beroda + pallet biru ----------
  const cart = new THREE.Group(); cart.position.set(SCALE_POS[0], 0, SCALE_POS[1]); root.add(cart);
  const CW = .38, CD = .3, CT = .62;
  for (const x of [-CW, CW]) for (const z of [-CD, CD]) {
    box(.035, CT - .08, .035, yellow, x, .08 + (CT - .08) / 2, z, cart);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .025, 14), rubber); w.rotation.z = Math.PI / 2; w.position.set(x, .04, z); cart.add(w);
    box(.03, .03, .03, inox, x, .085, z, cart);
  }
  for (const y of [.2, CT]) {
    for (const z of [-CD, CD]) box(CW * 2, .035, .035, yellow, 0, y, z, cart);
    for (const x of [-CW, CW]) box(.035, .035, CD * 2, yellow, x, y, 0, cart);
  }
  box(CW * 2 - .04, .01, CD * 2 - .04, plate, 0, .21, 0, cart);
  lumps(25, .03, 0x8a949c, r => [(r() - .5) * .6, .24, (r() - .5) * .45], cart, 5);
  // timbangan platform
  box(.5, .08, .46, plate, 0, CT + .06, 0, cart);
  box(.48, .015, .44, inox, 0, CT + .108, 0, cart);
  // keranjang hijau di atas timbangan
  const green = new THREE.MeshStandardMaterial({ color: 0x2f9a4e, roughness: .6 });
  const CB = CT + .116, KW = .23, KD = .17, KH = .17;
  box(KW * 2, .012, KD * 2, new THREE.MeshStandardMaterial({ color: 0x9fb3a5, roughness: .8 }), 0, CB + .006, 0, cart);
  for (const z of [-KD, KD]) box(KW * 2 + .02, KH, .015, green, 0, CB + KH / 2, z, cart);
  for (const x of [-KW, KW]) box(.015, KH, KD * 2, green, x, CB + KH / 2, 0, cart);
  // tiang indikator + kepala display
  const col = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .85, 12), inox); col.position.set(.2, CT + .5, -.25); col.castShadow = true; cart.add(col);
  const head = new THREE.Group(); head.position.set(.2, CT + .98, -.2); head.rotation.x = -.35; cart.add(head);
  box(.34, .14, .2, new THREE.MeshStandardMaterial({ color: 0xd8dcdf, roughness: .45 }), 0, 0, 0, head);
  const drawDisp = (gg, text) => {
    gg.fillStyle = '#0a0f0c'; gg.fillRect(0, 0, 256, 96); gg.fillStyle = '#39ff6a'; gg.font = 'bold 60px monospace'; gg.textAlign = 'center'; gg.fillText(text, 128, 70);
  };
  const disp = canvasTex(256, 96, gg => drawDisp(gg, '0.00'));
  const setScale = text => { drawDisp(disp.image.getContext('2d'), text); disp.needsUpdate = true; };
  const dp = new THREE.Mesh(new THREE.PlaneGeometry(.2, .075), new THREE.MeshBasicMaterial({ map: disp })); dp.position.set(-.03, .01, .101); head.add(dp);
  // tiang dorong kuning dengan gagang T hijau
  box(.035, .55, .035, yellow, CW, CT + .27, .05, cart);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .32, 10), new THREE.MeshStandardMaterial({ color: 0x1f9a62, roughness: .5 }));
  handle.rotation.x = Math.PI / 2; handle.position.set(CW, CT + .55, .05); cart.add(handle);
  // rak kawat samping kiri + pallet biru berdiri
  const wire = new THREE.MeshStandardMaterial({ color: 0xa8aeb2, metalness: .7, roughness: .4 });
  for (const z of [-.26, .26]) for (const y of [.1, .55]) box(.16, .012, .012, wire, -CW - .08, y, z, cart);
  for (const z of [-.26, .26]) box(.012, .45, .012, wire, -CW - .16, .325, z, cart);
  for (const y of [.1, .55]) box(.012, .012, .52, wire, -CW - .16, y, 0, cart);
  const palTex = canvasTex(256, 256, (gg, w, h) => {
    gg.fillStyle = '#2e6fd0'; gg.fillRect(0, 0, w, h); gg.fillStyle = '#163a73';
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) gg.fillRect(24 + i * 76, 20 + j * 60, 56, 40);
    gg.fillStyle = 'rgba(255,255,255,.25)'; gg.fillRect(0, 0, 10, h);
  });
  box(.1, .55, .5, new THREE.MeshStandardMaterial({ map: palTex, roughness: .35, metalness: .1 }), -CW - .09, .4, 0, cart).rotation.z = .08;

  // ---------- tumpukan carbon: bak baja rendah + 3 pallet berbungkus stretch film, menghadap hopper ----------
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: .9 });
  const cardboard = new THREE.MeshStandardMaterial({ color: 0x9c7a52, roughness: .95 });
  const film = new THREE.MeshStandardMaterial({ color: 0xeef6ff, transparent: true, opacity: .2, roughness: .1, metalness: .2, depthWrite: false });
  const sackGeo = new RoundedBoxGeometry(.54, .12, .35, 3, .055);
  const sackMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 });
  const BX0 = HOPPERS[0].x - .75, BX1 = HOPPERS[2].x + .75, BD = 1.4, BH = .45, CZ = CARBON_Z;
  const bin = new THREE.MeshStandardMaterial({ color: 0x8c8a7e, metalness: .45, roughness: .6 });
  box(BX1 - BX0, .03, BD, bin, (BX0 + BX1) / 2, .015, CZ, root);
  for (const z of [CZ - BD / 2, CZ + BD / 2]) box(BX1 - BX0, BH, .025, bin, (BX0 + BX1) / 2, BH / 2, z, root);
  for (const x of [BX0, BX1]) box(.025, BH, BD, bin, x, BH / 2, CZ, root);
  for (let x = BX0 + .8; x < BX1; x += 1.4) { // laci + gagang di sisi yang menghadap hopper
    box(.42, .14, .01, bin, x, .14, CZ - BD / 2 - .015, root);
    box(.16, .02, .03, inox, x, .14, CZ - BD / 2 - .03, root);
  }
  const PAL = .25; // rel + pallet di dalam bak
  const stacks = [];
  function stack(x, n, color, corners, seed) { // n karung, 6 per lapis, lapis teratas boleh tidak penuh
    const layers = Math.ceil(n / 6);
    const r = mulberry32(seed);
    for (const sx of [-.45, 0, .45]) box(.08, .1, 1.1, wood, x + sx, .15, CZ, root);
    box(1.1, .025, 1.1, wood, x, PAL - .0125, CZ, root);
    const inst = new THREE.InstancedMesh(sackGeo, sackMat, n);
    const d = new THREE.Object3D(), base = new THREE.Color(color), col = new THREE.Color();
    let k = 0;
    for (let ly = 0; ly < layers; ly++) {
      const rot = ly % 2 === 1;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) {
        if (k >= n) break;
        const u = (a - .5) * .55, v = (b - 1) * .36;
        d.position.set(x + (rot ? v : u) + (r() - .5) * .02, PAL + .12 * (ly + .5), CZ + (rot ? u : v) + (r() - .5) * .02);
        d.rotation.set((r() - .5) * .05, (rot ? Math.PI / 2 : 0) + (r() - .5) * .06, (r() - .5) * .05);
        d.scale.set(1, .9 + r() * .2, 1); d.updateMatrix(); inst.setMatrixAt(k, d.matrix);
        inst.setColorAt(k++, col.copy(base).multiplyScalar(.85 + r() * .2));
      }
    }
    inst.castShadow = inst.receiveShadow = true; root.add(inst); stacks.push({ inst, n, x, layers });
    const h = layers * .12 + .03;
    box(1.14, h, 1.14, film, x, PAL + h / 2, CZ, root).castShadow = false;
    if (corners) for (const sx of [-1, 1]) box(.26, h * .9, .012, cardboard, x + sx * .45, PAL + h * .46, CZ - .575, root); // pelindung sudut karton
  }
  // total 100 karung: 48 + 34 + 18
  stack(HOPPERS[0].x, 48, 0xe9ecec, true, 61);
  stack(HOPPERS[1].x, 34, 0xe9ecec, true, 62);
  stack(HOPPERS[2].x, 18, 0x3f9f86, false, 63);
  box(.5, .006, .4, cardboard, HOPPERS[1].x + .7, .004, CZ - BD / 2 - .45, root).rotation.y = .4; // karton bekas di lantai

  // ---------- dolly material: troli 2 tingkat, gagang lengkung belang hijau-putih, keranjang kuning + karung carbon ----------
  const dolly = new THREE.Group(); dolly.position.set(DOLLY_POS[0], 0, DOLLY_POS[1]); root.add(dolly);
  const grey = new THREE.MeshStandardMaterial({ color: 0x8d8f86, metalness: .5, roughness: .55 });
  const DL = .55, DW = .32, DT = .62;
  for (const x of [-DL, DL]) for (const z of [-DW, DW]) {
    box(.035, DT - .1, .035, grey, x, .1 + (DT - .1) / 2, z, dolly);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .035, 16), rubber); w.rotation.x = Math.PI / 2; w.position.set(x, .06, z); dolly.add(w);
  }
  for (const y of [.25, DT]) {
    for (const z of [-DW, DW]) box(DL * 2, .035, .035, grey, 0, y, z, dolly);
    for (const x of [-DL, DL]) box(.035, .035, DW * 2, grey, x, y, 0, dolly);
    box(DL * 2 - .03, .008, DW * 2 - .03, plate, 0, y + .02, 0, dolly);
  }
  const stripe = canvasTex(256, 8, gg => { for (let i = 0; i < 16; i++) { gg.fillStyle = i % 2 ? '#e8ebe6' : '#2f8a52'; gg.fillRect(i * 16, 0, 16, 8); } });
  for (const z of [-DW, DW]) { // tiang gagang naik melengkung ke belakang
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-DL, DT, z), new THREE.Vector3(-DL - .02, 1.0, z), new THREE.Vector3(-DL - .22, 1.12, z));
    const t = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, .016, 8), grey); t.castShadow = true; dolly.add(t);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, DW * 2 + .14, 10), new THREE.MeshStandardMaterial({ map: stripe, roughness: .5 }));
  bar.rotation.x = Math.PI / 2; bar.position.set(-DL - .22, 1.12, 0); dolly.add(bar);
  for (const z of [-DW - .085, DW + .085]) { // reflektor merah di ujung gagang
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .012, 18), new THREE.MeshStandardMaterial({ color: 0xc8302a, roughness: .4 }));
    disc.rotation.x = Math.PI / 2; disc.position.set(-DL - .22, 1.12, z); dolly.add(disc);
  }
  // keranjang kuning berisi bongkahan carbon
  const ylw = new THREE.MeshStandardMaterial({ color: 0xd8b21e, roughness: .6 });
  const KY = DT + .03, YW = .26, YD = .19, YH = .16, KX = .22;
  box(YW * 2, .01, YD * 2, ylw, KX, KY, 0, dolly);
  for (const z of [-YD, YD]) box(YW * 2, YH, .015, ylw, KX, KY + YH / 2, z, dolly);
  for (const x of [-YW, YW]) box(.015, YH, YD * 2, ylw, KX + x, KY + YH / 2, 0, dolly);
  lumps(70, .03, 0x2a2b2d, r => [KX + (r() - .5) * .46, KY + .04 + r() * .1, (r() - .5) * .32], dolly, 71);
  // karung carbon raiser putih bertumpuk
  const r2 = mulberry32(72), sackWhite = new THREE.MeshStandardMaterial({ color: 0xf1f2ef, roughness: .8 });
  for (const [x, y, z, ry, rz] of [[-.25, DT + .09, -.05, .2, .1], [.02, DT + .2, .08, -.15, -.12], [.18, DT + .3, -.08, .5, .05], [-.12, DT + .28, .1, -.4, .2]]) {
    const m = new THREE.Mesh(sackGeo, sackWhite);
    m.position.set(x, y, z); m.rotation.set((r2() - .5) * .2, ry, rz); m.scale.set(1, 1.15, 1); m.castShadow = true; dolly.add(m);
  }

  return {
    trays, stacks, dolly, setScale, sackGeo, sackWhite, basketY: CB,
    tags: [
      { text: 'Dolly material', pos: [0, 1.35, 0], parent: dolly }, // ikut bergerak bersama dolly
      { id: 'fc', text: 'Silicon FC', pos: [HOPPERS[0].x, 2.5, .3] },
      { id: 'mangan', text: 'Mangan', pos: [HOPPERS[1].x, 3.05, .3] },
      { id: 'fcd', text: 'Silicon FCD', pos: [HOPPERS[2].x, 3.05, .3] },
      { text: 'Timbangan', pos: [SCALE_POS[0], 1.85, SCALE_POS[1]] },
    ],
  };
}
