// =============================================================
//  초기화 & 메인 루프 & 카메라 & 키 입력
// =============================================================
'use strict';
let lastT = 0, saveT = 0, facT = 0, achT = 0, hudT = 0, labT = 1;

function init() {
  loadGame();
  const hi = S.settings.quality !== 'low';
  const renderer = new THREE.WebGLRenderer({ antialias: hi, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, hi ? 1.75 : 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = hi;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('game').appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd0f5);
  scene.fog = new THREE.Fog(0x9fd0f5, 260, hi ? 1500 : 900);
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.4, 3200);
  GAME.renderer = renderer; GAME.scene = scene; GAME.camera = camera;
  const hemi = new THREE.HemisphereLight(0xdfefff, 0x6a6458, 0.7); scene.add(hemi); GAME.hemi = hemi;
  const sun = new THREE.DirectionalLight(0xfff6e8, 0.9);
  sun.castShadow = hi;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 10; sc.far = 900;
  sun.shadow.bias = -0.0008;
  scene.add(sun); scene.add(sun.target); GAME.sun = sun;

  setProgress(30, '잠실 도시를 짓는 중...');
  buildWorld(scene, hi ? 'high' : 'low');
  buildSpeedCams(scene);
  buildShowroom(scene);
  setProgress(70, '차량과 시민을 배치하는 중...');
  initTraffic(scene, hi ? 125 : 65);
  initPeds(scene, hi ? 520 : 280);
  spawnAmbientPeds(hi ? 250 : 130, hi ? 130 : 70, hi ? 70 : 35);
  // 도보 캐릭터
  GAME.walker = { x: 0, z: 0, h: 0, v: 0, mesh: makePersonMesh(0x1f5fc6, 0x2b2f3a) };
  GAME.walker.mesh.visible = false; scene.add(GAME.walker.mesh);
  // 시작 위치: 롯데월드타워 앞 올림픽로
  const e = edgeBetween('D4', 'E4'), di = dirInfo(e, 'D4');
  const p = lanePoint(di, di.s0 + 25, 2);
  spawnOwnCar(p.x, p.z, Math.atan2(di.dx, -di.dz));
  UI.init();
  AUDIO.setVolume(S.settings.vol);
  tickFactory();
  window.addEventListener('resize', onResize);
  bindKeys();
  setProgress(100, '준비 완료!');
  document.getElementById('start').disabled = false;
  document.getElementById('start').textContent = S.stats.missions || S.money !== 3000000 ? '이어서 하기' : '게임 시작';
  requestAnimationFrame(loop);
}
function setProgress(p, t) { const b = document.getElementById('loadbar'); if (b) b.style.width = p + '%'; const l = document.getElementById('loadtxt'); if (l) l.textContent = t; }

function buildShowroom(scene) {
  CARS.slice(1).forEach((c, i) => {
    const m = makeCarMesh(c.style, c.L, c.W, c.H, c.color);
    const x = -960 + i * 24, z = 58;
    m.position.set(x, 0.05, z); m.rotation.y = Math.PI; scene.add(m);
    addCollider(x - c.W / 2, z - c.L / 2, x + c.W / 2, z + c.L / 2, 'b');
  });
  ['green', 'blue', 'red', 'yellow', 'green', 'blue'].forEach((col, i) => {
    const m = makeBusMesh({ body: i === 3 ? 'artic' : i === 0 ? 'maeul' : 'city', color: col, num: ['송파05', '341', '1100', '순환08', '3217', '360'][i], sub: '차고지' });
    const x = 740 + i * 22, z = 575;
    m.position.set(x, 0.03, z); scene.add(m);
    const L = m.userData.dims.L;
    addCollider(x - 1.3, z - L / 2, x + 1.3, z + L / 2, 'b');
  });
}
function onResize() {
  GAME.camera.aspect = window.innerWidth / window.innerHeight; GAME.camera.updateProjectionMatrix();
  GAME.renderer.setSize(window.innerWidth, window.innerHeight);
}

