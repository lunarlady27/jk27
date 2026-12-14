// =============================================================
//  차량 모델 (자동차/버스/보행자 캐릭터) & 플레이어 차량 물리
//  모델은 -z 방향이 앞
// =============================================================
'use strict';
const VEH_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const LIGHT_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.15 });
const GLASS = 0x26313d, TIRE = 0x1b1b1b, CHROME = 0xb9c0c8;

// 차종별 형태 (L,W,H 비율)
const CAR_STYLES = {
  mini:  { cab: [0.62, 0.05], cabH: 0.48, low: 0.5 },
  hatch: { cab: [0.6, 0.12], cabH: 0.46, low: 0.5 },
  sedan: { cab: [0.48, 0.02], cabH: 0.42, low: 0.52 },
  suv:   { cab: [0.62, 0.1], cabH: 0.44, low: 0.56 },
  coupe: { cab: [0.4, 0.06], cabH: 0.4, low: 0.55 },
  hyper: { cab: [0.36, 0.02], cabH: 0.42, low: 0.6, wing: true },
  taxi:  { cab: [0.48, 0.02], cabH: 0.42, low: 0.52, taxi: true },
  van:   { cab: [0.82, 0.12], cabH: 0.55, low: 0.45 },
  truck: { cab: [0.25, -0.36], cabH: 0.55, low: 0.45, truck: true },
};
const _geoCache = {};
function carGeometry(style, L, W, H, color) {
  const key = [style, L, W, H, color].join('|');
  if (_geoCache[key]) return _geoCache[key];
  const S = CAR_STYLES[style] || CAR_STYLES.sedan;
  const B = new GeoBuilder(), Lt = new GeoBuilder();
  const wr = 0.34, baseY = 0.18;
  const lowH = H * S.low - baseY;
  // 바퀴
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(sx * (W / 2 - 0.12), 0.0, sz * (L / 2 - 0.75), 0.28, wr * 2, wr * 2, TIRE);
  if (S.truck) {
    B.box(0, baseY, -L / 2 + 0.9, W, lowH + H * 0.4, 1.8, color);
    B.box(0, baseY + lowH, -L / 2 + 0.9 - 0.2, W * 0.9, H * 0.3, 1.2, GLASS);
    B.box(0, baseY, 0.9, W * 1.02, H * 0.95, L - 1.9, 0xe9e9e9); // 짐칸
  } else {
    B.box(0, baseY, 0, W, lowH, L, color);
    const cl = L * S.cab[0], co = L * S.cab[1];
    const ch = H * S.cabH;
    B.box(0, baseY + lowH, co, W * 0.84, ch * 0.92, cl, GLASS);
    B.box(0, baseY + lowH + ch * 0.92, co, W * 0.82, ch * 0.08 + 0.02, cl * 0.92, color);
    // 범퍼
    B.box(0, baseY, -L / 2 - 0.04, W * 0.96, 0.28, 0.12, 0x2a2a2a);
    B.box(0, baseY, L / 2 + 0.04, W * 0.96, 0.28, 0.12, 0x2a2a2a);
    if (S.wing) B.box(0, baseY + lowH + 0.25, L / 2 - 0.3, W * 0.9, 0.08, 0.45, 0x111111);
    if (S.taxi) { B.box(0, baseY + lowH + ch, co, 0.7, 0.28, 0.3, 0xffffff); }
  }
  // 라이트
  for (const sx of [-1, 1]) {
    Lt.box(sx * (W / 2 - 0.3), baseY + lowH - 0.3, -L / 2 - 0.02, 0.38, 0.16, 0.06, 0xfff6d8);
    Lt.box(sx * (W / 2 - 0.25), baseY + lowH - 0.28, L / 2 + 0.02, 0.4, 0.14, 0.06, 0xe0222a);
  }
  const res = { body: B.build(), lights: Lt.build() };
  _geoCache[key] = res;
  return res;
}
function makeCarMesh(style, L, W, H, color) {
  const g = new THREE.Group();
  const geo = carGeometry(style, L, W, H, color);
  const body = new THREE.Mesh(geo.body, VEH_MAT); body.castShadow = true; g.add(body);
  g.add(new THREE.Mesh(geo.lights, LIGHT_MAT));
  g.userData.body = body;
  return g;
}

