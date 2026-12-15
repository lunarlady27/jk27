// =============================================================
//  AI 교통: 차선 주행, 신호 준수, 앞차/보행자/플레이어 감지
// =============================================================
'use strict';
const TRAFFIC = { cars: [], scene: null };
const AI_TYPES = [
  { style: 'sedan', L: 4.8, W: 1.85, H: 1.45, w: 30 },
  { style: 'taxi', L: 4.8, W: 1.85, H: 1.45, w: 14, colors: [0xf08a24, 0xeeeeee, 0x9aa1a8] },
  { style: 'suv', L: 4.7, W: 1.95, H: 1.75, w: 20 },
  { style: 'hatch', L: 4.1, W: 1.75, H: 1.45, w: 12 },
  { style: 'mini', L: 3.6, W: 1.6, H: 1.5, w: 8 },
  { style: 'van', L: 5.2, W: 1.95, H: 2.0, w: 6 },
  { style: 'truck', L: 6.5, W: 2.1, H: 2.6, w: 5 },
  { style: 'bus', L: 10.8, W: 2.5, H: 3.1, w: 7 },
];
const AI_COLORS = [0xf5f5f5, 0xf5f5f5, 0xf5f5f5, 0x1e1e1e, 0x1e1e1e, 0x9aa1a8, 0x9aa1a8, 0x5d636b, 0x2c3e5c, 0x8b1e24, 0x2b5d8a, 0x6b6b4f];
let _aiId = 0;

function pickType(alley) {
  const list = alley ? AI_TYPES.filter(t => t.style !== 'bus' && t.style !== 'truck') : AI_TYPES;
  let tot = 0; for (const t of list) tot += t.w;
  let r = Math.random() * tot;
  for (const t of list) { r -= t.w; if (r <= 0) return t; }
  return list[0];
}
function makeAIMesh(t) {
  if (t.style === 'bus') {
    const c = Math.random() < 0.6 ? 'blue' : 'green';
    const m = makeBusMesh({ body: 'city', color: c, num: c === 'blue' ? rpick(['341', '360', '301', '362']) : rpick(['3217', '3313', '3411', '3314']), sub: '잠실' });
    return m;
  }
  const col = t.colors ? rpick(t.colors) : rpick(AI_COLORS);
  return makeCarMesh(t.style, t.L, t.W, t.H, col);
}

