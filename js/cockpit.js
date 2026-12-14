// =============================================================
//  1인칭 운전석: 실내(대시보드·핸들·필러·천장) + 차종별 계기판
// =============================================================
'use strict';
const COCKPIT = { group: null, veh: null, eye: new THREE.Vector3(), wheel: null, cv: null, ctx: null, tex: null, icv: null, ictx: null, itex: null, style: '', t: 0, gT: 0, gx: 0 };
const COCKPIT_THEME = {
  starter: { dash: 0x4a4a48, trim: 0x9a9a96, roof: 0xcfcabd, door: 0x6a6a66, accent: 0x9aa0a6, cluster: 'basic', name: '아날로그 단일 계기판' },
  hatch:   { dash: 0x2c2f35, trim: 0x3a3e45, roof: 0x3a3d42, door: 0x30333a, accent: 0xd23a32, cluster: 'digital', name: '풀 디지털 계기판' },
  sedan:   { dash: 0x3b2f27, trim: 0x8b5a2b, roof: 0xd8cfbe, door: 0x4a3a2e, accent: 0xc9a36a, cluster: 'classic', name: '크롬 듀얼 아날로그' },
  suv:     { dash: 0x24272c, trim: 0x6a7078, roof: 0x55595f, door: 0x2e3238, accent: 0x7cc4ff, cluster: 'tft', name: '하이브리드 TFT 계기판' },
  coupe:   { dash: 0x151515, trim: 0x232323, roof: 0x1b1b1b, door: 0x1d1d1d, accent: 0xf2b705, cluster: 'sport', name: '레이싱 타코미터' },
  hyper:   { dash: 0x0e0f11, trim: 0x1b1d21, roof: 0x111111, door: 0x15171a, accent: 0x19e3c8, cluster: 'hyper', name: '하이퍼 HUD 계기판' },
  bus:     { dash: 0x3c4148, trim: 0x8a9098, roof: 0xe6e8ea, door: 0x50565e, accent: 0xf2b705, cluster: 'bus', name: '버스 운전석 계기판' },
};
function lamb(c) { return new THREE.MeshLambertMaterial({ color: c }); }
function beam(a, b, t, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(t, t, len), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.lookAt(b);
  return m;
}
function box(sx, sy, sz, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); return m; }