// ---- 버스 ----
function makeBusMesh(spec) {
  const body = BUS_BODIES.find(b => b.id === spec.body) || BUS_BODIES[1];
  const color = spec.colorHex !== undefined ? spec.colorHex : (BUS_COLORS.find(c => c.id === spec.color) || BUS_COLORS[0]).hex;
  const L = body.L, W = body.W, H = body.H;
  const g = new THREE.Group();
  const B = new GeoBuilder(), Lt = new GeoBuilder();
  const by = body.low ? 0.25 : 0.4;
  const wr = 0.5;
  // 바퀴
  const axles = body.artic ? [-L / 2 + 2.2, -0.6, L / 2 - 2.0] : [-L / 2 + (body.id === 'maeul' ? 1.5 : 2.3), L / 2 - 2.4];
  for (const az of axles) for (const sx of [-1, 1]) B.box(sx * (W / 2 - 0.2), 0, az, 0.38, wr * 2, wr * 2, TIRE);
  // 차체
  const lowerH = 0.95;
  B.box(0, by, 0, W, lowerH, L, 0xe9edf0); // 하단 (흰색)
  B.box(0, by + lowerH, 0, W, H - lowerH - by, L, color);
  B.box(0, by + 0.25, 0, W + 0.02, 0.22, L - 0.6, color); // 하단 띠
  // 창문 띠
  const winY = by + lowerH + 0.2, winH = body.double ? 1.0 : (H - by - lowerH - 0.55);
  B.box(0, winY, 0.3, W + 0.03, winH, L - 2.2, GLASS);
  if (body.double) B.box(0, winY + 1.55, 0, W + 0.03, 0.95, L - 1.2, GLASS);
  // 앞유리
  B.box(0, by + 0.8, -L / 2 - 0.02, W * 0.92, H - by - 1.3, 0.06, GLASS);
  // 뒤창
  B.box(0, by + 1.6, L / 2 + 0.02, W * 0.8, 0.8, 0.06, GLASS);
  // 지붕 장비
  B.box(0, H, -L / 2 + 2.6, W * 0.7, 0.3, 2.2, 0xdfe3e6);
  if (body.artic) B.box(0, by, -0.6 + 2.4, W + 0.06, H - by - 0.1, 1.0, 0x222222);
  if (spec.engine === 'ev' || spec.engine === 'h2') B.box(0, H, 1.5, W * 0.8, 0.35, 3.5, 0xc6ccd2);
  // 라이트
  for (const sx of [-1, 1]) {
    Lt.box(sx * (W / 2 - 0.35), by + 0.3, -L / 2 - 0.04, 0.45, 0.22, 0.06, 0xfff6d8);
    Lt.box(sx * (W / 2 - 0.3), by + 0.4, L / 2 + 0.04, 0.35, 0.35, 0.06, 0xe0222a);
  }
  const bm = new THREE.Mesh(B.build(), VEH_MAT); bm.castShadow = true; g.add(bm);
  g.add(new THREE.Mesh(Lt.build(), LIGHT_MAT));
  // 행선지 LED
  const signTex = makeRouteSign(spec.num || '', spec.sub || '');
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.85, 0.38), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, H - 0.3, -L / 2 - 0.05); sign.rotation.y = Math.PI; g.add(sign);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.32), new THREE.MeshBasicMaterial({ map: signTex }));
  side.position.set(W / 2 + 0.04, H - 0.35, -L / 2 + 2.2); side.rotation.y = Math.PI / 2; g.add(side);
  g.userData.sign = sign; g.userData.sideSign = side;
  // 문 (오른쪽 = +x)
  const doorMat = new THREE.MeshLambertMaterial({ color: 0x33414f });
  const doors = [];
  const doorZ = [-L / 2 + 0.9, body.artic ? 1.2 : 0.4];
  if (body.artic) doorZ.push(L / 2 - 3.2);
  for (const dz of doorZ) {
    const d = new THREE.Group();
    for (const k of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, H - by - 0.55, 0.6), doorMat);
      leaf.position.set(0, (H - by - 0.55) / 2 + by, k * 0.31); d.add(leaf); leaf.userData.k = k;
    }
    d.position.set(W / 2 + 0.03, 0, dz); g.add(d); doors.push(d);
  }
  g.userData.doors = doors; g.userData.doorZ = doorZ;
  g.userData.dims = { L, W, H };
  return g;
}
function setBusDoors(mesh, open) {
  for (const d of mesh.userData.doors) for (const leaf of d.children) {
    leaf.position.x = open * 0.18;
    leaf.position.z = leaf.userData.k * (0.31 + open * 0.42);
  }
}
function updateBusSign(mesh, num, sub) {
  const t = makeRouteSign(num, sub);
  mesh.userData.sign.material.map = t; mesh.userData.sign.material.needsUpdate = true;
  mesh.userData.sideSign.material.map = t; mesh.userData.sideSign.material.needsUpdate = true;
}

// ---- 보행자 캐릭터 (플레이어 도보용) ----
function makePersonMesh(shirt, pants) {
  const g = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ color: 0xf1c9a5 });
  const sh = new THREE.MeshLambertMaterial({ color: shirt }), pa = new THREE.MeshLambertMaterial({ color: pants });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, 0.3), sh); torso.position.y = 1.18; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), skin); head.position.y = 1.72; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x1d1510 })); hair.position.y = 1.75; g.add(hair);
  const legs = [], arms = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sx * 0.13, 0.86, 0);
    const lm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.86, 0.2), pa); lm.position.y = -0.43; leg.add(lm); g.add(leg); legs.push(leg);
    const arm = new THREE.Group(); arm.position.set(sx * 0.33, 1.48, 0);
    const am = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.6, 0.15), sh); am.position.y = -0.3; arm.add(am); g.add(arm); arms.push(arm);
  }
  g.userData.legs = legs; g.userData.arms = arms;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// =============================================================
