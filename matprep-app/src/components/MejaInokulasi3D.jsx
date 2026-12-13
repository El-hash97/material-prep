import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { effBonFinal, fmtNum } from '../lib/calc';
import MaterialIcon from './MaterialIcon';
import { COMP, BULK, ITEMS, img, frac, buildMejaModel } from '../lib/mejaModel';
import { buildAreaModel, buildDeckFloor, AREA_CENTER_X, FESI_X, CARBON_AT } from '../lib/areaModel';
import { createAreaSim, hopperName } from '../lib/areaSim';

const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const IDX = Object.fromEntries(ITEMS.map((c, i) => [c.material, i]));
const where = i => ITEMS[i].where ?? (i < 3 ? `Box kiri depan · kompartemen ${i + 1}` : `Hopper depan no. ${i - 2}`);

// Logika sama dengan tabung stok lama: mode 'pre' | 'plan' (orange = rencana bon) | 'saved'
function levels(lines, stokMinimum, kapasitas, mode) {
  const sharedMax = Math.max(0, ...lines.map(l => l.sisaStok + (mode === 'pre' ? 0 : effBonFinal(l))));
  return Object.fromEntries(lines.map(l => {
    const min = stokMinimum[l.material] ?? 0;
    const bon = mode === 'pre' ? 0 : effBonFinal(l);
    const solid = mode === 'saved' ? l.sisaStok + bon : l.sisaStok;
    const planTop = l.sisaStok + bon;
    // kapasitas manual dari Settings; kosong: 3 × minimum; kosong juga: skala bersama (stok terbesar)
    const cap = Math.max(kapasitas[l.material] || 3 * min || sharedMax, planTop);
    const low = min > 0 && (mode === 'pre' ? l.sisaStok : l.sisaStok + bon - l.totalTepat) < min;
    return [l.material, { min, bon, solid, planTop, cap, low }];
  }));
}