function buildCockpit(V) {
  if (COCKPIT.group && COCKPIT.group.parent) { const par = COCKPIT.group.parent; par.remove(COCKPIT.group); for (const ch of par.children) ch.visible = true; }
  const g = new THREE.Group();
  const isBus = V.kind === 'bus';
  const key = isBus ? 'bus' : V.def.id;
  const T = COCKPIT_THEME[key] || COCKPIT_THEME.starter;
  COCKPIT.theme = T; COCKPIT.style = T.cluster; COCKPIT.veh = V;
  const dashM = lamb(T.dash), trimM = lamb(T.trim), roofM = new THREE.MeshLambertMaterial({ color: T.roof, side: THREE.DoubleSide }), doorM = lamb(T.door);
  const accM = new THREE.MeshBasicMaterial({ color: T.accent });
  // 계기판 캔버스
  if (!COCKPIT.cv) {
    COCKPIT.cv = document.createElement('canvas'); COCKPIT.cv.width = 640; COCKPIT.cv.height = 250;
    COCKPIT.ctx = COCKPIT.cv.getContext('2d'); COCKPIT.tex = new THREE.CanvasTexture(COCKPIT.cv);
    COCKPIT.icv = document.createElement('canvas'); COCKPIT.icv.width = 320; COCKPIT.icv.height = 200;
    COCKPIT.ictx = COCKPIT.icv.getContext('2d'); COCKPIT.itex = new THREE.CanvasTexture(COCKPIT.icv);
  }
  const clusterMat = new THREE.MeshBasicMaterial({ map: COCKPIT.tex });
  const infoMat = new THREE.MeshBasicMaterial({ map: COCKPIT.itex });
  const wheel = new THREE.Group(), wheelSpin = new THREE.Group(); wheel.add(wheelSpin);
  let eye, ex;
  if (!isBus) {
    const { L, W, H } = V.mesh.userData.dims;
    const pr = carProfile(V.def.style, L, H);
    const zws = -pr.ws, zrf = -pr.rf, zrr = -pr.rr;
    ex = -W * 0.22;
    const eyeY = H - (V.def.style === 'hyper' ? 0.3 : V.def.style === 'coupe' ? 0.33 : 0.37);
    const eyeZ = zrf + 0.62;
    eye = new THREE.Vector3(ex, eyeY, eyeZ);
    const dTop = pr.hood + 0.12, dBack = eyeZ - 0.52;
    const dDepth = dBack - zws;
    // 대시보드
    g.add(box(W * 0.9, 0.42, dDepth, dashM, 0, dTop - 0.21, zws + dDepth / 2));
    g.add(box(W * 0.9, 0.035, 0.04, trimM, 0, dTop - 0.2, dBack + 0.02)); // 장식 띠
    g.add(box(W * 0.9, 0.012, 0.012, accM, 0, dTop - 0.17, dBack + 0.04));
    // 계기판 후드(비너클)
    g.add(box(0.58, 0.04, 0.26, dashM, ex, dTop + 0.13, dBack - 0.06));
    for (const sx of [-1, 1]) g.add(box(0.03, 0.15, 0.24, dashM, ex + sx * 0.28, dTop + 0.05, dBack - 0.06));
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.195), clusterMat);
    cl.position.set(ex, dTop + 0.0, dBack + 0.03); cl.rotation.x = 0.08; g.add(cl);
    // 센터 스크린
    const inf = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.17), infoMat);
    inf.position.set(0.04, dTop - 0.1, dBack + 0.012); inf.rotation.x = -0.15; g.add(inf);
    // 송풍구
    for (const x of [-W * 0.38, -0.13, 0.21, W * 0.36]) g.add(box(0.12, 0.05, 0.02, lamb(0x111214), x, dTop - 0.24, dBack + 0.012));
    // 센터 콘솔 + 기어
    g.add(box(0.26, 0.5, 0.7, dashM, 0.04, dTop - 0.67, dBack + 0.3));
    g.add(box(0.04, 0.12, 0.04, trimM, 0.04, dTop - 0.38, dBack + 0.4));
    g.add(box(0.07, 0.06, 0.07, accM, 0.04, dTop - 0.31, dBack + 0.4));
    // A필러, 천장, 문
    for (const sx of [-1, 1]) {
      g.add(beam(new THREE.Vector3(sx * W * 0.41, pr.hood + 0.04, zws + 0.04), new THREE.Vector3(sx * W * 0.39, H - 0.05, zrf + 0.02), 0.075, trimM));
      const door = box(0.05, 0.42, (zrr - zws) + 0.3, doorM, sx * W * 0.435, pr.hood - 0.15, (zws + zrr) / 2 + 0.25); g.add(door);
      g.add(box(0.09, 0.04, 0.45, trimM, sx * W * 0.41, pr.hood - 0.08, eyeZ + 0.05));
      g.add(box(0.012, 0.012, (zrr - zws) * 0.7, accM, sx * W * 0.41, pr.hood + 0.04, (zws + zrr) / 2 + 0.2));
    }
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.84, Math.abs(zrr - zrf) + 0.2), roofM);
    roof.rotation.x = Math.PI / 2; roof.position.set(0, H - 0.075, (zrf + zrr) / 2); g.add(roof);
    g.add(box(W * 0.84, 0.06, 0.08, trimM, 0, H - 0.09, zrf + 0.03));
    // 보닛(1인칭에서는 외부 차체를 숨기므로 별도로 그린다) + 바닥
    const paint = new THREE.MeshPhongMaterial({ color: V.mesh.userData.color !== undefined ? V.mesh.userData.color : 0x888888, shininess: 80, specular: 0x666666 });
    const hoodLen = zws - (-L / 2 + 0.15);
    const hood = box(W * 0.94, 0.08, hoodLen, paint, 0, pr.hood - 0.06, -L / 2 + 0.15 + hoodLen / 2); hood.rotation.x = 0.035; g.add(hood);
    g.add(box(W * 0.98, 0.05, 0.12, paint, 0, pr.hood - 0.03, zws - 0.04)); // 카울
    for (const sx of [-1, 1]) g.add(box(0.06, 0.1, (zrr - zws) + 0.4, paint, sx * W * 0.47, pr.hood - 0.02, (zws + zrr) / 2 + 0.2)); // 벨트라인
    g.add(box(W * 0.9, 0.04, (zrr - zws) + 0.6, lamb(0x1a1b1d), 0, 0.28, (zws + zrr) / 2 + 0.3));
    // 룸미러
    g.add(box(0.025, 0.08, 0.025, lamb(0x222222), 0.06, H - 0.13, zrf + 0.12));
    const mir = box(0.27, 0.075, 0.03, lamb(0x1d1f22), 0.06, H - 0.2, zrf + 0.12); g.add(mir);
    g.add(box(0.25, 0.06, 0.005, new THREE.MeshBasicMaterial({ color: 0x8fa4b8 }), 0.06, H - 0.2, zrf + 0.137));
    // 스포츠카: 시프트 라이트
    if (T.cluster === 'sport' || T.cluster === 'hyper') g.add(box(0.5, 0.02, 0.02, accM, ex, dTop + 0.075, dBack + 0.06));
    // 핸들
    const R = V.def.style === 'hyper' ? 0.17 : 0.19;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.024, 8, 28, V.def.style === 'hyper' ? Math.PI * 1.55 : Math.PI * 2), lamb(0x1a1a1a));
    if (V.def.style === 'hyper') rim.rotation.z = -Math.PI * 0.275;
    wheelSpin.add(rim);
    wheelSpin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14).rotateX(Math.PI / 2), lamb(0x222222)));
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.03, 14), accM); logo.position.z = 0.027; wheelSpin.add(logo);
    for (const a of [0, Math.PI, -Math.PI / 2]) { const sp = box(R, 0.03, 0.02, lamb(0x2a2a2a), Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0); sp.rotation.z = a; wheelSpin.add(sp); }
    if (T.cluster === 'sport' || T.cluster === 'hyper') { const mark = box(0.02, 0.035, 0.03, accM, 0, R, 0); wheelSpin.add(mark); }
    wheel.position.set(ex, dTop - 0.33, dBack + 0.2); wheel.rotation.x = -0.38;
    g.add(wheel);
    g.add(beam(new THREE.Vector3(ex, dTop - 0.34, dBack - 0.05), new THREE.Vector3(ex, dTop - 0.33, dBack + 0.18), 0.06, lamb(0x222222)));
  } else {
    const { L, W, H } = V.mesh.userData.dims;
    const body = BUS_BODIES.find(b => b.id === V.spec.body);
    const by = body.low ? 0.25 : 0.4;
    const zf = -L / 2;
    ex = -W / 2 + 0.72;
    eye = new THREE.Vector3(ex, by + 1.62, zf + 1.7);
    const dTop = by + 1.22;
    g.add(box(W * 0.62, 0.6, 0.95, dashM, -W * 0.18, dTop - 0.3, zf + 0.55));
    g.add(box(W * 0.95, 0.06, 0.6, dashM, 0, by + 1.1, zf + 0.35));
    g.add(box(W * 0.95, 0.3, 0.35, dashM, 0, by + 0.75, zf + 0.3));
    g.add(box(0.64, 0.04, 0.3, dashM, ex, dTop + 0.24, zf + 0.92));
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.226), clusterMat); cl.position.set(ex, dTop + 0.1, zf + 1.04); cl.rotation.x = -0.2; g.add(cl);
    const inf = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), infoMat); inf.position.set(ex + 0.55, dTop - 0.06, zf + 1.03); inf.rotation.x = -0.35; inf.rotation.y = -0.35; g.add(inf);
    // 문 스위치
    for (let i = 0; i < 4; i++) g.add(box(0.06, 0.02, 0.06, lamb([0x2e9e4f, 0xd8312f, 0xf2b705, 0x1f5fc6][i]), ex - 0.26 + i * 0.09, dTop + 0.005, zf + 0.75));
    // 교통카드 단말기
    const tc = box(0.2, 0.3, 0.12, lamb(0x2a3038), W / 2 - 0.55, by + 1.05, zf + 1.5); g.add(tc);
    g.add(box(0.16, 0.1, 0.005, new THREE.MeshBasicMaterial({ color: 0x29d07a }), W / 2 - 0.55, by + 1.12, zf + 1.43));
    // 기둥, 천장, 손잡이
    const pm = trimM, yel = lamb(0xf2b705);
    for (const sx of [-1, 1]) g.add(box(0.12, H - by - 0.9, 0.12, pm, sx * (W / 2 - 0.08), (by + 0.8 + H - 0.15) / 2, zf + 0.08));
    for (let z = zf + 2.2; z < zf + 6; z += 1.3) g.add(box(0.08, H - by - 1.3, 0.08, pm, -W / 2 + 0.06, by + 1.1 + (H - by - 1.3) / 2 - 0.05, z));
    g.add(box(0.05, H - by - 0.5, 0.05, yel, W / 2 - 0.35, (by + H) / 2, zf + 1.2));
    g.add(box(0.05, H - by - 0.5, 0.05, yel, W / 2 - 0.6, (by + H) / 2, zf + 2.6));
    g.add(box(W - 0.2, 0.04, 0.04, yel, 0, H - 0.45, zf + 2.8));
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, 4), roofM); roof.rotation.x = Math.PI / 2; roof.position.set(0, H - 0.18, zf + 2); g.add(roof);
    g.add(box(W - 0.1, 0.25, 0.1, lamb(0x111111), 0, H - 0.4, zf + 0.12)); // 앞 행선지판 뒷면
    g.add(box(0.5, 0.1, 0.03, lamb(0x1d1f22), 0, H - 0.6, zf + 0.3));
    // 차체 옆벽·바닥 (1인칭 전용)
    const paintB = lamb(0xe9edf0);
    for (const sx of [-1, 1]) g.add(box(0.08, 1.0, 7, paintB, sx * (W / 2 - 0.05), by + 0.55, zf + 3.5));
    g.add(box(W - 0.1, 0.05, 7, lamb(0x3a3f45), 0, by + 0.05, zf + 3.5));
    // 운전석 칸막이
    g.add(box(0.05, 0.9, 1.0, new THREE.MeshLambertMaterial({ color: 0xa8d0e6, transparent: true, opacity: 0.35 }), ex + 0.45, by + 1.0, zf + 1.6));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.025, 8, 30), lamb(0x1a1a1a)); wheelSpin.add(rim);
    wheelSpin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14).rotateX(Math.PI / 2), lamb(0x222222)));
    for (const a of [Math.PI / 6, Math.PI * 5 / 6, -Math.PI / 2]) { const sp = box(0.25, 0.035, 0.02, lamb(0x2a2a2a), Math.cos(a) * 0.125, Math.sin(a) * 0.125, 0); sp.rotation.z = a; wheelSpin.add(sp); }
    wheel.position.set(ex, dTop - 0.18, zf + 1.3); wheel.rotation.x = -1.0;
    g.add(wheel);
  }
  COCKPIT.wheel = wheelSpin; COCKPIT.eye.copy(eye);
  g.visible = false;
  V.mesh.add(g);
  COCKPIT.group = g;
}