// 엣지 가중치 (롯데타워 주변 많이)
function edgeWeight(e) {
  const a = MAP.nodes[e.a], b = MAP.nodes[e.b];
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
  const near = Math.hypot(mx - 170, mz - 40);
  let w = e.len * e.lanes * (e.alley ? 0.35 : 1);
  if (near < 450) w *= 2.6;
  if (e.bridge || e.hw) w *= 1.2;
  return w;
}
function initTraffic(scene, count) {
  TRAFFIC.scene = scene;
  const edges = MAP.edges;
  const ws = edges.map(edgeWeight); const tot = ws.reduce((a, b) => a + b, 0);
  let tries = 0;
  while (TRAFFIC.cars.length < count && tries++ < count * 20) {
    let r = Math.random() * tot, e = edges[0];
    for (let i = 0; i < edges.length; i++) { r -= ws[i]; if (r <= 0) { e = edges[i]; break; } }
    spawnCarOn(e, Math.random() < 0.5 ? e.a : e.b);
  }
}
function spawnCarOn(e, from, sFrac) {
  const di = dirInfo(e, from);
  const t = pickType(e.alley);
  const lane = Math.floor(Math.random() * e.lanes);
  if (t.style === 'bus' && e.lanes > 1 && lane !== e.lanes - 1) return null;
  const s = di.s0 + 3 + (di.s1 - di.s0 - 6) * (sFrac !== undefined ? sFrac : Math.random());
  if (di.s1 - di.s0 < 12) return null;
  const p = lanePoint(di, s, lane);
  for (const c of TRAFFIC.cars) if (Math.hypot(c.x - p.x, c.z - p.z) < (c.L + t.L) / 2 + 3) return null;
  if (typeof GAME !== 'undefined' && GAME.player && Math.hypot(GAME.player.x - p.x, GAME.player.z - p.z) < 30) return null;
  const car = {
    id: _aiId++, type: t, L: t.L, W: t.W, di, lane, s, v: e.speed * 0.6, mode: 'lane',
    x: p.x, z: p.z, h: Math.atan2(di.dx, -di.dz), mesh: makeAIMesh(t), stuck: 0, ghost: 0,
    pref: 0.85 + Math.random() * 0.3, honk: 0,
  };
  car.mesh.position.set(car.x, 0.02, car.z); car.mesh.rotation.y = -car.h;
  TRAFFIC.scene.add(car.mesh);
  TRAFFIC.cars.push(car);
  return car;
}
function respawnCar(car) {
  // 플레이어에서 멀리 떨어진 곳에 재배치
  const P = GAME.player || { x: 0, z: 0 };
  for (let k = 0; k < 30; k++) {
    const e = rpick(MAP.edges);
    if (e.alley && car.type.style === 'bus') continue;
    const a = MAP.nodes[e.a];
    const d = Math.hypot(a.x - P.x, a.z - P.z);
    if (d < 180 || d > 700) continue;
    const from = Math.random() < 0.5 ? e.a : e.b;
    const di = dirInfo(e, from);
    if (di.s1 - di.s0 < 12) continue;
    const lane = car.type.style === 'bus' ? e.lanes - 1 : Math.floor(Math.random() * e.lanes);
    const s = di.s0 + 2;
    const p = lanePoint(di, s, lane);
    if (TRAFFIC.cars.some(c => c !== car && Math.hypot(c.x - p.x, c.z - p.z) < 10)) continue;
    Object.assign(car, { di, lane, s, mode: 'lane', x: p.x, z: p.z, h: Math.atan2(di.dx, -di.dz), v: e.speed * 0.5, stuck: 0, ghost: 0 });
    return;
  }
}

function chooseNext(car) {
  const v = car.di.v;
  const opts = v.edges.filter(e => e !== car.di.e && !(e.alley && car.type.style === 'bus'));
  if (!opts.length) return null;
  // 직진 선호
  let best = null, tot = 0;
  const ws = opts.map(e => {
    const d2 = dirInfo(e, v.id);
    const dot = d2.dx * car.di.dx + d2.dz * car.di.dz;
    let w = dot > 0.9 ? 3 : 1;
    if (e.alley) w *= 0.3;
    if (d2.v.deadEnd && !e.hw && !e.bridge) w *= 0.3;
    tot += w; return w;
  });
  let r = Math.random() * tot;
  for (let i = 0; i < opts.length; i++) { r -= ws[i]; if (r <= 0) { best = opts[i]; break; } }
  return best || opts[0];
}
function beginTurn(car) {
  const v = car.di.v;
  if (v.deadEnd) { respawnCar(car); return; }
  const ne = chooseNext(car);
  if (!ne) { respawnCar(car); return; }
  const nd = dirInfo(ne, v.id);
  const cross = car.di.dx * nd.dz - car.di.dz * nd.dx; // >0 우회전 (z-down 좌표)
  const dot = car.di.dx * nd.dx + car.di.dz * nd.dz;
  let lane;
  if (dot > 0.9) lane = Math.min(car.lane, ne.lanes - 1);
  else if (cross > 0) lane = ne.lanes - 1; else lane = 0;
  if (car.type.style === 'bus') lane = ne.lanes - 1;
  const p0 = { x: car.x, z: car.z };
  const p2 = lanePoint(nd, nd.s0, lane);
  // 제어점: 두 직선의 교점
  let p1;
  const den = car.di.dx * nd.dz - car.di.dz * nd.dx;
  if (Math.abs(den) < 0.01) p1 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
  else {
    const t = ((p2.x - p0.x) * nd.dz - (p2.z - p0.z) * nd.dx) / den;
    p1 = { x: p0.x + car.di.dx * t, z: p0.z + car.di.dz * t };
  }
  let len = 0, px = p0.x, pz = p0.z;
  for (let i = 1; i <= 8; i++) { const q = bez(p0, p1, p2, i / 8); len += Math.hypot(q.x - px, q.z - pz); px = q.x; pz = q.z; }
  car.mode = 'turn'; car.turn = { p0, p1, p2, len: Math.max(len, 1), u: 0, nd, lane };
}
function bez(a, b, c, t) { const m = 1 - t; return { x: m * m * a.x + 2 * m * t * b.x + t * t * c.x, z: m * m * a.z + 2 * m * t * b.z + t * t * c.z }; }

