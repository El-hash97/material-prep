import * as THREE from 'three';
import { HOPPERS, SCALE_POS, DOLLY_POS, DOLLY_DST, CARBON_Z } from './areaModel';
import { COMP } from './mejaModel';

// Simulasi Area 3D: material diambil -> ditimbang -> stok berkurang.
// apply(t) adalah fungsi murni dari waktu: setiap frame semua posisi & jumlah dihitung ulang dari t, tanpa state antar-frame.
// Tidak menulis ke data: pemakaian hanya dikurangkan dari stok yang ditampilkan.
// ponytail: dosis tetap untuk demo, ganti dengan bon shift aktif kalau simulasi harus mengikuti data nyata.
const AREA_STEPS = [
  { kind: 'meja', material: 'LMC', kg: 1.2 },
  { kind: 'meja', material: 'Ultraseed CE Inoculant', kg: .9 },
  { kind: 'meja', material: 'Mg Denodule', kg: 1.6 },
  { kind: 'hopper', id: 'fc', material: 'Silicon', kg: 12.5 }, // nama material di data stok
  { kind: 'hopper', id: 'mangan', material: 'Mn', kg: 8.4 },
  { kind: 'hopper', id: 'fcd', material: 'Silicon FCD', kg: 14.2 },
  { kind: 'carbon', material: 'Carbon', kg: 25 },
  { kind: 'carbon', material: 'Carbon', kg: 25 },
  { kind: 'carbon', material: 'Carbon', kg: 25 },
  { kind: 'dolly' }, // dolly didorong ke meja, karung diturunkan, kembali ke lorong
];
// Meja saja (Dashboard, Buat Bon): satu penimbangan per kompartemen, kiri→kanan
export const MEJA_STEPS = [
  ['LMC', 1.2], ['Inocarb', .5], ['Antimon (Sb)', .03], ['Mg Denodule', 1.6], ['Ultraseed CE Inoculant', .9],
  ['Sn', .08], ['Cu', .4], ['Superseed', .7], ['Mg Lamet', 1.4],
].map(([material, kg]) => ({ kind: 'meja', material, kg }));
const D = 5; // detik per langkah
const PAUSE = 2; // jeda sebelum siklus berikutnya (animasi berulang terus)
const T_MOVE = 1.2, T_READ = .8, T_DONE = 2.2, T_OFF = 3.0, T_SACK = 1.8;
const T_GO = 1.6, T_UNLOAD = 2.0, T_BACK = 2.4; // dolly: berangkat, turunkan karung, pulang
// meja: alir ke penampung / ambil dengan gayung, angkat ke timbangan, tuang ke nampan, kembali; sisa waktu = angka tertahan
const T_FILL = 1.0, T_LIFT = 2.0, T_POUR = 2.8, T_HOME = 3.6;
const GAYUNG = 3; // kompartemen 0..2 (LMC, Inocarb, Sb): box depan berpintu atas, diambil dengan gayung
const TILT = -1.2, ROLL = 1.6; // sudut tuang penampung (sumbu x) dan gayung (sumbu z)
const STREAM = 18;
const HOP_TAKE = .3; // bagian bongkahan baki yang hilang per penimbangan
const DOLLY_EXTRA = [[-.28, .38, -.04, .3], [.0, .47, .06, -.2], [-.18, .56, -.02, .6]];

const ease = k => k * k * (3 - 2 * k);
const clamp01 = k => Math.max(0, Math.min(1, k));
const hopperOf = id => HOPPERS.find(h => h.id === id);
export const hopperName = id => ({ fc: 'Silicon FC', mangan: 'Mangan', fcd: 'Silicon FCD' })[id];