// ---------------- 키 ----------------
function bindKeys() {
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!INPUT.keys[e.code]) onKeyAction(e.code);
    INPUT.keys[e.code] = true;
    AUDIO.init();
  });
  window.addEventListener('keyup', (e) => { INPUT.keys[e.code] = false; });
  window.addEventListener('blur', () => { INPUT.keys = {}; });
  // 마우스 드래그로 카메라 회전
  const cv = GAME.renderer.domElement;
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') drag = { x: e.clientX, yaw: GAME.camYaw }; });
  window.addEventListener('pointermove', (e) => { if (drag) GAME.camYaw = drag.yaw - (e.clientX - drag.x) * 0.008; });
  window.addEventListener('pointerup', () => { drag = null; GAME.camDragRelease = true; });
}
function onKeyAction(code) {
  if (GAME.paused) return;
  if (code === 'Escape') { if (GAME.menu) UI.closeAll(); else if (GAME.sky) exitSky(); else UI.openSettings(); return; }
  if (GAME.menu) { if (code === 'KeyM' || code === 'KeyB') UI.closeAll(); return; }
  if (GAME.sky) { if (code === 'KeyE' || code === 'KeyF') exitSky(); return; }
  switch (code) {
    case 'KeyE': interact(); break;
    case 'KeyF': if (GAME.walking) enterVehicle(); else exitVehicle(); break;
    case 'KeyH': if (!GAME.walking) { AUDIO.horn(GAME.player.kind === 'bus'); const P = GAME.player; scarePeds(P.x + Math.sin(P.h) * 8, P.z - Math.cos(P.h) * 8, 14); } break;
    case 'KeyC': cycleCam(); break;
    case 'KeyM': UI.openMap(); break;
    case 'KeyT': GAME.taxi ? endTaxi() : startTaxi(); break;
    case 'KeyB': UI.openRoutes(); break;
  }
}
function cycleCam() { GAME.camMode = (GAME.camMode + 1) % 4; UI.toast(['기본 카메라', '먼 카메라', '운전석 시점', '위에서 보기'][GAME.camMode], 'info'); }

// ---------------- 카메라 ----------------
const _ct = new THREE.Vector3(), _cl = new THREE.Vector3();
function updateCamera(dt) {
  const cam = GAME.camera;
  if (GAME.paused) { // 타이틀: 롯데타워 주변 선회
    const a = GAME.time * 0.06;
    cam.position.set(170 + Math.cos(a) * 330, 140 + Math.sin(a * 0.7) * 30, 62 + Math.sin(a) * 330);
    cam.lookAt(170, 110, 62); return;
  }
  if (GAME.sky) {
    GAME.sky.t += dt * 0.07;
    const a = GAME.sky.t;
    cam.position.set(170 + Math.cos(a) * 11, 266, 62 + Math.sin(a) * 11);
    cam.lookAt(170 + Math.cos(a) * 300, 150, 62 + Math.sin(a) * 300);
    return;
  }
  if (!GAME.camDragging && GAME.camDragRelease) GAME.camYaw *= Math.pow(0.02, dt);
  const walking = GAME.walking;
  const T = walking ? GAME.walker : GAME.player;
  const h = T.h + GAME.camYaw;
  const fx = Math.sin(h), fz = -Math.cos(h);
  let dist, ht, look = 1.6, k = 1 - Math.exp(-dt * 7);
  const L = walking ? 1 : T.L;
  if (walking) { dist = 5; ht = 2.4; look = 1.5; }
  else if (GAME.camMode === 0) { dist = L * 0.95 + 5.5; ht = 2.4 + L * 0.2; }
  else if (GAME.camMode === 1) { dist = L * 1.6 + 12; ht = 6 + L * 0.35; }
  else if (GAME.camMode === 2) {
    const P = GAME.player;
    const fwd = P.kind === 'bus' ? P.L * 0.42 : P.L * 0.05;
    cam.position.set(P.x + Math.sin(P.h) * fwd - Math.cos(P.h) * (P.kind === 'bus' ? 0.6 : 0.35), P.kind === 'bus' ? 2.5 : 1.2, P.z - Math.cos(P.h) * fwd - Math.sin(P.h) * (P.kind === 'bus' ? 0.6 : 0.35));
    _cl.set(P.x + Math.sin(h) * 30, P.kind === 'bus' ? 1.8 : 1.0, P.z - Math.cos(h) * 30);
    cam.lookAt(_cl); applyShake(dt); return;
  } else { dist = 6; ht = 55 + L * 2; k = 1 - Math.exp(-dt * 4); }
  _ct.set(T.x - fx * dist, ht, T.z - fz * dist);
  // 건물 안으로 카메라가 들어가지 않게 (간단히 거리 축소)
  if (GAME.camMode !== 3) {
    for (const b of queryColliders(_ct.x, _ct.z, 2)) {
      if (_ct.x > b.x0 && _ct.x < b.x1 && _ct.z > b.z0 && _ct.z < b.z1) { _ct.set(T.x - fx * dist * 0.45, ht + 2, T.z - fz * dist * 0.45); break; }
    }
  }
  cam.position.lerp(_ct, k);
  _cl.set(T.x + fx * (walking ? 2 : 6), look, T.z + fz * (walking ? 2 : 6));
  cam.lookAt(_cl);
  applyShake(dt);
}
function applyShake(dt) {
  if (UI.shakeT > 0) {
    UI.shakeT -= dt; const a = UI.shakeA * 0.5;
    GAME.camera.position.x += (Math.random() - 0.5) * a; GAME.camera.position.y += (Math.random() - 0.5) * a;
  }
}