// ---------- scene (dibangun sekali per mount) ----------
// area: tambah hopper Silicon FC/Mangan/FCD, timbangan & karung di kiri meja (halaman Area 3D)
function buildScene(view, onPick, area, onSim) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.35;
  renderer.domElement.style.display = 'block';
  view.prepend(renderer.domElement);
  const labelR = new CSS2DRenderer();
  Object.assign(labelR.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  labelR.domElement.classList.add('group');
  view.appendChild(labelR.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1e20); scene.fog = new THREE.Fog(0x1b1e20, 14, 30);
  const camera = new THREE.PerspectiveCamera(40, 1, .05, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .495; controls.minDistance = area ? 1.5 : 1; controls.maxDistance = area ? 13 : 8; // zoom out dibatasi supaya kamera tidak terlalu jauh

  scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x3a3530, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(3, 6, 5); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sh = area ? 10 : 5; Object.assign(sun.shadow.camera, { left: -sh, right: sh, top: sh, bottom: -sh }); sun.shadow.bias = -.0005; scene.add(sun);
  const back = new THREE.DirectionalLight(0xffd2a0, .6); back.position.set(-4, 3, -5); scene.add(back);

  if (!area) buildDeckFloor(scene); // area: lantai deck dibangun oleh buildAreaModel (+ marka lorong)

  const { lids, fills, updateFill, setSacks, bags, binFront, LAYERS, setScale, receivers, pans, dims } = buildMejaModel(scene, area ? { fesiX: FESI_X, carbonAt: CARBON_AT } : {});
  const { cx, W, DECK, TOP, BZ0, BZ1, FRONT_L } = dims;
  const areaModel = area ? buildAreaModel(scene) : null, hopTags = {};
  if (area) for (const t of areaModel.tags) {
    const el = document.createElement('div');
    el.className = 'whitespace-nowrap rounded-[3px] bg-iron-950/85 px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-paper group-data-[narrow=true]:hidden';
    el.textContent = t.text;
    if (t.id) hopTags[t.id] = el;
    const o = new CSS2DObject(el); o.position.set(...t.pos); (t.parent ?? scene).add(o);
  }
  // simulasi alur material, berulang terus (meja saja: penimbangan per kompartemen); simRun = jalan/jeda
  const sim = createAreaSim(scene, { dims, setScale, receivers, pans }, areaModel);
  let simT = 0, simRun = !REDUCED, simKey = '', simPhase = null, simStep = 0, simLid = -1, simUsed = {};
  // kamera otomatis: Area 3D ikut langkah simulasi, meja keliling sudut pandang; berhenti 12 dtk setelah disentuh pengguna
  let auto = !REDUCED, idleUntil = performance.now() + 4000, tourT = 0, tourI = 0;
  const busy = () => performance.now() < idleUntil;
  const hold = () => { idleUntil = performance.now() + 12000; tourT = 0; };
  const SIM_CAM = {
    meja: [[-.6, 3.1, 3.6], [-1.0, 1.0, -.1]],
    hopper: [[-6.8, 4.8, 5.4], [-6.9, .8, .6]], // dari atas tumpukan carbon
    carbon: [[-3.5, 4.6, .4], [-6.1, .5, 3.9]],
    dolly: [[-1.6, 4.2, 5.6], [-4.6, .5, 2.0]],
  };
  function runSim(t) {
    const s = sim.apply(t); simUsed = s.used;
    for (const [id, el] of Object.entries(hopTags)) el.textContent = s.hop[id] ? `${hopperName(id)} −${fmtNum(s.hop[id])} kg` : hopperName(id);
    const key = JSON.stringify([s.step, s.used, s.hop, s.fin]);
    if (key !== simKey) { simKey = key; onSim(t < 0 ? null : { ...s, n: sim.steps.length }); }
    simStep = s.step; simLid = s.lid;
    if (area && s.phase && s.phase !== simPhase && !s.fin) { simPhase = s.phase; if (auto && !busy()) flyTo(...SIM_CAM[s.phase], 2); }
  }

  // volume klik, outline, label
  const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const hoverBox = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55 }));
  const selBox = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0xe86c30 }));
  hoverBox.visible = selBox.visible = false; scene.add(hoverBox, selBox);
  const vols = [], tags = [];
  COMP.forEach((c, i) => {
    const z1 = i < 3 ? FRONT_L : .46;
    const v = new THREE.Mesh(new THREE.BoxGeometry(W, TOP - DECK, z1 - BZ0), new THREE.MeshBasicMaterial({ visible: false }));
    v.position.set(cx(i), (DECK + TOP) / 2, (BZ0 + z1) / 2); v.userData.idx = i; scene.add(v); vols.push(v);
    const el = document.createElement('div');
    const o = new CSS2DObject(el); o.position.set(cx(i), TOP + .02, BZ1 + .01); scene.add(o); tags.push(el);
  });
  BULK.forEach((b, j) => {
    const v = new THREE.Mesh(new THREE.BoxGeometry(dims.bulkW[j], 1.1, 1.2), new THREE.MeshBasicMaterial({ visible: false }));
    v.position.set(dims.bulkX[j], .55, dims.bulkZ[j]); v.userData.idx = COMP.length + j; scene.add(v); vols.push(v);
    const el = document.createElement('div');
    const o = new CSS2DObject(el); o.position.set(dims.bulkX[j], dims.bulkY[j], dims.bulkZ[j]); scene.add(o); tags.push(el);
  });
  const fitBox = (b, i, pad) => {
    const v = vols[i], { width, height, depth } = v.geometry.parameters;
    b.position.copy(v.position); b.scale.set(width + pad, height + pad, depth + pad); b.visible = true;
  };

  // kamera
  const az = area ? 1.7 : 0; // area: tumpukan carbon di seberang hopper
  const ax = area ? AREA_CENTER_X : 0, span = area ? 2.0 : 1; // area: geser ke tengah & mundur
  const CAMS = Object.fromEntries(Object.entries({
    overview: [[0, 4.4, 3.0], [0, .9, -.15]],
    front: [[0, 1.75, 4.4], [0, 1.0, 0]],
    back: [[0, 2.1, -4.4], [0, 1.05, -.3]],
    top: [[0, 4.7, .3], [0, .9, -.05]],
  }).map(([k, [p, t]]) => [k, [[p[0] + ax, p[1], p[2] + az], [t[0] + ax, t[1] + (area ? .3 : 0), t[2] + az]]]));
  const fit = ([p, t]) => {
    const k = Math.max(1, 1.75 * span / camera.aspect) * 1.3; // meja + material curah di kiri-kanan
    return [new THREE.Vector3(...p).sub(new THREE.Vector3(...t)).multiplyScalar(k).add(new THREE.Vector3(...t)).toArray(), t];
  };
  // meja: keliling bergantian dengan close-up kompartemen + timbangan yang sedang menimbang
  const TOUR = ['overview', 'step', 'front', 'step', 'top', 'step', 'back', 'step'];
  const stepCam = () => {
    const i = COMP.findIndex(c => c.material === sim.steps[simStep]?.material), x0 = i >= 0 ? cx(i) : 0;
    const sx = dims.scaleX.reduce((b, v) => (Math.abs(v - x0) < Math.abs(b - x0) ? v : b)), x = (x0 + sx) / 2; // kompartemen + timbangannya
    return [[x * .7 + .4, 2.1, 2.3], [x, 1.05, 0]];
  };
  let tween = null;
  const flyTo = (pos, tgt, d = .9) => { tween = { t: 0, d, p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...tgt) }; };

  // picking
  let selIdx = -1;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(vols, false)[0]; return hit ? hit.object.userData.idx : -1;
  }
  let down = null;
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; tween = null; hold(); });
  renderer.domElement.addEventListener('wheel', hold, { passive: true });
  renderer.domElement.addEventListener('pointerup', e => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const i = pick(e); if (i >= 0) onPick(i); }
    down = null;
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (e.buttons) return;
    const i = pick(e);
    renderer.domElement.style.cursor = i >= 0 ? 'pointer' : '';
    if (i >= 0 && i !== selIdx) fitBox(hoverBox, i, .015); else hoverBox.visible = false;
  });

  function resize() {
    const w = view.clientWidth, h = view.clientHeight;
    renderer.setSize(w, h); labelR.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    labelR.domElement.dataset.narrow = w < 900; // label sempit saling tumpuk: tampilkan yang dipilih saja
  }
  const ro = new ResizeObserver(resize); ro.observe(view); resize();
  { const [p, t] = fit(CAMS.overview); camera.position.set(...p); controls.target.set(...t); }
  runSim(0);
  // titik pusat kamera tidak bisa digeser keluar dari area kerja (area) / sekitar meja
  const TMIN = area ? new THREE.Vector3(-11.5, 0, -1.5) : new THREE.Vector3(-3, 0, -1.5);
  const TMAX = area ? new THREE.Vector3(2.5, 2.5, 5.5) : new THREE.Vector3(3, 2, 1.5), tPrev = new THREE.Vector3();

  let lidsOpen = true;
  const timer = new THREE.Timer();
  // Selalu tampil di Dashboard: jangan render saat di luar layar atau tab tersembunyi.
  let onScreen = true;
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; });
  io.observe(view);
  renderer.setAnimationLoop(() => {
    timer.update();
    if (!onScreen || document.hidden) return;
    const dt = Math.min(timer.getDelta(), .05);
    for (const [k, l] of lids.entries()) { const target = lidsOpen || k === simLid ? l.open : 0; // simulasi: pintu atas yang dipakai gayung selalu terbuka
      l.cur += (target - l.cur) * Math.min(1, dt * 6); l.pivot.rotation.x = l.cur; }
    if (simRun) { simT += dt; if (simT >= sim.loop) simT = 0; runSim(simT); }
    if (auto && !area && !tween && !busy() && (tourT += dt) > 6) {
      tourT = 0; tourI = (tourI + 1) % TOUR.length;
      flyTo(...(TOUR[tourI] === 'step' ? stepCam() : fit(CAMS[TOUR[tourI]])), 2.4);
    }
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.d); const k = 1 - Math.pow(1 - tween.t, 3);
      camera.position.lerpVectors(tween.p0, tween.p1, k); controls.target.lerpVectors(tween.t0, tween.t1, k); if (tween.t >= 1) tween = null;
    }
    controls.update();
    { tPrev.copy(controls.target); controls.target.clamp(TMIN, TMAX); camera.position.add(tPrev.subVectors(controls.target, tPrev)); }
    renderer.render(scene, camera); labelR.render(scene, camera);
  });

  return {
    update(lvMap, showPlan) {
      fills.forEach(f => updateFill(f, lvMap[COMP[f.ci].material], showPlan));
      // material curah: tanpa data stok tampil penuh sebagai dekorasi
      const lc = lvMap.Carbon, lf = lvMap['Ferro Silicon'];
      setSacks(lc ? Math.ceil(frac(lc.solid, lc) * LAYERS) : LAYERS);
      for (const b of bags) b.scale.y = lf ? Math.max(.12, frac(lf.solid, lf)) : 1;
      ITEMS.forEach((c, i) => {
        const lv = lvMap[c.material];
        const on = i === selIdx;
        tags[i].className = [
          'whitespace-nowrap rounded-[3px] border-l-[3px] px-1.5 py-0.5 text-[11px] leading-tight -translate-y-1.5',
          on ? 'bg-signal text-iron-950' : 'bg-iron-950/85 text-paper group-data-[narrow=true]:hidden',
        ].join(' ');
        tags[i].style.borderLeftColor = lv?.low ? '#EB6A5F' : '#4DBE8A';
        const val = lv ? `${fmtNum(lv.solid)} kg` : simUsed[c.material] ? `−${fmtNum(simUsed[c.material])} kg` : '—'; // tanpa data stok: tampilkan pemakaian simulasi
        const bon = showPlan && lv?.bon > 0 ? ` <span class="${on ? '' : 'text-orange-400'}">+${fmtNum(lv.bon)}</span>` : '';
        tags[i].innerHTML = `<b class="font-semibold">${c.short}</b> <span class="${on ? '' : 'text-steel'}">${val}</span>${bon}`;
      });
    },
    select(i) { selIdx = i; if (i >= 0) fitBox(selBox, i, .03); else selBox.visible = false; },
    focusOn(i) {
      hold();
      const { x, z } = vols[i].position;
      if (z > 2) flyTo([x + 1, 2.8, z - 3.6], [x, .6, z]); // tumpukan carbon Area 3D: lihat dari sisi hopper
      else flyTo([x * .85, 3.0, 1.6], [x, .9, -.3]);
    },
    cam(name) { hold(); flyTo(...fit(CAMS[name])); },
    play(on) { simRun = on; },
    auto(on) { auto = on; idleUntil = 0; tourT = 6; if (on && area && simPhase) flyTo(...SIM_CAM[simPhase], 2); },
    setLids(on) { lidsOpen = on; },
    setTags(on) { labelR.domElement.style.display = on ? '' : 'none'; },
    setXray(on) { binFront.opacity = on ? .15 : 1; binFront.depthWrite = !on; },
    dispose() {
      renderer.setAnimationLoop(null); ro.disconnect(); io.disconnect(); controls.dispose();
      scene.traverse(o => {
        o.geometry?.dispose();
        for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); }
      });
      renderer.dispose(); renderer.forceContextLoss();
      renderer.domElement.remove(); labelR.domElement.remove();
    },
  };
}