const _fwdObs = { d: 1e9, v: 0 };
function obstacleAhead(car, range) {
  let best = 1e9, bv = 0;
  const fx = Math.sin(car.h), fz = -Math.cos(car.h);
  const latLim = car.mode === 'turn' ? 1.3 : 1.6;
  for (const o of TRAFFIC.cars) {
    if (o === car) continue;
    const dx = o.x - car.x, dz = o.z - car.z;
    if (Math.abs(dx) > range + 10 || Math.abs(dz) > range + 10) continue;
    const f = dx * fx + dz * fz;
    if (f <= 0 || f > range + (o.L + car.L) / 2) continue;
    const lat = Math.abs(-dx * fz + dz * fx);
    if (lat > latLim + (o.W - 1.8) / 2) continue;
    // 반대방향 차량 무시
    const oh = Math.cos(o.h - car.h);
    if (oh < -0.3) continue;
    const gap = f - (o.L + car.L) / 2;
    if (gap < best) { best = gap; bv = o.v * Math.max(0, oh); car.obs = 'car'; }
  }
  // 플레이어
  const P = GAME.player;
  if (P) {
    const pts = GAME.walking ? [{ x: P.x, z: P.z, r: 0.5 }] : P.circles.map((_, i) => Object.assign(P.circlePos(i), { r: P.radius }));
    for (const c of pts) {
      const dx = c.x - car.x, dz = c.z - car.z;
      const f = dx * fx + dz * fz;
      if (f <= 0 || f > range + car.L / 2 + 2) continue;
      const lat = Math.abs(-dx * fz + dz * fx);
      if (lat > 1.4 + c.r) continue;
      const gap = f - car.L / 2 - c.r - 0.5;
      if (gap < best) { best = gap; bv = GAME.walking ? 0 : Math.max(0, P.v); car.nearPlayer = true; car.obs = 'player'; }
    }
  }
  // 보행자
  const peds = pedsNear(car.x + fx * 8, car.z + fz * 8, 14);
  for (const p of peds) {
    const dx = p.x - car.x, dz = p.z - car.z;
    const f = dx * fx + dz * fz;
    if (f <= 0 || f > Math.min(range, 16) + car.L / 2) continue;
    const lat = Math.abs(-dx * fz + dz * fx);
    if (lat > 1.5) continue;
    const gap = f - car.L / 2 - 1.2;
    if (gap < best) { best = gap; bv = 0; car.obs = 'ped'; }
  }
  _fwdObs.d = best; _fwdObs.v = bv;
  return _fwdObs;
}