// ---------------- 루프 ----------------
const ZERO_IN = { thr: 0, brk: 0.3, steer: 0, hand: false };
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (now - (lastT || now)) / 1000)); lastT = now;
  GAME.time += dt;
  readInput();
  if (!GAME.paused) {
    const P = GAME.player;
    const frozen = GAME.menu || GAME.sky;
    if (GAME.walking) { if (!frozen) updateWalker(dt); P.update(dt, ZERO_IN); }
    else {
      const inp = frozen ? ZERO_IN : INPUT;
      inp.doorWarn = false;
      const ox = P.x, oz = P.z;
      P.update(dt, inp);
      collidePlayer(P);
      const moved = Math.hypot(P.x - ox, P.z - oz);
      S.stats.dist += moved;
      if (GAME.taxi && GAME.taxi.state === 'ride') GAME.taxi.dist += moved;
      if (inp.doorWarn && !GAME._dw) { UI.toast('문이 열려 있어요! E로 문을 닫으세요', 'bad'); GAME._dw = 3; }
    }
    if (GAME._dw) GAME._dw = Math.max(0, GAME._dw - dt);
    updateSignals(dt);
    updateTraffic(dt);
    updatePeds(dt, GAME.time);
    updateMission(dt);
    checkEnforcement(dt);
    updateGPS(dt);
    AUDIO.engine(GAME.walking ? 0 : P.v, GAME.walking || frozen ? 0 : INPUT.thr, P.spec && (P.spec.engine === 'ev' || P.spec.engine === 'h2') ? 'ev' : P.kind, !GAME.walking);
    facT += dt; if (facT > 1) { facT = 0; tickFactory(); if (GAME.menu && UI.tab.fac === 'line' && document.querySelector('.qrow')) UI.openFactory('line'); }
    tickMarket(dt);
    achT += dt; if (achT > 2) { achT = 0; checkAch(); }
    saveT += dt; if (saveT > 15) { saveT = 0; saveGame(); }
    hudT += dt; if (hudT > 0.1) { UI.updateHUD(hudT); hudT = 0; }
    UI.drawMinimap();
    // 정류장 하이라이트
    for (const id in MAP.stops) { const st = MAP.stops[id]; st.label.visible = Math.hypot(st.info.sx - P.x, st.info.sz - P.z) < 160; }
    const cs = GAME.mission && curStop();
    if (cs) {
      if (!GAME.stopRing) { GAME.stopRing = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 3, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false })); GAME.scene.add(GAME.stopRing); }
      GAME.stopRing.visible = true; GAME.stopRing.position.set(cs.info.x, 1.5, cs.info.z);
      GAME.stopRing.scale.set(1 + Math.sin(GAME.time * 4) * 0.08, 1, 1 + Math.sin(GAME.time * 4) * 0.08);
    } else if (GAME.stopRing) GAME.stopRing.visible = false;
    for (const ip of WORLD.interact) ip.ring.rotation.y += dt;
    labT += dt;
    if (labT > 0.5) {
      labT = 0;
      const me = GAME.walking ? GAME.walker : P;
      for (const l of WORLD.labels) { if (!l.userData.wp) { l.userData.wp = new THREE.Vector3(); l.getWorldPosition(l.userData.wp); } const w = l.userData.wp; l.visible = Math.hypot(w.x - me.x, w.z - me.z) < (l.userData.far || 900); }
      for (const ip of WORLD.interact) ip.lab.visible = Math.hypot(ip.x - me.x, ip.z - me.z) < 400;
    }
  }
  updateDayNight(GAME.paused ? 0 : dt);
  updateCamera(dt);
  GAME.renderer.render(GAME.scene, GAME.camera);
  UI.renderPreview(dt);
}

function startGame() {
  AUDIO.init();
  document.getElementById('title').classList.add('hide');
  document.body.classList.remove('intro');
  GAME.paused = false;
  if (!S.stats.missions && !S.ach.first) setTimeout(() => UI.toast(document.body.classList.contains('touch') ? '[버스 노선] 버튼으로 첫 버스 운행을 시작해 보세요!' : 'B 키 또는 [버스 노선] 버튼으로 첫 버스 운행을 시작해 보세요!', 'info'), 1200);
}
window.addEventListener('load', () => {
  document.getElementById('start').onclick = startGame;
  if (typeof THREE === 'undefined') { document.getElementById('loadtxt').textContent = '3D 엔진을 불러오지 못했어요. 새로고침 해주세요.'; return; }
  setTimeout(() => {
    try { init(); } catch (err) { console.error(err); document.getElementById('loadtxt').textContent = '오류: ' + err.message; }
  }, 30);
});