const CAM_BTNS = [['overview', 'Ikhtisar'], ['front', 'Depan'], ['back', 'Belakang'], ['top', 'Atas']];

function Toggle({ on, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-[3px] border px-2.5 py-1 text-[11px] font-semibold transition-colors ${on ? 'border-signal bg-signal text-iron-950' : 'border-white/[0.14] bg-iron-900/90 text-steel hover:text-paper'}`}
    >
      {children}
    </button>
  );
}

// lines: [{ material, sisaStok, totalTepat, bonFinal, bonFinalOverride }]
export default function MejaInokulasi3D({ lines, stokMinimum = {}, kapasitas = {}, mode = 'pre', area = false, onSelect }) {
  const viewRef = useRef(null);
  const apiRef = useRef(null);
  const [sel, setSel] = useState(null);
  useEffect(() => { if (sel) onSelect?.(sel); }, [sel, onSelect]);
  const [lidsOpen, setLidsOpen] = useState(true);
  const [tagsOn, setTagsOn] = useState(true);
  const [xray, setXray] = useState(false);
  const [simOn, setSimOn] = useState(!REDUCED);
  const [autoOn, setAutoOn] = useState(!REDUCED);
  const [simState, setSimState] = useState(null);

  const showPlan = mode === 'plan';
  // simulasi: stok yang tampil = stok tersimpan − pemakaian simulasi (data tidak diubah)
  const shown = area && simState ? lines.map(l => (simState.used[l.material] ? { ...l, sisaStok: Math.max(0, l.sisaStok - simState.used[l.material]) } : l)) : lines;
  const lv = levels(shown, stokMinimum, kapasitas, mode);

  useEffect(() => {
    const api = buildScene(viewRef.current, i => setSel(ITEMS[i].material), area, setSimState);
    apiRef.current = api;
    return () => { api.dispose(); apiRef.current = null; };
  }, [area]);

  useEffect(() => {
    apiRef.current?.select(IDX[sel] ?? -1);
    apiRef.current?.update(levels(shown, stokMinimum, kapasitas, mode), mode === 'plan');
  }, [shown, stokMinimum, kapasitas, mode, sel]);

  function choose(material) {
    setSel(material);
    if (IDX[material] !== undefined) apiRef.current?.focusOn(IDX[material]);
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div ref={viewRef} className={`theme-iron relative overflow-hidden rounded-[4px] border border-white/[0.09] ${area ? 'h-[480px] md:h-[640px]' : 'h-[420px] md:h-[500px]'}`}>
        <div className="absolute inset-x-2 top-2 z-10 flex flex-col items-start gap-1.5">
        <div className="flex flex-wrap gap-1.5">
          {CAM_BTNS.map(([k, label]) => (
            <Toggle key={k} on={false} onClick={() => apiRef.current?.cam(k)}>{label}</Toggle>
          ))}
          <Toggle on={lidsOpen} onClick={() => { setLidsOpen(!lidsOpen); apiRef.current?.setLids(!lidsOpen); }}>
            {lidsOpen ? 'Tutup terbuka' : 'Tutup tertutup'}
          </Toggle>
          <Toggle on={tagsOn} onClick={() => { setTagsOn(!tagsOn); apiRef.current?.setTags(!tagsOn); }}>Label</Toggle>
          <Toggle on={xray} onClick={() => { setXray(!xray); apiRef.current?.setXray(!xray); }}>Tembus pandang</Toggle>
          <Toggle on={simOn} onClick={() => { setSimOn(!simOn); apiRef.current?.play(!simOn); }}>{simOn ? 'Jeda animasi' : 'Jalankan animasi'}</Toggle>
          <Toggle on={autoOn} onClick={() => { setAutoOn(!autoOn); apiRef.current?.auto(!autoOn); }}>Kamera otomatis</Toggle>
        </div>
        {area && simState && (
          <div role="status" aria-live="polite" className="max-w-[340px] rounded-[3px] border border-signal/40 bg-iron-950/90 px-2.5 py-1.5 text-[11px] leading-snug">
            <div className="font-semibold text-signal">{area ? 'Simulasi' : 'Animasi penimbangan'}{simOn ? '' : ' (jeda)'} · langkah {Math.min(simState.step + 1, simState.n)}/{simState.n}</div>
            <div className="text-paper">{simState.label}</div>
            <div className="mt-0.5 hidden text-steel-faint sm:block">{area ? 'Hanya tampilan: data stok tidak diubah.' : 'Contoh alur, stok tidak ikut berubah.'}</div>
          </div>
        )}
        </div>
        <div className="absolute bottom-2 left-2 z-10 flex flex-wrap gap-x-3 gap-y-1 rounded-[3px] border border-white/[0.09] bg-iron-950/85 px-2.5 py-1.5 text-[11px] text-steel-dim">
          <span><i className="mr-1 inline-block h-2 w-2 bg-success" />Stok sekarang</span>
          {showPlan && <span><i className="mr-1 inline-block h-2 w-2 bg-orange-500/45" />Rencana bon</span>}
          <span><i className="mr-1 inline-block h-0 w-3 border-t border-danger align-middle" />Batas minimum</span>
        </div>
        <div className="absolute bottom-2 right-2 z-10 hidden rounded-[3px] bg-iron-950/70 px-2 py-1 text-[11px] text-steel-faint 2xl:block">
          Drag: putar · Scroll: zoom · Klik kanan: geser · Klik kompartemen: detail · Kamera otomatis lanjut setelah 12 dtk
        </div>
      </div>

      <ul className={`flex ${area ? 'max-h-[640px]' : 'max-h-[500px]'} flex-col gap-1 overflow-auto`}>
        {shown.map(l => {
          const v = lv[l.material];
          const ci = IDX[l.material];
          const c = ITEMS[ci];
          const on = sel === l.material;
          const pct = x => `${frac(x, v) * 100}%`;
          return (
            <li key={l.material}>
              <button
                type="button"
                onClick={() => choose(l.material)}
                className={`flex w-full items-start gap-2.5 rounded-[4px] border p-2 text-left transition-colors ${on ? 'border-signal/60 bg-iron-800' : 'border-transparent hover:bg-white/[0.04]'}`}
              >
                <MaterialIcon material={l.material} fallback={c && img(c.id)} viewable={false} className="h-10 w-10 rounded-[3px]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[12px] font-semibold text-paper">{l.material}</span>
                    <small className="shrink-0 text-[11px] tabular-nums text-steel-dim">{fmtNum(v.solid)} / {fmtNum(v.cap)} kg</small>
                  </div>
                  <div className="meter relative mt-1.5">
                    {showPlan && <i className="absolute inset-y-0 left-0 bg-orange-500/45" style={{ width: pct(v.planTop) }} />}
                    <i className="absolute inset-y-0 left-0 bg-success transition-[width] duration-700" style={{ width: pct(v.solid) }} />
                    {v.min > 0 && <i className="absolute inset-y-0 w-px bg-danger" style={{ left: pct(v.min) }} />}
                  </div>
                  {showPlan && v.bon > 0 && <div className="mt-0.5 text-[10px] tabular-nums text-orange-400">+{fmtNum(v.bon)} kg bon</div>}
                  {v.low && (
                    <div className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-danger">
                      {mode === 'pre' ? 'di bawah minimum' : 'setelah pemakaian di bawah minimum'}
                    </div>
                  )}
                  {on && (
                    <p className="mt-1.5 text-[11px] leading-snug text-steel-dim">
                      {c ? <><span className="text-steel">{c.cat} · {area && c.id === 'carbon' ? 'Tumpukan 100 karung di seberang hopper silicon' : area && c.id === 'fesi' ? '2 jumbo bag di kiri hopper Silicon FC' : where(ci)}.</span> {c.desc}</> : 'Tidak ada kompartemen untuk material ini di meja inokulasi.'}
                    </p>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