// ---------------- 계기판 그리기 ----------------
function gearRpm(V) {
  const sp = Math.abs(V.v);
  if (V.kind === 'bus') {
    const f = sp / V.vmax, gears = 4, gf = Math.min(gears - 0.001, f * gears * 1.05);
    const gear = V.v < -0.2 ? 'R' : sp < 0.2 ? 'N' : String(1 + Math.floor(gf));
    const rpm = sp < 0.2 ? 650 + INPUT.thr * 600 : 700 + (gf % 1) * 1700;
    return { gear, rpm, red: 2500 };
  }
  const f = sp / V.vmax, gears = 6, gf = Math.min(gears - 0.001, f * gears * 1.02);
  const gear = V.v < -0.2 ? 'R' : sp < 0.2 ? 'N' : String(1 + Math.floor(gf));
  const red = V.def.style === 'hyper' ? 9000 : V.def.style === 'coupe' ? 8000 : 6500;
  const idle = 850;
  const rpm = sp < 0.2 ? idle + INPUT.thr * 2600 : idle + 900 + (gf % 1) * (red - idle - 1200) + (gf < 1 ? 0 : 800);
  return { gear, rpm: Math.min(red + 200, rpm), red };
}
function dial(c, x, y, r, val, max, opts) {
  opts = opts || {};
  const a0 = opts.a0 !== undefined ? opts.a0 : Math.PI * 0.75, a1 = opts.a1 !== undefined ? opts.a1 : Math.PI * 2.25;
  c.save(); c.translate(x, y);
  if (opts.face) { c.fillStyle = opts.face; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); }
  if (opts.ring) { c.strokeStyle = opts.ring; c.lineWidth = opts.ringW || 5; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
  if (opts.redFrom) { c.strokeStyle = opts.redCol || '#e5484d'; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, r - 9, a0 + (a1 - a0) * opts.redFrom / max, a1); c.stroke(); }
  const n = opts.ticks || 10, sub = opts.sub || 2;
  c.strokeStyle = opts.tick || '#fff'; c.fillStyle = opts.tick || '#fff';
  c.font = `${opts.fw || 700} ${opts.fs || 15}px 'Noto Sans KR', sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 0; i <= n * sub; i++) {
    const a = a0 + (a1 - a0) * i / (n * sub), big = i % sub === 0;
    c.lineWidth = big ? 3 : 1.5;
    c.beginPath(); c.moveTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4)); c.lineTo(Math.cos(a) * (r - (big ? 16 : 10)), Math.sin(a) * (r - (big ? 16 : 10))); c.stroke();
    if (big && opts.labels !== false) c.fillText(String(Math.round(max * i / (n * sub) / (opts.div || 1))), Math.cos(a) * (r - 30), Math.sin(a) * (r - 30));
  }
  const a = a0 + (a1 - a0) * clamp(val / max, 0, 1.02);
  c.strokeStyle = opts.needle || '#ff4a3d'; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-Math.cos(a) * 12, -Math.sin(a) * 12); c.lineTo(Math.cos(a) * (r - 12), Math.sin(a) * (r - 12)); c.stroke();
  c.fillStyle = opts.hub || '#222'; c.beginPath(); c.arc(0, 0, 9, 0, 7); c.fill();
  if (opts.label) { c.fillStyle = opts.tick || '#fff'; c.font = "500 12px 'Noto Sans KR', sans-serif"; c.fillText(opts.label, 0, r * 0.45); }
  c.restore();
}
function telltales(c, x, y, col) {
  const P = GAME.player;
  const items = [['P', INPUT.hand, '#e5484d'], ['◐', GAME.night > 0.4, '#3ddc84'], ['⚠', GAME.mission && GAME.mission.comfort < 40, '#f2b705']];
  if (P.kind === 'bus') items.push(['문', P.doorOpen > 0.05, '#f2b705']);
  c.font = "700 15px 'Noto Sans KR', sans-serif"; c.textAlign = 'center';
  items.forEach((it, i) => { c.fillStyle = it[1] ? it[2] : (col || 'rgba(255,255,255,0.12)'); c.fillText(it[0], x + i * 24, y); });
}
function clockStr() { const h = Math.floor(S.clock), m = Math.floor((S.clock % 1) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
function drawCluster() {
  const c = COCKPIT.ctx, W = 640, H = 250, P = GAME.player, st = COCKPIT.style;
  const kmh = P.kmh(), gr = gearRpm(P), night = GAME.night > 0.4;
  const odo = (S.stats.dist / 1000).toFixed(1);
  const road = (typeof roadNameAt === 'function' && roadNameAt(P.x, P.z)) || '잠실';
  c.save();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (st === 'basic') { // 경차: 큰 속도계 하나
    c.fillStyle = '#121212'; c.fillRect(0, 0, W, H);
    dial(c, W / 2, 132, 112, kmh, 160, { face: '#1a1a1a', ring: '#8a8f98', ticks: 8, sub: 4, tick: night ? '#ffb347' : '#f2f2f2', needle: '#ff7a1a', label: 'km/h' });
    // 연료
    dial(c, 95, 150, 58, 0.62, 1, { ticks: 2, sub: 2, labels: false, tick: '#ccc', needle: '#ff7a1a', label: 'E      F' });
    c.fillStyle = '#9ee39e'; c.fillRect(470, 120, 130, 40); c.fillStyle = '#1b2a1b'; c.font = "700 20px monospace"; c.fillText(odo + ' km', 535, 141);
    c.fillStyle = '#9ee39e'; c.font = "700 26px 'Noto Sans KR', sans-serif"; c.fillText(gr.gear, 535, 195);
    telltales(c, 470, 40);
  } else if (st === 'classic') { // 세단: 크롬 듀얼 아날로그
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#16120f'); g.addColorStop(1, '#0a0807'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const tk = night ? '#ffc070' : '#f5f1e8';
    dial(c, 150, 128, 108, gr.rpm, 8000, { face: '#0e0c0b', ring: '#c9ccd1', ringW: 7, ticks: 8, sub: 2, div: 1000, tick: tk, needle: '#ff4a3d', redFrom: 6500, label: 'x1000 rpm' });
    dial(c, 490, 128, 108, kmh, 240, { face: '#0e0c0b', ring: '#c9ccd1', ringW: 7, ticks: 12, sub: 2, tick: tk, needle: '#ff4a3d', label: 'km/h', fs: 13 });
    c.fillStyle = '#05070a'; c.fillRect(268, 70, 104, 120);
    c.fillStyle = tk; c.font = "700 46px 'Noto Sans KR', sans-serif"; c.fillText(gr.gear, 320, 112);
    c.font = "500 13px 'Noto Sans KR', sans-serif"; c.fillText(clockStr(), 320, 150); c.fillText(odo + ' km', 320, 172);
    telltales(c, 285, 30);
  } else if (st === 'digital') { // 해치백: 풀 디지털
    c.fillStyle = '#05080e'; c.fillRect(0, 0, W, H);
    const seg = 30, f = gr.rpm / 7000;
    for (let i = 0; i < seg; i++) {
      const a = Math.PI * 1.1 + i / seg * Math.PI * 0.8;
      const on = i / seg < f;
      c.strokeStyle = on ? (i / seg > 0.85 ? '#ff3b5c' : i / seg > 0.7 ? '#ffb21a' : '#28a8ff') : 'rgba(40,168,255,0.12)';
      c.lineWidth = 16; c.beginPath(); c.arc(W / 2, 250, 210, a, a + Math.PI * 0.8 / seg * 0.75); c.stroke();
    }
    c.fillStyle = '#fff'; c.font = "400 96px 'Black Han Sans', sans-serif"; c.fillText(Math.round(kmh), W / 2, 150);
    c.font = "500 16px 'Noto Sans KR', sans-serif"; c.fillStyle = '#7fb9e6'; c.fillText('km/h', W / 2, 205);
    c.fillStyle = '#28a8ff'; c.font = "700 44px 'Noto Sans KR', sans-serif"; c.fillText(gr.gear, 85, 130);
    c.font = "500 15px 'Noto Sans KR', sans-serif"; c.fillStyle = '#cfe6ff'; c.fillText(road, 555, 110); c.fillText(clockStr(), 555, 140); c.fillText('ODO ' + odo, 555, 170);
    c.fillStyle = '#d23a32'; c.fillRect(0, H - 6, W, 6);
    telltales(c, 60, 30);
  } else if (st === 'tft') { // SUV: 아날로그 + 중앙 TFT
    c.fillStyle = '#0c0f14'; c.fillRect(0, 0, W, H);
    dial(c, 120, 128, 100, kmh, 220, { face: '#11161d', ring: '#5d6a7a', ticks: 11, sub: 2, tick: '#e8f1ff', needle: '#7cc4ff', label: 'km/h', fs: 13 });
    dial(c, 520, 128, 100, gr.rpm, 7000, { face: '#11161d', ring: '#5d6a7a', ticks: 7, sub: 2, div: 1000, tick: '#e8f1ff', needle: '#7cc4ff', redFrom: 6000, label: 'rpm' });
    const tx = 230, tw = 180;
    c.fillStyle = '#18324d'; c.fillRect(tx, 30, tw, 190);
    c.fillStyle = '#7cc4ff'; c.font = "700 14px 'Noto Sans KR', sans-serif"; c.fillText('AWD · ECO', tx + tw / 2, 50);
    c.fillStyle = '#fff'; c.font = "700 54px 'Noto Sans KR', sans-serif"; c.fillText(gr.gear, tx + tw / 2, 105);
    // GPS 화살표
    const gps = GAME.gps; let txt = road;
    if (gps && gps.path && gps.path.length > 1) {
      const q = gps.path[Math.min(2, gps.path.length - 1)];
      const ang = Math.atan2(q.x - P.x, -(q.z - P.z)) - P.h;
      c.save(); c.translate(tx + tw / 2, 160); c.rotate(ang); c.fillStyle = '#3ddc84'; c.beginPath(); c.moveTo(0, -22); c.lineTo(15, 10); c.lineTo(0, 2); c.lineTo(-15, 10); c.fill(); c.restore();
      txt = Math.round(gps.dist) + 'm';
    }
    c.fillStyle = '#cfe6ff'; c.font = "500 14px 'Noto Sans KR', sans-serif"; c.fillText(txt, tx + tw / 2, 205);
    telltales(c, 255, 240 - 8, 'rgba(255,255,255,0.08)');
  } else if (st === 'sport') { // 쿠페: 노란 타코미터
    c.fillStyle = '#0a0a0a'; c.fillRect(0, 0, W, H);
    // 시프트 라이트
    const f = gr.rpm / gr.red;
    for (let i = 0; i < 10; i++) {
      const on = f > 0.55 + i * 0.045, blink = f > 0.98 && Math.floor(GAME.time * 10) % 2;
      c.fillStyle = on ? (blink ? '#2b7bff' : i < 4 ? '#3ddc84' : i < 7 ? '#ffb21a' : '#ff3b5c') : '#1c1c1c';
      c.beginPath(); c.arc(W / 2 - 135 + i * 30, 16, 8, 0, 7); c.fill();
    }
    dial(c, W / 2, 140, 104, gr.rpm, 9000, { face: '#f2b705', ring: '#333', ringW: 6, ticks: 9, sub: 2, div: 1000, tick: '#111', needle: '#d8312f', hub: '#111', redFrom: 8000, redCol: '#d8312f' });
    c.fillStyle = '#111'; c.font = "700 30px 'Noto Sans KR', sans-serif"; c.fillText(Math.round(kmh), W / 2, 185);
    c.fillStyle = '#f2b705'; c.font = "400 78px 'Black Han Sans', sans-serif"; c.fillText(gr.gear, 120, 140);
    c.font = "700 13px 'Noto Sans KR', sans-serif"; c.fillStyle = '#aaa'; c.fillText('GEAR', 120, 200);
    // 보조 바
    const bar = (y, v, lab, col) => { c.fillStyle = '#222'; c.fillRect(455, y, 150, 12); c.fillStyle = col; c.fillRect(455, y, 150 * clamp(v, 0, 1), 12); c.fillStyle = '#bbb'; c.textAlign = 'left'; c.font = "500 12px 'Noto Sans KR', sans-serif"; c.fillText(lab, 455, y - 9); c.textAlign = 'center'; };
    bar(70, 0.55 + INPUT.thr * 0.4, '터보 부스트', '#f2b705'); bar(120, 0.62, '오일 온도', '#3ddc84'); bar(170, clamp(Math.abs(P.accel || 0) / 12, 0, 1), 'G 포스', '#ff3b5c');
    c.fillStyle = '#888'; c.font = "500 13px 'Noto Sans KR', sans-serif"; c.fillText('SPORT+ · ' + clockStr(), 530, 225);
  } else if (st === 'hyper') { // 하이퍼카
    c.fillStyle = '#020405'; c.fillRect(0, 0, W, H);
    const f = gr.rpm / gr.red;
    const gg = c.createLinearGradient(40, 0, 600, 0); gg.addColorStop(0, '#19e3c8'); gg.addColorStop(0.7, '#6a5cff'); gg.addColorStop(1, '#ff2d7a');
    c.fillStyle = '#0d1517'; c.fillRect(40, 22, 560, 22);
    c.fillStyle = gg; c.fillRect(40, 22, 560 * clamp(f, 0, 1), 22);
    for (let i = 1; i < 9; i++) { c.fillStyle = '#020405'; c.fillRect(40 + i * 560 / 9, 22, 3, 22); c.fillStyle = '#5ff'; c.font = "500 11px monospace"; c.fillText(i, 40 + i * 560 / 9, 56); }
    c.fillStyle = '#e9fffb'; c.font = "400 112px 'Black Han Sans', sans-serif"; c.fillText(Math.round(kmh), W / 2, 150);
    c.fillStyle = '#19e3c8'; c.font = "700 15px monospace"; c.fillText('KM/H', W / 2, 215);
    // 기어 육각형
    c.save(); c.translate(95, 140); c.strokeStyle = '#19e3c8'; c.lineWidth = 3; c.beginPath();
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 52, Math.sin(a) * 52); } c.closePath(); c.stroke();
    c.fillStyle = '#fff'; c.font = "400 62px 'Black Han Sans', sans-serif"; c.fillText(gr.gear, 0, 4); c.restore();
    // G미터
    COCKPIT.gx = lerp(COCKPIT.gx, clamp(P.v * (P.steer || 0) * 0.12, -1, 1), 0.2);
    COCKPIT.gT = lerp(COCKPIT.gT, clamp(-(P.accel || 0) / 12, -1, 1), 0.2);
    c.save(); c.translate(545, 140); c.strokeStyle = '#1f3f44'; c.lineWidth = 2;
    for (const r of [20, 40]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
    c.beginPath(); c.moveTo(-48, 0); c.lineTo(48, 0); c.moveTo(0, -48); c.lineTo(0, 48); c.stroke();
    c.fillStyle = '#ff2d7a'; c.beginPath(); c.arc(COCKPIT.gx * 40, COCKPIT.gT * 40, 7, 0, 7); c.fill(); c.restore();
    c.fillStyle = '#19e3c8'; c.font = "700 13px monospace"; c.fillText('TRACK · ' + clockStr(), W / 2, 238);
  } else if (st === 'bus') { // 버스
    c.fillStyle = '#16191d'; c.fillRect(0, 0, W, H);
    dial(c, 110, 125, 100, kmh, 120, { face: '#0d0f11', ring: '#59606a', ticks: 12, sub: 2, tick: '#f0f0f0', needle: '#ff7a1a', label: 'km/h', fs: 13 });
    dial(c, 530, 125, 100, gr.rpm, 3000, { face: '#0d0f11', ring: '#59606a', ticks: 6, sub: 2, div: 100, tick: '#f0f0f0', needle: '#ff7a1a', redFrom: 2500, label: 'x100 rpm', fs: 13 });
    c.fillStyle = '#050505'; c.fillRect(220, 22, 200, 205);
    const m = GAME.mission;
    c.fillStyle = '#ffa31a'; c.font = "700 28px 'Noto Sans KR', sans-serif";
    c.fillText(m ? m.route.num : '회송', 320, 50);
    c.font = "500 14px 'Noto Sans KR', sans-serif"; c.fillStyle = '#ffd27a';
    const nx = m && curStop() ? curStop().name : '운행 대기';
    c.fillText('다음 ' + (nx.length > 11 ? nx.slice(0, 11) + '…' : nx), 320, 82);
    c.fillText(`승객 ${m ? m.onboard.length : 0} / ${P.cap || 0}`, 320, 110);
    // 문 상태
    const door = P.doorOpen > 0.05;
    ['앞문', '뒷문'].forEach((t, i) => { c.fillStyle = door ? '#3ddc84' : '#3a3a3a'; c.fillRect(238 + i * 86, 128, 78, 32); c.fillStyle = door ? '#062' : '#999'; c.font = "700 15px 'Noto Sans KR', sans-serif"; c.fillText(t + (door ? ' 열림' : ''), 277 + i * 86, 145); });
    c.fillStyle = '#ffd27a'; c.font = "700 30px 'Noto Sans KR', sans-serif"; c.fillText(gr.gear, 270, 195);
    c.font = "500 13px 'Noto Sans KR', sans-serif"; c.fillText(clockStr(), 370, 190);
    c.fillText('공기압 8.2bar', 370, 210);
    telltales(c, 40, 238);
  }
  c.restore();
  COCKPIT.tex.needsUpdate = true;
  // 센터 스크린: 미니맵 + 시계
  const ic = COCKPIT.ictx;
  ic.fillStyle = '#0b0f16'; ic.fillRect(0, 0, 320, 200);
  const mm = document.getElementById('minimap');
  if (mm) ic.drawImage(mm, 10, 10, 180, 180);
  ic.fillStyle = '#fff'; ic.font = "700 30px 'Noto Sans KR', sans-serif"; ic.textAlign = 'center'; ic.fillText(clockStr(), 255, 60);
  ic.font = "500 13px 'Noto Sans KR', sans-serif"; ic.fillStyle = '#9fb3c8'; ic.fillText(road, 255, 95);
  ic.fillText('FM 95.9', 255, 130);
  ic.fillStyle = '#' + new THREE.Color(COCKPIT.theme.accent).getHexString(); ic.fillRect(205, 150, 100, 4);
  ic.fillStyle = '#9fb3c8'; ic.fillText(COCKPIT.theme.name.slice(0, 9), 255, 175);
  COCKPIT.itex.needsUpdate = true;
}
function updateCockpit(dt) {
  const P = GAME.player;
  const on = GAME.camMode === 2 && !GAME.walking && !GAME.sky && !GAME.paused;
  if (!COCKPIT.group || COCKPIT.veh !== P) { if (P) buildCockpit(P); }
  COCKPIT.group.visible = on;
  for (const ch of P.mesh.children) if (ch !== COCKPIT.group) ch.visible = !on;
  document.body.classList.toggle('fp', on);
  if (!on) return;
  COCKPIT.wheel.rotation.z = -P.steer * (P.kind === 'bus' ? 9 : 6.5);
  COCKPIT.t += dt;
  if (COCKPIT.t > 1 / 30) { COCKPIT.t = 0; drawCluster(); }
}