export function stepLabel(s) {
  if (s.kind === 'meja') return `${s.material}: diambil dari meja inokulasi, ditimbang ${s.kg} kg`;
  if (s.kind === 'hopper') return `${hopperName(s.id)}: diambil dari hopper, ditimbang ${s.kg} kg di timbangan`;
  if (s.kind === 'dolly') return 'Dolly: karung carbon didorong ke meja inokulasi, lalu kembali ke lorong';
  return `Carbon: 1 karung (${s.kg} kg) dari tumpukan ke dolly`;
}

// meja: { dims, setScale } dari buildMejaModel; area: hasil buildAreaModel, atau null = meja saja (MEJA_STEPS)
// hasil: { apply, steps, end (detik langkah terakhir selesai), loop (panjang satu siklus) }
export function createAreaSim(scene, meja, area) {
  const { cx, W, DECK, scaleX } = meja.dims;
  const STEPS = area ? AREA_STEPS : MEJA_STEPS, SIM_END = STEPS.length * D;
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: .85, roughness: .3 });

  // meja: material berwarna (dipakai bersama isi penampung, isi gayung, isi nampan, aliran)
  const matMat = new THREE.MeshStandardMaterial({ roughness: .9 });
  // isi penampung tiap hopper depan (anak grup penampung, ikut terangkat & miring)
  const rcvFill = Object.fromEntries(Object.entries(meja.receivers).map(([i, g]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(.32, 1, .37), matMat); m.visible = false; g.add(m); return [i, m];
  }));
  // isi nampan timbangan
  const panFill = new THREE.Mesh(new THREE.BoxGeometry(.22, 1, .18), matMat); panFill.visible = false; scene.add(panFill);
  // gayung: mangkuk setengah bola inox + gagang ke arah operator, origin = pusat mangkuk
  const gayung = new THREE.Group(); gayung.visible = false; scene.add(gayung);
  {
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(.065, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: .85, roughness: .3, side: THREE.DoubleSide }));
    bowl.castShadow = true; gayung.add(bowl);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .3, 8), steelMat);
    handle.rotation.x = Math.PI / 2 - .35; handle.position.set(0, .05, .2); gayung.add(handle);
  }
  const gayungFill = new THREE.Mesh(new THREE.CircleGeometry(.058, 18), matMat); gayungFill.rotation.x = -Math.PI / 2; gayungFill.position.y = -.015; gayung.add(gayungFill);
  // aliran butiran (dari corong ke penampung, atau dari bibir penampung/gayung ke nampan)
  const stream = new THREE.InstancedMesh(new THREE.BoxGeometry(.016, .016, .016), matMat, STREAM); stream.visible = false; scene.add(stream);
  const sd = new THREE.Object3D(), sA = new THREE.Vector3(), sB = new THREE.Vector3(), jit = new THREE.Vector3();
  function pourStream(a, b, t) {
    stream.visible = true;
    for (let k = 0; k < STREAM; k++) {
      const f = (k / STREAM + t * 2.2) % 1;
      sd.position.lerpVectors(a, b, f).add(jit.set(Math.sin(k * 12.9) * .008, 0, Math.cos(k * 7.3) * .008));
      sd.rotation.set(k, k * 2, 0); sd.updateMatrix(); stream.setMatrixAt(k, sd.matrix);
    }
    stream.instanceMatrix.needsUpdate = true;
  }
  const lipLocal = new THREE.Vector3(0, .12, -.2); // bibir belakang penampung (yang turun saat dimiringkan)

  // pembawa hopper: segenggam bongkahan
  const scoop = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.04, 0), new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: .55, roughness: .45 }), 22);
  { const d = new THREE.Object3D(); for (let k = 0; k < 22; k++) { const a = k * 2.4, r = .03 + (k % 5) * .03; d.position.set(Math.cos(a) * r, (k % 3) * .035, Math.sin(a) * r * .7); d.rotation.set(k, k * 2, k * 3); d.updateMatrix(); scoop.setMatrixAt(k, d.matrix); } }
  scoop.castShadow = true; scoop.visible = false; scene.add(scoop);

  // pembawa carbon: satu karung; karung yang sudah sampai tampil di atas dolly
  const sack = new THREE.Mesh(area?.sackGeo, area?.sackWhite); sack.castShadow = true; sack.visible = false; if (area) scene.add(sack);
  const extra = !area ? [] : DOLLY_EXTRA.map(([x, y, z, ry]) => {
    const m = new THREE.Mesh(area.sackGeo, area.sackWhite); m.position.set(x, .62 + y, z); m.rotation.y = ry; m.scale.y = 1.15; m.castShadow = true; m.visible = false; area.dolly.add(m); return m;
  });

  // rute (garis putus-putus dari sumber ke tujuan) + kotak sumber
  const RN = 24;
  const route = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: RN }, () => new THREE.Vector3())), new THREE.LineDashedMaterial({ color: 0xf0a32a, dashSize: .08, gapSize: .05 }));
  route.visible = false; scene.add(route);
  const srcBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xf0a32a }));
  srcBox.visible = false; scene.add(srcBox);

  const lastStack = area?.stacks.at(-1);
  const sackTop = k => { // posisi karung teratas tumpukan terakhir setelah k karung diambil
    const ly = Math.floor((lastStack.n - k - 1) / 6);
    return new THREE.Vector3(lastStack.x, .25 + .12 * (ly + .5), CARBON_Z);
  };

  // sumber, tujuan, tinggi lengkung, kotak sumber [x, y, z, w, h, d] per langkah
  const paths = STEPS.map((s, j) => {
    if (s.kind === 'meja') {
      const i = COMP.findIndex(c => c.material === s.material), x = cx(i);
      const k = scaleX.reduce((b, sx, q) => (Math.abs(sx - x) < Math.abs(scaleX[b] - x) ? q : b), 0), sx = scaleX[k];
      const V = (a, b, c) => new THREE.Vector3(a, b, c);
      if (i < GAYUNG) return { i, scale: k, color: COMP[i].color, gayung: true, rest: V(x, 1.2, .5), dip: V(x, .8, .35),
        curve: new THREE.CatmullRomCurve3([V(x, .8, .35), V(x, 1.22, .5), V((x + sx) / 2, 1.5, .42), V(sx + .06, 1.34, .195)]), box: [x, .75, .35, W - .02, .42, .7] };
      // penampung: geser keluar dari bawah corong, naik, berhenti di depan-atas nampan
      return { i, scale: k, color: COMP[i].color, funnel: V(x, .66, .19),
        curve: new THREE.CatmullRomCurve3([V(x, DECK, .26), V(x, DECK + .01, .62), V((x + sx) / 2, 1.2, .75), V(sx, 1.46, .42)]), box: [x, .82, .2, W - .02, .62, .5] };
    }
    if (s.kind === 'hopper') {
      const h = hopperOf(s.id);
      return { src: new THREE.Vector3(h.x, .98, .7), dst: new THREE.Vector3(SCALE_POS[0], area.basketY + .03, SCALE_POS[1]), arc: .6, box: [h.x, 1.3, 0, 1.45, 2.7, 1.4] };
    }
    if (s.kind === 'dolly') {
      const a = new THREE.Vector3(DOLLY_POS[0], .01, DOLLY_POS[1]), b = new THREE.Vector3(DOLLY_DST[0], .01, DOLLY_DST[1]);
      return { curve: new THREE.QuadraticBezierCurve3(a, new THREE.Vector3(b.x - .2, .01, a.z), b), box: [b.x, .6, b.z, 1.5, 1.2, 1.0] };
    }
    const nPrev = STEPS.slice(0, j).filter(q => q.kind === 'carbon').length;
    const [x, y, z, ry] = DOLLY_EXTRA[nPrev];
    return { src: sackTop(nPrev), dst: new THREE.Vector3(DOLLY_POS[0] + x, .62 + y, DOLLY_POS[1] + z), arc: .9, ry, box: [lastStack.x, .5, CARBON_Z, 1.2, .8, 1.2] };
  });
  const at = (p, k) => p.curve ? p.curve.getPoint(ease(k)) : new THREE.Vector3().lerpVectors(p.src, p.dst, ease(k)).setY(THREE.MathUtils.lerp(p.src.y, p.dst.y, ease(k)) + Math.sin(Math.PI * k) * p.arc);
  let routeFor = -1;
  const shown = { meja: [], area: '' }; // cache teks display: gambar ulang canvas hanya kalau berubah
  const showMeja = (k, text) => { if (shown.meja[k] !== text) { shown.meja[k] = text; meja.setScale(k, text); } };
  const showArea = text => { if (area && shown.area !== text) { shown.area = text; area.setScale(text); } };

  // t < 0: belum mulai (semua kembali penuh)
  function apply(t) {
    const run = t >= 0, i = run ? Math.min(STEPS.length - 1, Math.floor(t / D)) : -1, u = run ? t - i * D : 0;
    const isDone = j => run && (j < i || (j === i && u >= (({ carbon: T_SACK, meja: T_POUR })[STEPS[j].kind] ?? T_DONE)));
    const used = {}, hop = {};
    let picked = 0, arrived = 0;
    STEPS.forEach((s, j) => {
      if (s.kind === 'carbon' && run && j <= i) picked++;
      if (!isDone(j) || !s.kg) return;
      if (s.kind === 'hopper') hop[s.id] = (hop[s.id] ?? 0) + s.kg;
      used[s.material] = (used[s.material] ?? 0) + s.kg;
      if (s.kind === 'carbon') arrived++;
    });
    const fin = t >= SIM_END;

    // jumlah di scene
    if (area) for (const h of HOPPERS) {
      const n = STEPS.filter((s, j) => s.kind === 'hopper' && s.id === h.id && isDone(j)).length;
      area.trays[h.id].count = Math.round(300 * (1 - HOP_TAKE * n));
    }
    if (area) lastStack.inst.count = lastStack.n - picked;
    const s = STEPS[i], p = paths[i], live = run && !fin;
    // dolly: maju sepanjang kurva, berhenti di meja (karung turun), mundur kembali; gagang tetap di belakang
    const unloaded = fin || (s?.kind === 'dolly' && u >= T_UNLOAD);
    extra.forEach((m, k) => { m.visible = k < arrived && !unloaded; });
    if (area) { area.dolly.position.set(DOLLY_POS[0], 0, DOLLY_POS[1]); area.dolly.rotation.y = 0; }
    if (live && s.kind === 'dolly') {
      const k = u < T_GO ? u / T_GO : u < T_BACK ? 1 : 1 - (u - T_BACK) / (D - T_BACK);
      const e = ease(clamp01(k)), tan = p.curve.getTangent(Math.min(e, .999));
      area.dolly.position.copy(p.curve.getPoint(e)).setY(0); area.dolly.rotation.y = Math.atan2(-tan.z, tan.x);
    }

    // pembawa aktif
    scoop.visible = sack.visible = gayung.visible = stream.visible = panFill.visible = false;
    for (const [k, g] of Object.entries(meja.receivers)) { g.position.set(cx(+k), DECK, .26); g.rotation.x = 0; rcvFill[k].visible = false; }
    scaleX.forEach((_, k) => showMeja(k, '0.000'));
    let readout = '0.00', lid = -1;
    if (live && s.kind === 'meja') {
      matMat.color.setHex(p.color);
      const pan = meja.pans[p.scale];
      // naik ke posisi tuang (T_FILL..T_LIFT), miring & tuang (T_LIFT..T_POUR), kembali (T_POUR..T_HOME)
      const go = u < T_LIFT ? ease(clamp01((u - T_FILL) / (T_LIFT - T_FILL))) : u < T_POUR ? 1 : 1 - ease(clamp01((u - T_POUR) / (T_HOME - T_POUR)));
      const tip = ease(clamp01((u - T_LIFT) / .3)) * (1 - ease(clamp01((u - T_POUR) / .3)));
      const poured = ease(clamp01((u - T_LIFT - .2) / (T_POUR - T_LIFT - .2))); // bagian yang sudah masuk nampan
      const pourOn = u > T_LIFT + .2 && u < T_POUR;
      if (p.gayung) {
        if (u < T_LIFT) lid = 9 + p.i; // pintu atas box depan terbuka selama gayung masuk (lids: 9 belakang, lalu 3 depan)
        gayung.visible = u < T_HOME;
        if (u < .5) gayung.position.lerpVectors(p.rest, p.dip, ease(u / .5));
        else if (u < T_FILL) gayung.position.copy(p.dip);
        else gayung.position.copy(p.curve.getPoint(Math.min(go, .999)));
        gayung.rotation.set(u > .5 && u < T_FILL ? -.4 * Math.sin(Math.PI * (u - .5) / (T_FILL - .5)) : 0, 0, ROLL * tip);
        gayungFill.visible = u > .7 && poured < 1; gayungFill.scale.setScalar(Math.max(.2, 1 - poured));
        if (pourOn) pourStream(sA.set(-.06, 0, 0).applyEuler(gayung.rotation).add(gayung.position), sB.copy(pan).setY(pan.y + .01), t);
      } else {
        const g = meja.receivers[p.i], f = rcvFill[p.i];
        const level = u < T_FILL ? ease(u / T_FILL) : 1 - poured;
        g.position.copy(p.curve.getPoint(Math.min(go, .999))); g.rotation.x = TILT * tip;
        f.visible = level > .02; f.scale.y = .05 * level; f.position.y = .012 + f.scale.y / 2;
        if (u < T_FILL) pourStream(p.funnel, sB.set(p.funnel.x, DECK + .015 + .05 * level, .19), t); // aliran dari corong hopper
        if (pourOn) { g.updateMatrixWorld(); pourStream(g.localToWorld(sA.copy(lipLocal)), sB.copy(pan).setY(pan.y + .01), t); }
      }
      panFill.visible = poured > 0;
      panFill.scale.y = .004 + .022 * poured; panFill.position.copy(pan).setY(pan.y + panFill.scale.y / 2);
      showMeja(p.scale, (s.kg * poured).toFixed(3)); // angka naik selama material dituang ke nampan
    }
    if (live && s.kind === 'hopper' && u < T_OFF) {
      scoop.visible = true; scoop.position.copy(at(p, clamp01(u / T_MOVE)));
      readout = (u < T_MOVE ? 0 : s.kg * ease(clamp01((u - T_MOVE) / T_READ))).toFixed(2);
    }
    if (live && s.kind === 'carbon' && u < T_SACK) {
      sack.visible = true; sack.position.copy(at(p, u / T_SACK)); sack.rotation.y = p.ry * ease(u / T_SACK); sack.scale.y = 1.15;
    }
    showArea(readout);

    // rute + kotak sumber selama langkah berjalan
    const mark = live && u < (s.kind === 'carbon' ? T_SACK : s.kind === 'dolly' ? D : T_OFF);
    srcBox.visible = mark; route.visible = mark && s.kind !== 'meja'; // meja: alur terlihat dari animasinya
    if (mark) {
      if (route.visible && routeFor !== i) {
        routeFor = i;
        route.geometry.setFromPoints(Array.from({ length: RN }, (_, k) => at(p, k / (RN - 1)))); route.computeLineDistances();
      }
      const [x, y, z, w, h, d] = p.box; srcBox.position.set(x, y, z); srcBox.scale.set(w, h, d);
    }
    return { step: i, phase: s?.kind ?? null, used, hop, fin, lid, label: run ? (fin ? 'Siklus selesai · mulai lagi dari awal' : stepLabel(s)) : '' };
  }
  apply(-1);
  return { apply, steps: STEPS, end: SIM_END, loop: SIM_END + PAUSE };
}