function updateTraffic(dt) {
  const P = GAME.player;
  for (const car of TRAFFIC.cars) {
    const e = car.di.e;
    let vt = e.speed * car.pref;
    if (car.type.style === 'bus' || car.type.style === 'truck') vt *= 0.85;
    // 거리 기반 업데이트 생략 (아주 먼 차량)
    const pd = P ? Math.hypot(P.x - car.x, P.z - car.z) : 0;
    if (car.ghost > 0) car.ghost -= dt;
    const range = Math.max(10, car.v * 2.2 + 6);
    let gap = 1e9, lv = 0;
    if (car.ghost <= 0) { const o = obstacleAhead(car, range); gap = o.d; lv = o.v; }
    // 신호
    if (car.mode === 'lane') {
      const node = car.di.v;
      const toLine = car.di.s1 - car.s - 1.2;
      if (node.signal) {
        const axis = Math.abs(car.di.dx) > Math.abs(car.di.dz) ? 'EW' : 'NS';
        const st = signalState(node, axis);
        if (st === 'r' || (st === 'y' && toLine > car.v * 1.2)) { if (toLine > -0.5 && toLine < gap) { gap = toLine; lv = 0; car.obs = 'sig'; } }
      } else if (node.edges.length >= 3 && e.alley) {
        if (toLine < 8) vt = Math.min(vt, 4); // 골목 교차로 서행
      }
      if (toLine < 25 && !node.signal) vt = Math.min(vt, e.alley ? 5 : 9);
    } else vt = Math.min(vt, car.turn.nd.e.alley ? 4.5 : 8);
    // 가속 결정 (IDM 간소화)
    const s0 = 2.5, T = 1.2;
    const sStar = s0 + Math.max(0, car.v * T + car.v * (car.v - lv) / 6);
    let acc = 2.2 * (1 - Math.pow(car.v / Math.max(vt, 0.1), 4) - (gap < 1e8 ? Math.pow(sStar / Math.max(gap, 0.1), 2) : 0));
    acc = clamp(acc, -9, 2.5);
    car.v = Math.max(0, car.v + acc * dt);
    if (gap < 0.3) car.v = Math.min(car.v, 0.5);
    // 막힘 감지 -> 유령모드
    if (car.v < 0.3) { car.stuck += dt; } else car.stuck = 0;
    if (car.stuck > 9 && car.mode === 'turn') { car.ghost = 2.5; car.stuck = 0; }
    if (car.stuck > 14) {
      const isRed = car.mode === 'lane' && car.di.v.signal;
      if (!isRed || car.stuck > 40) { car.ghost = 2; car.stuck = 0; }
    }
    if (car.nearPlayer && car.v < 0.5) { car.honk += dt; if (car.honk > 3 && pd < 30) { car.honk = -6; AUDIO.honkAI(pd); } } else car.honk = Math.max(0, car.honk);
    car.nearPlayer = false;
    // 이동
    const ds = car.v * dt;
    if (car.mode === 'lane') {
      car.s += ds;
      if (car.s >= car.di.s1) { car.s = car.di.s1; beginTurn(car); }
      if (car.mode === 'lane') {
        const p = lanePoint(car.di, car.s, car.lane);
        car.x = p.x; car.z = p.z; car.h = Math.atan2(car.di.dx, -car.di.dz);
      }
    }
    if (car.mode === 'turn') {
      const T = car.turn;
      T.u += ds / T.len;
      if (T.u >= 1) {
        car.di = T.nd; car.lane = T.lane; car.s = T.nd.s0; car.mode = 'lane';
        const p = lanePoint(car.di, car.s, car.lane); car.x = p.x; car.z = p.z; car.h = Math.atan2(car.di.dx, -car.di.dz);
      } else {
        const q = bez(T.p0, T.p1, T.p2, T.u), q2 = bez(T.p0, T.p1, T.p2, Math.min(1, T.u + 0.02));
        if (Math.hypot(q2.x - q.x, q2.z - q.z) > 1e-4) car.h = Math.atan2(q2.x - q.x, -(q2.z - q.z));
        car.x = q.x; car.z = q.z;
      }
    }
    car.mesh.position.set(car.x, 0.02, car.z);
    car.mesh.rotation.y = -car.h;
    // 보이는 거리
    car.mesh.visible = pd < 650;
  }
}