//  플레이어 차량
// =============================================================
class PlayerVehicle {
  constructor(opts) {
    this.kind = opts.kind; // 'car' | 'bus'
    this.def = opts.def;
    this.L = opts.L; this.W = opts.W;
    this.vmax = opts.vmax; this.acc = opts.acc; this.grip = opts.grip || 1;
    this.brakeDec = opts.kind === 'bus' ? 6.5 : 9;
    this.wheelBase = this.L * (opts.kind === 'bus' ? 0.58 : 0.62);
    this.maxSteer = opts.kind === 'bus' ? (opts.artic ? 0.66 : 0.6) : 0.62;
    this.mesh = opts.mesh;
    this.x = 0; this.z = 0; this.h = 0; this.vh = 0; this.v = 0; this.steer = 0;
    this.roll = 0; this.pitch = 0; this.doorOpen = 0; this.doorTarget = 0;
    this.lastHit = 0;
    const n = Math.max(2, Math.round(this.L / this.W));
    this.circles = [];
    for (let i = 0; i < n; i++) this.circles.push(-this.L / 2 + this.W / 2 + (this.L - this.W) * (n === 1 ? 0.5 : i / (n - 1)));
    this.radius = this.W / 2;
  }
  place(x, z, h) { this.x = x; this.z = z; this.h = h; this.vh = h; this.v = 0; this.steer = 0; this.sync(); }
  update(dt, inp) {
    const v0 = this.v;
    const thr = inp.thr, brk = inp.brk;
    let a = 0;
    if (this.doorOpen > 0.05 && this.kind === 'bus') { // 문 열림: 출발 불가
      a = -Math.sign(this.v) * Math.min(Math.abs(this.v) / dt, this.brakeDec);
      if (thr > 0 && Math.abs(this.v) < 0.5) inp.doorWarn = true;
    } else if (thr > 0) {
      if (this.v < -0.3) a = this.brakeDec * thr;
      else a = this.acc * thr * Math.max(0, 1 - Math.pow(this.v / this.vmax, 2));
    } else if (brk > 0) {
      if (this.v > 0.3) a = -this.brakeDec * brk;
      else a = -this.acc * 0.6 * brk * Math.max(0, 1 - Math.pow(-this.v / (this.vmax * 0.28), 2));
    }
    // 저항
    a -= Math.sign(this.v) * (0.25 + 0.0009 * this.v * this.v * (this.kind === 'bus' ? 1.6 : 1));
    if (!thr && !brk) a -= Math.sign(this.v) * 0.9;
    if (inp.hand) a -= Math.sign(this.v) * 5.5;
    let nv = this.v + a * dt;
    if (Math.sign(nv) !== Math.sign(this.v) && this.v !== 0 && !(thr > 0 && this.v < 0) && !(brk > 0 && this.v <= 0.3)) nv = 0;
    this.v = nv;
    // 조향
    const sp = Math.abs(this.v);
    const lim = this.maxSteer / (1 + sp * 0.055 / this.grip);
    const target = inp.steer * lim;
    const rate = inp.steer === 0 ? 3.5 : 2.4;
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    const yaw = this.v / this.wheelBase * Math.tan(this.steer) * (inp.hand ? 1.35 : 1);
    this.h += yaw * dt;
    const gripRate = inp.hand ? 1.6 : 10 * this.grip;
    this.vh += angDiff(this.vh, this.h) * Math.min(1, dt * gripRate);
    this.x += Math.sin(this.vh) * this.v * dt;
    this.z += -Math.cos(this.vh) * this.v * dt;
    this.drift = Math.abs(angDiff(this.vh, this.h));
    // 차체 기울기 연출
    this.roll = lerp(this.roll, -yaw * sp * 0.012, Math.min(1, dt * 5));
    this.pitch = lerp(this.pitch, ((this.v - v0) / dt) * 0.004, Math.min(1, dt * 4));
    this.accel = (this.v - v0) / dt;
    // 문
    this.doorOpen += clamp(this.doorTarget - this.doorOpen, -dt * 2.2, dt * 2.2);
    if (this.kind === 'bus') setBusDoors(this.mesh, this.doorOpen);
    this.sync();
  }
  sync() {
    this.mesh.position.set(this.x, 0.02, this.z);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.rotation.order = 'YXZ';
    this.mesh.rotation.y = -this.h;
    this.mesh.rotation.z = clamp(this.roll, -0.08, 0.08);
    this.mesh.rotation.x = clamp(this.pitch, -0.05, 0.05);
  }
  circlePos(i) { const o = this.circles[i]; return { x: this.x + Math.sin(this.h) * -o, z: this.z - Math.cos(this.h) * -o }; }
  kmh() { return Math.abs(this.v) * 3.6; }
}
