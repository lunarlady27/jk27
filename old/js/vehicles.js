// =============================================================
//  차량 모델 (자동차/버스/보행자 캐릭터) & 플레이어 차량 물리
//  모델은 -z 방향이 앞
// =============================================================
'use strict';
const VEH_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const LIGHT_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.15 });
const CAR_MAT = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x555555 });
const GLASS = 0x26313d, TIRE = 0x1b1b1b, CHROME = 0xb9c0c8;

// 차종별 측면 실루엣 (앞에서부터 길이 비율, 높이 비율)
//  ws: 앞유리 하단, rf: 지붕 앞, rr: 지붕 뒤, rw: 뒷유리 하단, hood/deck: 후드·트렁크 높이, wr: 바퀴 반지름
const CAR_STYLES = {
  mini:  { hood: .56, deck: .58, ws: .22, rf: .38, rr: .9, rw: .98, wr: .29, fw: .17, rwh: .16, rim: 0xc9ced6, pillar: true },
  hatch: { hood: .55, deck: .6, ws: .27, rf: .44, rr: .86, rw: .97, wr: .32, fw: .17, rwh: .17, rim: 0xb9c0c8, pillar: true },
  sedan: { hood: .58, deck: .64, ws: .3, rf: .46, rr: .73, rw: .87, wr: .33, fw: .17, rwh: .18, rim: 0xd5d9df, pillar: true },
  taxi:  { hood: .58, deck: .64, ws: .3, rf: .46, rr: .73, rw: .87, wr: .33, fw: .17, rwh: .18, rim: 0x8a9099, pillar: true, taxi: true },
  suv:   { hood: .6, deck: .62, ws: .25, rf: .37, rr: .94, rw: .99, wr: .38, fw: .17, rwh: .17, rim: 0x5a6068, pillar: true, rack: true },
  coupe: { hood: .52, deck: .6, ws: .35, rf: .53, rr: .67, rw: .9, wr: .35, fw: .16, rwh: .17, rim: 0x222326, spoiler: true },
  hyper: { hood: .42, deck: .64, ws: .3, rf: .48, rr: .6, rw: .92, wr: .36, fw: .15, rwh: .15, rim: 0x16181b, wing: true, low: true },
  van:   { hood: .5, deck: .55, ws: .09, rf: .2, rr: .98, rw: 1, wr: .34, fw: .15, rwh: .16, rim: 0xb9c0c8, pillar: true },
  truck: { truck: true, wr: .4, rim: 0xb9c0c8 },
};
const _geoCache = {};
// 여러 지오메트리를 정점색으로 합치기
function mergeParts(parts) {
  let n = 0;
  const gs = parts.map(p => { const g = p.g.index ? p.g.toNonIndexed() : p.g; n += g.attributes.position.count; return g; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  const c = new THREE.Color();
  gs.forEach((g, i) => {
    c.setHex(parts[i].c);
    const P = g.attributes.position.array, N = g.attributes.normal.array, k = g.attributes.position.count;
    pos.set(P, o * 3); nor.set(N, o * 3);
    for (let j = 0; j < k; j++) { col[(o + j) * 3] = c.r; col[(o + j) * 3 + 1] = c.g; col[(o + j) * 3 + 2] = c.b; }
    o += k;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
// 측면 도형(X=앞쪽+, Y=높이)을 폭 w로 돌출 → 모델 좌표(-z 앞)
function extrudeSide(pts, w, bevel, arcs) {
  const sh = new THREE.Shape();
  if (arcs) arcs(sh); else { sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath(); }
  const b = bevel || 0;
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.01, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 2, curveSegments: 8 });
  g.rotateY(Math.PI / 2);
  g.translate(-(w - 2 * b) / 2, 0, 0);
  return g;
}
function boxAt(x, y, z, sx, sy, sz) { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y + sy / 2, z); return g; }
function carProfile(style, L, H) {
  const S = CAR_STYLES[style] || CAR_STYLES.sedan;
  const F = f => L / 2 - f * L; // 앞에서 f 비율 → X
  return {
    S, hood: H * S.hood, deck: H * S.deck,
    ws: F(S.ws), rf: F(S.rf), rr: F(S.rr), rw: F(S.rw),
    fx: F(S.fw), rx: -L / 2 + S.rwh * L + 0.12, wr: S.wr,
  };
}
function carGeometry(style, L, W, H, color) {
  const key = [style, L, W, H, color].join('|');
  if (_geoCache[key]) return _geoCache[key];
  const pr = carProfile(style, L, H), S = pr.S;
  const parts = [], lights = [];
  const c = 0.2, wr = S.wr;
  const tire = new THREE.CylinderGeometry(wr, wr, 0.26, 16); tire.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(wr * 0.6, wr * 0.6, 0.28, 10); rimG.rotateZ(Math.PI / 2);
  if (S.truck) {
    parts.push({ g: boxAt(0, 0.45, -L / 2 + 0.95, W, H * 0.75, 1.9), c: color });
    parts.push({ g: boxAt(0, 0.45 + H * 0.45, -L / 2 + 0.6, W * 0.92, H * 0.28, 0.9), c: GLASS });
    parts.push({ g: boxAt(0, 0.45, 0.95, W * 1.02, H * 0.95, L - 1.95), c: 0xe9e9e9 });
    parts.push({ g: boxAt(0, 0.35, 0, W * 0.9, 0.2, L - 0.2), c: 0x333333 });
    for (const z of [-L / 2 + 1.0, L / 2 - 1.2]) for (const sx of [-1, 1]) {
      const t = tire.clone(); t.translate(sx * (W / 2 - 0.15), wr, z); parts.push({ g: t, c: TIRE });
      const r = rimG.clone(); r.translate(sx * (W / 2 - 0.14), wr, z); parts.push({ g: r, c: S.rim });
    }
    for (const sx of [-1, 1]) {
      lights.push({ g: boxAt(sx * (W / 2 - 0.3), 0.75, -L / 2 - 0.02, 0.35, 0.18, 0.06), c: 0xfff6d8 });
      lights.push({ g: boxAt(sx * (W / 2 - 0.25), 0.6, L / 2 + 0.02, 0.3, 0.2, 0.06), c: 0xe0222a });
    }
  } else {
    const { hood, deck, ws, rf, rr, rw, fx, rx } = pr;
    const R = wr + 0.07, yc = wr; // 휠 아치
    const dx = Math.sqrt(Math.max(0.01, R * R - (c - yc) * (c - yc)));
    const a0 = Math.atan2(c - yc, dx);
    // 하부 차체 (벨트라인 아래)
    const lower = extrudeSide(null, W, 0.07, sh => {
      sh.moveTo(L / 2 - 0.1, c);
      sh.lineTo(fx + dx, c); sh.absarc(fx, yc, R, a0, Math.PI - a0, false);
      sh.lineTo(rx + dx, c); sh.absarc(rx, yc, R, a0, Math.PI - a0, false);
      sh.lineTo(-L / 2 + 0.1, c);
      sh.quadraticCurveTo(-L / 2 - 0.02, c + 0.05, -L / 2, c + 0.25);
      sh.lineTo(-L / 2 + 0.02, deck - 0.12);
      sh.quadraticCurveTo(-L / 2 + 0.03, deck, -L / 2 + 0.2, deck);
      sh.lineTo(rw, deck);
      sh.lineTo(ws, hood + 0.02);
      sh.lineTo(L / 2 - 0.35, hood - 0.04);
      sh.quadraticCurveTo(L / 2, hood - 0.08, L / 2, hood - 0.3);
      sh.lineTo(L / 2 + 0.02, c + 0.18);
      sh.quadraticCurveTo(L / 2, c, L / 2 - 0.1, c);
    });
    parts.push({ g: lower, c: color });
    // 유리 (차체보다 살짝 좁게)
    const gw = W * 0.84;
    parts.push({ g: extrudeSide([[ws - 0.04, hood], [rf, H - 0.02], [rr, H - 0.02], [rw + 0.04, deck]], gw, 0.02), c: GLASS });
    // 지붕
    parts.push({ g: extrudeSide([[rf - 0.02, H - 0.07], [rr + 0.02, H - 0.07], [rr - 0.04, H + 0.03], [rf + 0.06, H + 0.03]], W * 0.86, 0.02), c: color });
    // 필러 (A/C)
    const pil = (x0, y0, x1, y1, t) => extrudeSide([[x0, y0], [x0 + t, y0], [x1 + t, y1], [x1, y1]], W * 0.855, 0);
    parts.push({ g: pil(ws - 0.06, hood - 0.02, rf - 0.03, H - 0.03, 0.09), c: color });
    parts.push({ g: pil(rw + 0.02, deck - 0.02, rr - 0.04, H - 0.03, 0.1), c: color });
    if (S.pillar) { const bx = (rf + rr) / 2 + 0.1; parts.push({ g: pil(bx, hood - 0.02, bx - 0.02, H - 0.03, 0.1), c: 0x1a1d22 }); }
    // 바퀴
    for (const z of [fx, rx]) for (const sx of [-1, 1]) {
      const t = tire.clone(); t.translate(sx * (W / 2 - 0.16), wr, -z); parts.push({ g: t, c: TIRE });
      const r = rimG.clone(); r.translate(sx * (W / 2 - 0.15), wr, -z); parts.push({ g: r, c: S.rim });
    }
    // 범퍼 / 그릴 / 번호판 / 사이드미러
    parts.push({ g: boxAt(0, c + 0.08, -L / 2 - 0.03, W * 0.9, 0.2, 0.1), c: 0x24272c });
    parts.push({ g: boxAt(0, c + 0.08, L / 2 + 0.03, W * 0.9, 0.2, 0.1), c: 0x24272c });
    parts.push({ g: boxAt(0, hood - 0.34, -L / 2 - 0.02, W * (S.low ? 0.5 : 0.42), S.low ? 0.1 : 0.16, 0.06), c: 0x101215 });
    parts.push({ g: boxAt(0, c + 0.12, -L / 2 - 0.09, 0.52, 0.12, 0.02), c: 0xf2f2f2 });
    parts.push({ g: boxAt(0, deck - 0.36, L / 2 + 0.035, 0.52, 0.12, 0.02), c: 0xf2f2f2 });
    for (const sx of [-1, 1]) parts.push({ g: boxAt(sx * (W / 2 + 0.06), hood + 0.06, -ws + 0.15, 0.14, 0.12, 0.2), c: color });
    if (S.taxi) { parts.push({ g: boxAt(0, H + 0.03, -(rf + rr) / 2, 0.75, 0.26, 0.32), c: 0xfafafa }); lights.push({ g: boxAt(0, H + 0.12, -(rf + rr) / 2, 0.6, 0.1, 0.34), c: 0xffb21a }); }
    if (S.rack) for (const sx of [-1, 1]) parts.push({ g: boxAt(sx * W * 0.36, H + 0.03, -(rf + rr) / 2, 0.06, 0.06, (rf - rr) * 0.8), c: 0x2a2d33 });
    if (S.spoiler) parts.push({ g: boxAt(0, deck + 0.02, L / 2 - 0.2, W * 0.8, 0.05, 0.25), c: color });
    if (S.wing) {
      parts.push({ g: boxAt(0, deck + 0.28, L / 2 - 0.25, W * 0.95, 0.05, 0.4), c: 0x111111 });
      for (const sx of [-1, 1]) parts.push({ g: boxAt(sx * W * 0.32, deck, L / 2 - 0.25, 0.05, 0.3, 0.2), c: 0x111111 });
      for (const sx of [-1, 1]) parts.push({ g: boxAt(sx * (W / 2 - 0.02), c + 0.25, 0.1, 0.04, 0.25, L * 0.25), c: 0x111111 }); // 사이드 흡기구
    }
    // 라이트
    for (const sx of [-1, 1]) {
      lights.push({ g: boxAt(sx * (W / 2 - 0.32), hood - 0.24, -L / 2 + 0.02, S.low ? 0.5 : 0.4, S.low ? 0.06 : 0.12, 0.08), c: 0xfff6d8 });
      lights.push({ g: boxAt(sx * (W / 2 - 0.3), deck - 0.2, L / 2 + 0.0, 0.42, 0.1, 0.06), c: 0xe0222a });
    }
    if (S.low || style === 'coupe') lights.push({ g: boxAt(0, deck - 0.2, L / 2 + 0.0, W * 0.5, 0.04, 0.06), c: 0xe0222a });
  }
  const res = { body: mergeParts(parts), lights: mergeParts(lights) };
  _geoCache[key] = res;
  return res;
}
function makeCarMesh(style, L, W, H, color) {
  const g = new THREE.Group();
  const geo = carGeometry(style, L, W, H, color);
  const body = new THREE.Mesh(geo.body, CAR_MAT); body.castShadow = true; g.add(body);
  g.add(new THREE.Mesh(geo.lights, LIGHT_MAT));
  g.userData.body = body; g.userData.style = style; g.userData.dims = { L, W, H }; g.userData.color = color;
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
