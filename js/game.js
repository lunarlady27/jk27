// =============================================================
//  게임 로직: 저장, 플레이어, 충돌, 단속, 버스 미션, 택시, 경제(상점/공장/시장)
// =============================================================
'use strict';
const SAVE_KEY = 'jamsil-drive-v1';
const DEFAULT_SAVE = () => ({
  v: 1, money: 3000000, xp: 0,
  cars: ['starter'], car: 'starter', paint: {},
  routesDone: {}, routeStars: {},
  factory: { lines: 1, auto: 0, quality: 0, queue: [], inv: [], rep: 10, built: 0, sold: 0, revenue: 0, spent: 0, history: [], nextId: 1 },
  market: null, orders: [], nextOrder: 0,
  stats: { passengers: 0, taxi: 0, fines: 0, finesSum: 0, dist: 0, missions: 0, pedHits: 0, sky: 0 },
  ach: {},
  settings: { quality: 'high', vol: 0.6 },
  clock: 10,
});
let S = DEFAULT_SAVE();
function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) { const d = JSON.parse(raw); S = Object.assign(DEFAULT_SAVE(), d); S.factory = Object.assign(DEFAULT_SAVE().factory, d.factory || {}); S.stats = Object.assign(DEFAULT_SAVE().stats, d.stats || {}); }
  } catch (e) { }
  if (!S.market) initMarket();
}
function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { } }
function resetGame() { S = DEFAULT_SAVE(); initMarket(); saveGame(); location.reload(); }

function level() { return 1 + Math.floor(Math.sqrt(S.xp / 500)); }
function xpForLevel(l) { return 500 * (l - 1) * (l - 1); }
function addXP(n) { const l0 = level(); S.xp += n; if (level() > l0) { UI.toast(`레벨 업! Lv.${level()}`, 'good'); AUDIO.fanfare(); } }
function addMoney(n, why) { S.money += n; if (why) UI.money(n, why); }

const GAME = {
  scene: null, camera: null, renderer: null, player: null, walking: false, walker: null, parked: null,
  mission: null, taxi: null, camMode: 0, camYaw: 0, paused: true, menu: null, sky: null,
  gps: null, gpsTimer: 0, fineCd: {}, nodeInside: null, lastHitT: 0, time: 0, night: 0,
};

// ---------------- 플레이어 차량 생성 ----------------
function carColor(id) { return S.paint[id] !== undefined ? S.paint[id] : CARS.find(c => c.id === id).color; }
function makePlayerCar(id) {
  const d = CARS.find(c => c.id === id) || CARS[0];
  const mesh = makeCarMesh(d.style, d.L, d.W, d.H, carColor(id));
  GAME.scene.add(mesh);
  return new PlayerVehicle({ kind: 'car', def: d, L: d.L, W: d.W, vmax: d.vmax, acc: d.acc, grip: d.grip, mesh });
}
function makePlayerBus(spec) {
  const body = BUS_BODIES.find(b => b.id === spec.body);
  const eng = BUS_ENGINES.find(e => e.id === spec.engine) || BUS_ENGINES[0];
  const mesh = makeBusMesh(spec);
  GAME.scene.add(mesh);
  const v = new PlayerVehicle({ kind: 'bus', def: body, L: body.L, W: body.W, vmax: 22 * eng.power, acc: (body.artic ? 1.9 : body.id === 'maeul' ? 2.8 : 2.3) * eng.power, grip: 1, mesh, artic: body.artic });
  v.spec = spec; v.cap = body.cap;
  return v;
}
function setPlayer(v, x, z, h) {
  if (GAME.player && GAME.player !== v) { GAME.scene.remove(GAME.player.mesh); }
  GAME.player = v; v.place(x, z, h);
  updateHeadlight();
}
function spawnOwnCar(x, z, h) {
  const v = makePlayerCar(S.car);
  setPlayer(v, x, z, h);
}

// ---------------- 입력 ----------------
const INPUT = { keys: {}, thr: 0, brk: 0, steer: 0, hand: false, touch: { thr: 0, brk: 0, l: 0, r: 0, hand: 0 } };
function readInput() {
  const k = INPUT.keys, t = INPUT.touch;
  INPUT.thr = (k.KeyW || k.ArrowUp || t.thr) ? 1 : 0;
  INPUT.brk = (k.KeyS || k.ArrowDown || t.brk) ? 1 : 0;
  INPUT.steer = ((k.KeyD || k.ArrowRight || t.r) ? 1 : 0) - ((k.KeyA || k.ArrowLeft || t.l) ? 1 : 0);
  INPUT.hand = !!(k.Space || t.hand);
  INPUT.run = !!(k.ShiftLeft || k.ShiftRight);
}

// ---------------- 충돌 ----------------
function collidePlayer(P) {
  let hit = 0, hitCar = null;
  const vx = Math.sin(P.vh) * P.v, vz = -Math.cos(P.vh) * P.v;
  for (let i = 0; i < P.circles.length; i++) {
    const c = P.circlePos(i), r = P.radius;
    for (const b of queryColliders(c.x, c.z, r + 1)) {
      const px = clamp(c.x, b.x0, b.x1), pz = clamp(c.z, b.z0, b.z1);
      let dx = c.x - px, dz = c.z - pz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      let nx, nz, push;
      if (d < 1e-4) { // 내부
        const l = c.x - b.x0, rr_ = b.x1 - c.x, t = c.z - b.z0, bo = b.z1 - c.z, m = Math.min(l, rr_, t, bo);
        nx = m === l ? -1 : m === rr_ ? 1 : 0; nz = m === t ? -1 : m === bo ? 1 : 0; push = m + r;
      } else { nx = dx / d; nz = dz / d; push = r - d; }
      P.x += nx * push; P.z += nz * push;
      const imp = -(vx * nx + vz * nz);
      if (imp > hit) hit = imp;
    }
    for (const car of TRAFFIC.cars) {
      if (Math.abs(car.x - c.x) > 14 || Math.abs(car.z - c.z) > 14) continue;
      const n = car.L > 7 ? 3 : 2;
      for (let j = 0; j < n; j++) {
        const o = -car.L / 2 + car.W / 2 + (car.L - car.W) * j / (n - 1);
        const cx = car.x - Math.sin(car.h) * o, cz = car.z + Math.cos(car.h) * o;
        const dx = c.x - cx, dz = c.z - cz, d = Math.hypot(dx, dz), rr2_ = r + car.W / 2;
        if (d < rr2_ && d > 1e-4) {
          const nx = dx / d, nz = dz / d; P.x += nx * (rr2_ - d); P.z += nz * (rr2_ - d);
          const cvx = Math.sin(car.h) * car.v, cvz = -Math.cos(car.h) * car.v;
          const imp = -((vx - cvx) * nx + (vz - cvz) * nz);
          if (imp > hit) { hit = imp; hitCar = car; }
        }
      }
    }
  }
  if (hit > 0.6) {
    const keep = clamp(1 - hit / (Math.abs(P.v) + 0.5), 0.1, 0.9);
    P.v *= keep * 0.8;
    if (hit > 3.5 && GAME.time - GAME.lastHitT > 1.2) {
      GAME.lastHitT = GAME.time;
      AUDIO.crash(hit);
      UI.shake(Math.min(1, hit / 12));
      if (hitCar) { hitCar.ghost = 0; hitCar.v = 0; hitCar.stuck = 0; }
      onCrash(hit, !!hitCar);
    }
  }
  // 경계
  P.x = clamp(P.x, WORLD_BOUNDS.x0, WORLD_BOUNDS.x1); P.z = clamp(P.z, WORLD_BOUNDS.z0, WORLD_BOUNDS.z1);
  // 물
  if (inWater(P.x, P.z)) {
    AUDIO.splash();
    const p = nearestEdgePoint(P.x, P.z, e => !e.alley);
    const di = dirInfo(p.e, p.e.a);
    const lp = lanePoint(di, clamp(p.t, di.s0 + 2, di.s1 - 2), p.e.lanes - 1);
    P.place(lp.x, lp.z, Math.atan2(di.dx, -di.dz));
    fine(50000, '물에 빠짐! 견인비');
  }
}
function onCrash(hit, car) {
  const m = GAME.mission;
  if (m) { m.crashes++; m.comfort = Math.max(0, m.comfort - (hit > 8 ? 12 : 6)); UI.toast(car ? '차량과 충돌! 승객 만족도 하락' : '충돌! 승객 만족도 하락', 'bad'); }
  else if (car && hit > 6) { fine(30000, '접촉 사고 보험료'); }
}
GAME.onPedHit = function (p) {
  S.stats.pedHits++;
  AUDIO.bad();
  fine(100000, '보행자 사고! 합의금');
  if (GAME.mission) { GAME.mission.comfort = Math.max(0, GAME.mission.comfort - 25); GAME.mission.pedHits++; }
};
function fine(n, why) { S.money -= n; S.stats.fines++; S.stats.finesSum += n; UI.money(-n, why); }

// ---------------- 단속 (과속카메라, 신호위반) ----------------
const SPEED_CAMS = [
  { x: 0, z: -460, limit: 60, name: '송파대로' }, { x: -750, z: 0, limit: 60, name: '올림픽로' },
  { x: 500, z: -620, limit: 80, name: '올림픽대로' }, { x: -500, z: -620, limit: 80, name: '올림픽대로' },
  { x: 0, z: 620, limit: 60, name: '송파대로' }, { x: 800, z: 0, limit: 60, name: '올림픽로' },
];
function buildSpeedCams(scene) {
  for (const c of SPEED_CAMS) {
    const p = nearestEdgePoint(c.x, c.z);
    const e = p.e; const off = e.half + 1.2;
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 6), new THREE.MeshLambertMaterial({ color: 0x777777 })); pole.position.y = 3; g.add(pole);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 1.2), new THREE.MeshLambertMaterial({ color: 0xeeeeee })); box.position.set(0, 6, 0); g.add(box);
    const lab = makeLabel(`과속단속 ${c.limit}`, { size: 28, bg: 'rgba(216,49,47,0.95)', fixed: 0.028 }); lab.position.y = 7.4; g.add(lab); lab.userData.far = 220; WORLD.labels.push(lab);
    g.position.set(c.x - e.dz * off, 0, c.z + e.dx * off); scene.add(g);
    c.cd = 0;
  }
}
function checkEnforcement(dt) {
  const P = GAME.player; if (!P || GAME.walking) return;
  const kmh = P.kmh();
  for (const c of SPEED_CAMS) {
    c.cd = Math.max(0, c.cd - dt);
    if (c.cd === 0 && Math.hypot(P.x - c.x, P.z - c.z) < 16 && kmh > c.limit + 10) {
      c.cd = 12; AUDIO.bad();
      fine(40000 + Math.floor((kmh - c.limit) / 10) * 10000, `과속 단속! ${Math.round(kmh)}km/h (제한 ${c.limit})`);
      if (GAME.mission) GAME.mission.comfort -= 5;
    }
  }
  // 신호위반
  let inside = null;
  for (const s of WORLD.signals) { const n = s.node; if (Math.abs(P.x - n.x) < n.r - 1 && Math.abs(P.z - n.z) < n.r - 1) { inside = n; break; } }
  if (inside && GAME.nodeInside !== inside && Math.abs(P.v) > 3) {
    const axis = Math.abs(Math.sin(P.h)) > Math.abs(Math.cos(P.h)) ? 'EW' : 'NS';
    // 진입 위치가 도로 위인지 (교차로 바깥에서 들어온 경우만)
    if (signalState(inside, axis) === 'r') {
      AUDIO.bad(); fine(60000, '신호 위반!');
      if (GAME.mission) { GAME.mission.comfort -= 8; GAME.mission.violations++; }
    }
  }
  GAME.nodeInside = inside;
}

// ---------------- 낮/밤 ----------------
let headlight = null;
function updateHeadlight() {
  if (!headlight) {
    headlight = new THREE.SpotLight(0xfff3d6, 0, 70, 0.55, 0.6, 1.2);
    GAME.scene.add(headlight); GAME.scene.add(headlight.target);
  }
}
function updateDayNight(dt) {
  S.clock = (S.clock + dt * 0.022) % 24;
  const h = S.clock;
  const sunA = (h - 6) / 12 * Math.PI; // 6시 일출, 18시 일몰
  const el = Math.sin(sunA);
  const night = clamp(1 - (el + 0.15) / 0.35, 0, 1);
  GAME.night = night;
  const day = new THREE.Color(0x9fd0f5), dusk = new THREE.Color(0xf2a070), nite = new THREE.Color(0x0c1630);
  const sky = new THREE.Color();
  if (el > 0.25) sky.copy(day);
  else if (el > -0.05) sky.copy(dusk).lerp(day, (el + 0.05) / 0.3);
  else sky.copy(nite).lerp(dusk, clamp((el + 0.25) / 0.2, 0, 1));
  GAME.scene.background = sky; GAME.scene.fog.color.copy(sky);
  const sun = GAME.sun, P = GAME.player || { x: 0, z: 0 };
  const cx = GAME.walking ? GAME.walker.x : P.x, cz = GAME.walking ? GAME.walker.z : P.z;
  sun.position.set(cx + Math.cos(sunA) * 300, Math.max(30, el * 400), cz + 150);
  sun.target.position.set(cx, 0, cz);
  sun.intensity = clamp(el * 1.5, 0, 0.85);
  sun.color.setHex(el < 0.3 ? 0xffc28a : 0xfff6e8);
  GAME.hemi.intensity = 0.32 + clamp(el, 0, 1) * 0.36;
  GAME.hemi.color.copy(night > 0.5 ? new THREE.Color(0x4a5a90) : new THREE.Color(0xdfefff));
  WORLD.winMat.emissiveIntensity = night * 0.9;
  WORLD.towerMat.emissiveIntensity = night * 0.85;
  WORLD.streetLampMat.emissiveIntensity = night * 1.2;
  LIGHT_MAT.emissiveIntensity = 0.15 + night * 1.4;
  WORLD.waterMat.color.setHex(night > 0.5 ? 0x1c3550 : 0x3f86b8);
  if (headlight) {
    const V = GAME.player;
    if (V && !GAME.walking) {
      headlight.intensity = night * 2.2;
      headlight.position.set(V.x + Math.sin(V.h) * V.L * 0.4, 1.3, V.z - Math.cos(V.h) * V.L * 0.4);
      headlight.target.position.set(V.x + Math.sin(V.h) * 25, 0, V.z - Math.cos(V.h) * 25);
    } else headlight.intensity = 0;
  }
  if (WORLD.towerBlink) WORLD.towerBlink.visible = Math.floor(GAME.time * 1.5) % 2 === 0;
  if (WORLD.ride) WORLD.ride.rotation.y += dt * 0.3;
}

// ---------------- GPS ----------------
function setGPS(x, z, label, via) { GAME.gps = { x, z, label, path: null, via }; GAME.gpsTimer = 0; }
function clearGPS() { GAME.gps = null; if (GAME.gpsLine) GAME.gpsLine.visible = false; }
function updateGPS(dt) {
  const g = GAME.gps; if (!g) return;
  GAME.gpsTimer -= dt;
  const me = GAME.walking ? GAME.walker : GAME.player;
  if (GAME.gpsTimer <= 0) {
    GAME.gpsTimer = 1.2;
    const a = nearestNode(me.x, me.z, me.h), b = nearestEdgePoint(g.x, g.z);
    const mine = nearestEdgePoint(me.x, me.z);
    const ahead = (g.x - me.x) * Math.sin(me.h) + (g.z - me.z) * -Math.cos(me.h);
    if (mine.e === b.e && ahead > 0) { g.path = [{ x: me.x, z: me.z }, { x: g.x, z: g.z }]; buildGPSLine(g.path); g.dist = Math.hypot(me.x - g.x, me.z - g.z); return; }
    const tgtNodes = g.via ? [g.via] : [b.e.a, b.e.b];
    let best = null;
    for (const t of tgtNodes) {
      const p = findPath(a, t); if (!p) continue;
      let len = 0; for (let i = 0; i < p.length - 1; i++) len += edgeBetween(p[i], p[i + 1]).len;
      const n = MAP.nodes[t]; len += Math.hypot(n.x - g.x, n.z - g.z);
      // 마지막 노드가 목적지 엣지를 지나치지 않게
      if (!best || len < best.len) best = { p, len };
    }
    const pts = [{ x: me.x, z: me.z }];
    if (best) {
      let nodes = best.p.slice();
      if (nodes.length >= 2) { // 첫 노드가 뒤에 있으면 생략
        const n0 = MAP.nodes[nodes[0]], n1 = MAP.nodes[nodes[1]];
        const e = edgeBetween(nodes[0], nodes[1]);
        const t0 = (me.x - n0.x) * (n1.x - n0.x) + (me.z - n0.z) * (n1.z - n0.z);
        if (t0 > 0 && nearestEdgePoint(me.x, me.z).e === e) nodes.shift();
      }
      const last = nodes[nodes.length - 1];
      if (!g.via && nodes.length >= 2 && (last === b.e.a || last === b.e.b) && (nodes[nodes.length - 2] === b.e.a || nodes[nodes.length - 2] === b.e.b)) nodes.pop();
      for (const id of nodes) pts.push({ x: MAP.nodes[id].x, z: MAP.nodes[id].z });
    }
    pts.push({ x: b.x, z: b.z }, { x: g.x, z: g.z });
    g.path = pts;
    buildGPSLine(pts);
  }
  g.dist = Math.hypot(me.x - g.x, me.z - g.z);
}
function nearestNode(x, z) {
  const p = nearestEdgePoint(x, z);
  const a = MAP.nodes[p.e.a], b = MAP.nodes[p.e.b];
  // 진행 방향 앞의 노드
  const P = GAME.walking ? null : GAME.player;
  if (P) {
    const fx = Math.sin(P.h), fz = -Math.cos(P.h);
    const da = (a.x - x) * fx + (a.z - z) * fz, db = (b.x - x) * fx + (b.z - z) * fz;
    return da > db ? a.id : b.id;
  }
  return Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a.id : b.id;
}
function buildGPSLine(pts) {
  const B = new GeoBuilder();
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.5) continue;
    B.strip(a.x, a.z, b.x, b.z, 1.4, 0.16, 0x37c6ff);
  }
  if (GAME.gpsLine) { GAME.gpsLine.geometry.dispose(); GAME.gpsLine.geometry = B.build(); GAME.gpsLine.visible = true; }
  else {
    GAME.gpsLine = new THREE.Mesh(B.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.65, depthWrite: false }));
    GAME.scene.add(GAME.gpsLine);
  }
}

// =============================================================
//  버스 미션
// =============================================================
function defaultBusSpec(route) {
  const colorId = { 마을: 'green', 지선: 'green', 간선: 'blue', 광역: 'red', 순환: 'yellow' }[route.kind];
  return { body: route.bus, engine: 'cng', interior: 'basic', color: colorId, options: ['ac', 'led'], num: route.num, sub: route.title.split(' ')[0] };
}
function routeUnlocked(i) { return i === 0 || !!S.routesDone[ROUTES[i - 1].id]; }
function startMission(routeIdx, invBusId) {
  closeMenus();
  const route = ROUTES[routeIdx];
  let spec = defaultBusSpec(route), own = null;
  if (invBusId) {
    own = S.factory.inv.find(b => b.id === invBusId);
    if (own) spec = Object.assign({}, own.spec, { num: route.num, sub: route.title.split(' ')[0] });
  }
  endTaxi(true);
  if (GAME.walking) exitWalk(true);
  if (GAME.mission) abortMission(true);
  const bus = makePlayerBus(spec);
  const e = edgeBetween(route.path[0], route.path[1]);
  const di = dirInfo(e, route.path[0]);
  const p = lanePoint(di, di.s0 + 4 + bus.L / 2, e.lanes - 1);
  GAME.prevCar = S.car;
  setPlayer(bus, p.x, p.z, Math.atan2(di.dx, -di.dz));
  const body = BUS_BODIES.find(b => b.id === spec.body);
  const interior = BUS_INTERIORS.find(i => i.id === spec.interior) || BUS_INTERIORS[0];
  GAME.mission = {
    route, routeIdx, spec, own, cap: body.cap, stopIdx: 0, onboard: [], waiting: {}, served: {},
    elapsed: 0, fares: 0, crashes: 0, pedHits: 0, violations: 0, skipped: 0, comfort: 100, state: 'drive',
    minDist: 1e9, queue: [], busy: false, comfortBonus: interior.comfort * 0.1, harshT: 0, totalPax: 0,
  };
  updateBusSign(bus.mesh, route.num, route.title.split(' ')[0]);
  GAME.camMode = 0;
  missionTarget();
  UI.toast(`${route.num}번 운행 시작! 첫 정류장으로 가세요`, 'info');
  AUDIO.bell();
}
function curStop() { const m = GAME.mission; return MAP.stops[m.route.stops[m.stopIdx]]; }
function missionTarget() {
  const st = curStop(); if (!st) return;
  setGPS(st.info.x, st.info.z, st.name, st.from);
  GAME.mission.minDist = 1e9;
}
function stopDemand(st, route) {
  let n = 1 + Math.floor(Math.random() * 4);
  if (/롯데|잠실역/.test(st.name)) n += 3 + Math.floor(Math.random() * 3);
  if (/골목|송리단길|먹자/.test(st.name)) n += 1 + Math.floor(Math.random() * 2);
  return Math.round(n * route.demand);
}
function spawnWaiting(idx) {
  const m = GAME.mission; const st = MAP.stops[m.route.stops[idx]];
  if (m.waiting[idx]) return;
  const isLast = idx === m.route.stops.length - 1;
  const n = isLast ? 0 : stopDemand(st, m.route);
  const list = [];
  const inf = st.info;
  for (let i = 0; i < n; i++) {
    const along = (i - n / 2) * 0.9;
    const x = inf.sx + inf.di.dx * along + inf.di.rx * (0.2 + Math.random() * 0.6), z = inf.sz + inf.di.dz * along + inf.di.rz * (0.2 + Math.random() * 0.6);
    const p = spawnPedAt(x, z, 'idle'); if (!p) break;
    p.h = inf.heading - Math.PI / 2; p.immune = true;
    list.push(p);
  }
  m.waiting[idx] = list;
}
function updateMission(dt) {
  const m = GAME.mission; if (!m) return;
  const P = GAME.player;
  m.elapsed += dt;
  // 다음 정류장 2개까지 승객 생성
  for (let k = m.stopIdx; k < Math.min(m.stopIdx + 2, m.route.stops.length); k++) {
    const st = MAP.stops[m.route.stops[k]];
    if (!m.waiting[k] && Math.hypot(st.info.x - P.x, st.info.z - P.z) < 260) spawnWaiting(k);
  }
  // 급정거 감지
  if (m.onboard.length > 0 && P.accel < -6.8 && Math.abs(P.v) > 1) { m.harshT += dt; if (m.harshT > 0.25) { m.comfort = Math.max(0, m.comfort - 4); m.harshT = -1.5; UI.toast('급정거! 승객이 넘어질 뻔했어요', 'bad'); } }
  else m.harshT = Math.min(0, m.harshT + dt);
  if (m.onboard.length > 0 && Math.abs(P.v) > 3 && Math.abs(P.steer) > 0.35 && P.kmh() > 40) { m.comfort = Math.max(0, m.comfort - dt * 3); }
  const st = curStop(); if (!st) return;
  const d = Math.hypot(st.info.x - P.x, st.info.z - P.z);
  // 정류장 앞부분(앞문)을 기준으로
  const fd = Math.hypot(st.info.x - (P.x + Math.sin(P.h) * P.L * 0.25), st.info.z - (P.z - Math.cos(P.h) * P.L * 0.25));
  m.atStop = Math.min(d, fd) < (P.L > 12 ? 10 : 8) && Math.abs(P.v) < 0.8;
  m.minDist = Math.min(m.minDist, d);
  if (m.state === 'drive' && m.minDist < 22 && d > 55 && P.doorOpen < 0.1) {
    // 무정차 통과
    m.skipped++; m.comfort = Math.max(0, m.comfort - 15);
    UI.toast(`'${st.name}' 무정차 통과! 승객 불만`, 'bad'); AUDIO.bad();
    // 기다리던 승객 해산
    for (const p of (m.waiting[m.stopIdx] || [])) { p.immune = false; releaseToWalk(p); }
    m.waiting[m.stopIdx] = [];
    for (const ob of m.onboard) if (ob.dest === m.stopIdx) ob.dest = Math.min(m.stopIdx + 1, m.route.stops.length - 1);
    advanceStop();
  }
  // 승하차 처리 큐
  if (m.state === 'boarding') {
    m.qt -= dt;
    if (m.qt <= 0 && P.doorOpen > 0.9) {
      m.qt = 0.45;
      processQueue();
    }
  }
}
function releaseToWalk(p) {
  const pe = nearestEdgePoint(p.x, p.z, e => !e.hw && !e.bridge);
  if (!pe) { releasePed(p); return; }
  const a = MAP.nodes[pe.e.a];
  const side = ((p.x - a.x) * -pe.e.dz + (p.z - a.z) * pe.e.dx) >= 0 ? 1 : -1;
  p.keep = false; p.immune = false;
  setNet(p, pe.e, side, clamp(pe.t, pe.e.s0, pe.e.s1), Math.random() < 0.5 ? 1 : -1);
}
function busDoorWorld(P, idx) {
  const dz = P.mesh.userData.doorZ[Math.min(idx, P.mesh.userData.doorZ.length - 1)];
  const side = P.W / 2 + 0.9;
  // 로컬 (side, dz) -> 월드
  const c = Math.cos(-P.h), s = Math.sin(-P.h);
  return { x: P.x + side * c + dz * s, z: P.z - side * s + dz * c };
}
function toggleDoors() {
  const m = GAME.mission, P = GAME.player;
  if (P.kind !== 'bus') return;
  if (P.doorTarget === 0) {
    if (Math.abs(P.v) > 0.8) { UI.toast('정차 후 문을 여세요', 'bad'); return; }
    P.doorTarget = 1; AUDIO.door();
    if (m && m.atStop && m.state === 'drive') arriveStop();
  } else {
    if (m && m.state === 'boarding' && m.queue.length) {
      // 남은 승객 두고 출발
      const left = m.queue.filter(q => q.t === 'on').length;
      if (left) { m.comfort = Math.max(0, m.comfort - 3 * left); UI.toast(`승객 ${left}명을 두고 출발했어요`, 'bad'); }
      for (const q of m.queue) if (q.t === 'on') { q.p.immune = false; releaseToWalk(q.p); }
      m.queue = []; m.state = 'drive'; advanceStop();
    } else if (m && m.state === 'ready') { m.state = 'drive'; advanceStop(); }
    P.doorTarget = 0; AUDIO.door();
  }
}
function arriveStop() {
  const m = GAME.mission; const idx = m.stopIdx;
  m.state = 'boarding'; m.qt = 0.8;
  const st = curStop();
  UI.toast(`${st.name} 정류장입니다`, 'info'); AUDIO.bell();
  if (!m.waiting[idx]) spawnWaiting(idx);
  const isLast = idx === m.route.stops.length - 1;
  m.queue = [];
  const off = m.onboard.filter(o => isLast || o.dest === idx);
  for (const o of off) m.queue.push({ t: 'off', o });
  for (const p of m.waiting[idx]) m.queue.push({ t: 'on', p });
  m.waiting[idx] = [];
  m.served[idx] = true;
}
function processQueue() {
  const m = GAME.mission, P = GAME.player;
  // 하차 우선
  let q = m.queue.find(x => x.t === 'off') || m.queue[0];
  if (!q) {
    m.state = 'ready';
    UI.toast(m.stopIdx === m.route.stops.length - 1 ? '종점 도착! 문을 닫아 운행을 마치세요 (E)' : '승하차 완료! 문을 닫고 출발하세요 (E)', 'info');
    return;
  }
  m.queue.splice(m.queue.indexOf(q), 1);
  const st = curStop();
  if (q.t === 'off') {
    m.onboard.splice(m.onboard.indexOf(q.o), 1);
    const dp = busDoorWorld(P, 1);
    const p = spawnPedAt(dp.x, dp.z, 'idle');
    if (p) {
      p.immune = true;
      // 골목/보도로 걸어감
      const inf = st.info;
      const along = (Math.random() - 0.5) * 30;
      const deep = inf.di.e.alley ? 4 + Math.random() * 3 : 3.5;
      const tx = inf.sx + inf.di.dx * along + inf.di.rx * deep, tz = inf.sz + inf.di.dz * along + inf.di.rz * deep;
      pedGoto(p, inf.sx + inf.di.rx * 0.5, inf.sz + inf.di.rz * 0.5, (pp) => pedGoto(pp, tx, tz, (p3) => releaseToWalk(p3), 1.4), 1.6);
    }
    AUDIO.card();
  } else {
    if (m.onboard.length >= m.cap) {
      UI.toast('만차입니다! 다음 버스를 이용해 주세요', 'bad');
      for (const x of m.queue.concat([q])) if (x.t === 'on') { x.p.immune = false; releaseToWalk(x.p); }
      m.queue = m.queue.filter(x => x.t !== 'on');
      return;
    }
    const p = q.p;
    const dp = busDoorWorld(P, 0);
    const nStops = m.route.stops.length;
    const dest = Math.min(nStops - 1, m.stopIdx + 1 + Math.floor(Math.random() * Math.max(1, nStops - m.stopIdx - 1)));
    const rec = { dest };
    m.onboard.push(rec); m.totalPax++;
    pedGoto(p, dp.x, dp.z, (pp) => { releasePed(pp); }, 2.2);
    const fare = 1500;
    m.fares += fare; S.stats.passengers++;
    AUDIO.card();
    UI.floatText('+' + fmt(fare) + '원', '#7dffb0');
  }
}
function advanceStop() {
  const m = GAME.mission;
  if (m.stopIdx >= m.route.stops.length - 1) { finishMission(); return; }
  m.stopIdx++;
  missionTarget();
}
function finishMission() {
  const m = GAME.mission, r = m.route;
  let stars = 3;
  const late = m.elapsed > r.time;
  if (late) stars--;
  if (m.comfort < 60) stars--;
  if (m.pedHits > 0 || m.crashes > 4 || m.skipped > 1) stars--;
  stars = Math.max(1, stars);
  const base = Math.round(r.pay * (0.6 + 0.2 * stars) * (1 + m.comfortBonus));
  const timeBonus = late ? 0 : Math.round((r.time - m.elapsed) * 250);
  const comfortBonus = Math.round(m.comfort * 400);
  const total = base + m.fares + timeBonus + comfortBonus;
  addMoney(total);
  const xp = 150 * r.diff + stars * 120;
  addXP(xp);
  S.routesDone[r.id] = (S.routesDone[r.id] || 0) + 1;
  S.routeStars[r.id] = Math.max(S.routeStars[r.id] || 0, stars);
  S.stats.missions++;
  saveGame();
  AUDIO.fanfare();
  const res = { route: r, stars, base, fares: m.fares, timeBonus, comfortBonus, total, xp, time: m.elapsed, pax: m.totalPax, comfort: Math.round(m.comfort), crashes: m.crashes, violations: m.violations, skipped: m.skipped, late };
  cleanupMission();
  UI.showResult(res);
}
function cleanupMission() {
  const m = GAME.mission; if (!m) return;
  for (const k in m.waiting) for (const p of m.waiting[k]) { p.immune = false; releaseToWalk(p); }
  for (const q of m.queue) if (q.t === 'on') releaseToWalk(q.p);
  GAME.mission = null; clearGPS();
  // 버스에서 내 차로 교체
  const P = GAME.player;
  const x = P.x, z = P.z, h = P.h;
  const off = P.W / 2 + 3;
  spawnOwnCar(x + Math.cos(h) * off, z + Math.sin(h) * off, h);
}
function abortMission(silent) {
  if (!GAME.mission) return;
  if (!silent) UI.toast('운행을 포기했습니다', 'bad');
  cleanupMission();
}

// =============================================================
//  택시
// =============================================================
function startTaxi() {
  if (GAME.mission) { UI.toast('버스 운행 중에는 택시 영업을 할 수 없어요', 'bad'); return; }
  if (GAME.walking) { UI.toast('차에 탄 뒤 택시 영업을 시작하세요', 'bad'); return; }
  GAME.taxi = { state: 'search', ped: null, count: 0, earn: 0 };
  spawnHail();
  UI.toast('택시 영업 시작! 손을 든 손님을 태우세요', 'info');
}
function endTaxi(silent) {
  const T = GAME.taxi; if (!T) return;
  if (T.ped) { if (T.ped.marker) T.ped.marker.visible = false; T.ped.immune = false; if (T.ped.mode === 'hidden') { const P = GAME.player; T.ped.x = P.x + 3; T.ped.z = P.z; } releaseToWalk(T.ped); }
  GAME.taxi = null; clearGPS();
  if (!silent) UI.toast(`택시 영업 종료 (${T.count}회, ${won(T.earn)})`, 'info');
}
function spawnHail() {
  const T = GAME.taxi; const P = GAME.player;
  for (let k = 0; k < 60; k++) {
    const e = rpick(MAP.edges); if (e.hw || e.bridge) continue;
    const s = rr2(e.s0 + 5, e.s1 - 5);
    const side = Math.random() < 0.5 ? 1 : -1;
    const pos = netPos(e, s, side, pedOff(e));
    const d = Math.hypot(pos.x - P.x, pos.z - P.z);
    if (d < 120 || d > 380) continue;
    const p = spawnPedAt(pos.x, pos.z, 'idle'); if (!p) return;
    p.immune = true; p.h = Math.atan2(e.dz * side, -e.dx * side) ;
    if (!p.marker) { p.marker = makeLabel('택시!', { size: 34, bg: 'rgba(240,138,36,0.95)', fixed: 0.04 }); GAME.scene.add(p.marker); }
    p.marker.visible = true;
    T.ped = p; T.state = 'search'; T.pick = { e, s, side };
    const lp = netPos(e, s, side, e.half - 1.8);
    T.px = lp.x; T.pz = lp.z;
    setGPS(lp.x, lp.z, '택시 손님');
    return;
  }
}
function taxiAction() {
  const T = GAME.taxi, P = GAME.player; if (!T) return false;
  if (T.state === 'search' && T.ped && Math.hypot(T.ped.x - P.x, T.ped.z - P.z) < 10 && Math.abs(P.v) < 1) {
    T.state = 'boarding';
    if (T.ped.marker) T.ped.marker.visible = false;
    pedGoto(T.ped, P.x + Math.cos(P.h) * (P.W / 2 + 0.4), P.z + Math.sin(P.h) * (P.W / 2 + 0.4), (p) => {
      p.mode = 'hidden';
      // 목적지
      const cands = TAXI_DEST.filter(d => { const n = MAP.nodes[d.edge[0]]; return Math.hypot(n.x - P.x, n.z - P.z) > 300; });
      const d = rpick(cands.length ? cands : TAXI_DEST);
      const e = edgeBetween(d.edge[0], d.edge[1]);
      const di = dirInfo(e, d.edge[0]);
      const lp = lanePoint(di, di.s0 + (di.s1 - di.s0) * d.t, e.lanes - 1);
      T.dest = { name: d.name, x: lp.x, z: lp.z, di, s: di.s0 + (di.s1 - di.s0) * d.t };
      T.state = 'ride'; T.dist = 0; T.t0 = GAME.time; T.est = Math.hypot(lp.x - P.x, lp.z - P.z);
      setGPS(lp.x, lp.z, d.name, d.edge[0]);
      UI.toast(`"${d.name} 가주세요!"`, 'info'); AUDIO.card();
    }, 2.4);
    return true;
  }
  if (T.state === 'ride' && Math.hypot(T.dest.x - P.x, T.dest.z - P.z) < 12 && Math.abs(P.v) < 1) {
    const fare = taxiFare();
    const tt = GAME.time - T.t0, ideal = T.est / 11;
    const tip = tt < ideal * 1.6 ? Math.round(fare * 0.25 / 100) * 100 : 0;
    addMoney(fare + tip, tip ? `택시 요금 + 팁 ${won(tip)}` : '택시 요금');
    AUDIO.coin();
    S.stats.taxi++; T.count++; T.earn += fare + tip;
    addXP(60);
    // 승객 하차 -> 골목으로
    const p = T.ped; p.mode = 'idle';
    const inf = T.dest.di;
    p.x = P.x + inf.rx * 2.2; p.z = P.z + inf.rz * 2.2;
    const deep = inf.e.alley ? inf.e.half + 2 : inf.e.half + 3;
    const along = (Math.random() - 0.5) * 20;
    pedGoto(p, P.x + inf.rx * deep + inf.dx * along, P.z + inf.rz * deep + inf.dz * along, (pp) => releaseToWalk(pp), 1.4);
    T.ped = null; T.state = 'search';
    saveGame();
    setTimeout(() => { if (GAME.taxi) spawnHail(); }, 1500);
    clearGPS();
    return true;
  }
  return false;
}
function taxiFare() { const T = GAME.taxi; return 4800 + Math.floor(T.dist / 65) * 100; }

// =============================================================
//  도보 모드
// =============================================================
function exitVehicle() {
  if (GAME.mission) { UI.toast('버스 운행 중에는 내릴 수 없어요', 'bad'); return; }
  const P = GAME.player; if (Math.abs(P.v) > 1.5) { UI.toast('차를 세운 뒤 내리세요', 'bad'); return; }
  if (GAME.taxi) endTaxi();
  P.v = 0;
  const w = GAME.walker;
  w.x = P.x - Math.cos(P.h) * (P.W / 2 + 1); w.z = P.z - Math.sin(P.h) * (P.W / 2 + 1); w.h = P.h;
  w.mesh.visible = true; GAME.walking = true;
  AUDIO.door();
}
function enterVehicle() {
  const w = GAME.walker, P = GAME.player;
  if (Math.hypot(w.x - P.x, w.z - P.z) > P.L / 2 + 3) { UI.toast('차 가까이 가서 타세요 (내 차 위치는 지도에 표시)', 'bad'); return; }
  exitWalk();
}
function exitWalk() { GAME.walking = false; GAME.walker.mesh.visible = false; AUDIO.door(); }
function updateWalker(dt) {
  const w = GAME.walker;
  const k = INPUT.keys, t = INPUT.touch;
  const run = INPUT.run;
  let f = INPUT.thr - INPUT.brk, s = INPUT.steer;
  w.h += s * dt * 2.6;
  const sp = f * (run ? 6.5 : 3.2) * (f < 0 ? 0.6 : 1);
  const nx = w.x + Math.sin(w.h) * sp * dt, nz = w.z - Math.cos(w.h) * sp * dt;
  let ok = !inWater(nx, nz);
  if (ok) for (const b of queryColliders(nx, nz, 1)) if (nx > b.x0 - 0.35 && nx < b.x1 + 0.35 && nz > b.z0 - 0.35 && nz < b.z1 + 0.35) { ok = false; break; }
  if (ok) { w.x = clamp(nx, WORLD_BOUNDS.x0, WORLD_BOUNDS.x1); w.z = clamp(nz, WORLD_BOUNDS.z0, WORLD_BOUNDS.z1); }
  w.phase = (w.phase || 0) + dt * Math.abs(sp) * 2.4;
  const sw = Math.abs(sp) > 0.1 ? Math.sin(w.phase) * 0.7 : 0;
  w.mesh.userData.legs[0].rotation.x = sw; w.mesh.userData.legs[1].rotation.x = -sw;
  w.mesh.userData.arms[0].rotation.x = -sw * 0.8; w.mesh.userData.arms[1].rotation.x = sw * 0.8;
  w.mesh.position.set(w.x, 0.05, w.z); w.mesh.rotation.y = -w.h + Math.PI;
  w.v = sp;
}

// =============================================================
//  상호작용
// =============================================================
function nearInteract() {
  const me = GAME.walking ? GAME.walker : GAME.player;
  for (const p of WORLD.interact) if (Math.hypot(p.x - me.x, p.z - me.z) < p.r + (GAME.walking ? 0 : 3)) return p;
  return null;
}
function interact() {
  const P = GAME.player;
  if (GAME.mission && !GAME.walking) { toggleDoors(); return; }
  if (GAME.taxi && !GAME.walking && taxiAction()) return;
  const ip = nearInteract();
  if (ip) {
    if (!GAME.walking && Math.abs(P.v) > 2) { UI.toast('멈춘 뒤 이용하세요', 'bad'); return; }
    if (ip.type === 'car') UI.openShop();
    else if (ip.type === 'factory') UI.openFactory();
    else if (ip.type === 'depot') UI.openRoutes();
    else if (ip.type === 'garage') UI.openGarage();
    else if (ip.type === 'sky') enterSky();
    return;
  }
  if (P.kind === 'bus') toggleDoors();
}
function promptText() {
  const P = GAME.player, m = GAME.mission;
  if (GAME.sky) return null;
  if (m && !GAME.walking) {
    if (m.state === 'drive' && m.atStop) return '[E] 문 열기 · 승하차';
    if (m.state === 'boarding') return P.doorOpen > 0.9 ? '승하차 중... ([E] 문 닫고 바로 출발)' : '문 여는 중...';
    if (m.state === 'ready') return '[E] 문 닫고 출발';
    return null;
  }
  const T = GAME.taxi;
  if (T && !GAME.walking) {
    if (T.state === 'search' && T.ped && Math.hypot(T.ped.x - P.x, T.ped.z - P.z) < 10) return Math.abs(P.v) < 1 ? '[E] 손님 태우기' : '멈춰서 손님을 태우세요';
    if (T.state === 'ride' && Math.hypot(T.dest.x - P.x, T.dest.z - P.z) < 12) return Math.abs(P.v) < 1 ? '[E] 손님 내려주기' : '멈춰서 손님을 내려주세요';
  }
  const ip = nearInteract();
  if (ip) return `[E] ${ip.label}`;
  if (GAME.walking) { const d = Math.hypot(GAME.walker.x - P.x, GAME.walker.z - P.z); if (d < P.L / 2 + 3) return '[F] 차에 타기'; }
  return null;
}
function enterSky() {
  GAME.sky = { t: 0 }; S.stats.sky++;
  UI.toast('서울스카이 전망대 (지상 500m)에 올라왔어요!', 'good'); AUDIO.bell();
  UI.skyOverlay(true);
}
function exitSky() { GAME.sky = null; UI.skyOverlay(false); }

// =============================================================
//  경제: 자동차 상점
// =============================================================
function buyCar(id) {
  const d = CARS.find(c => c.id === id);
  if (S.cars.includes(id)) return;
  if (S.money < d.price) { UI.toast('돈이 부족해요', 'bad'); AUDIO.bad(); return; }
  S.money -= d.price; S.cars.push(id); AUDIO.coin();
  UI.toast(`${d.name} 구매 완료!`, 'good');
  selectCar(id);
  saveGame();
}
function selectCar(id) {
  if (!S.cars.includes(id)) return;
  S.car = id;
  if (!GAME.mission) {
    const P = GAME.player;
    const x = P.x, z = P.z, h = P.h;
    spawnOwnCar(x, z, h);
    if (GAME.walking) { GAME.walking = false; GAME.walker.mesh.visible = false; }
  }
  saveGame();
}
function paintCar(id, hex) {
  if (S.money < PAINT_COST) { UI.toast('돈이 부족해요', 'bad'); return; }
  S.money -= PAINT_COST; S.paint[id] = hex; AUDIO.coin();
  if (S.car === id && !GAME.mission) selectCar(id);
  saveGame();
}

// =============================================================
//  경제: 버스 제작 공장 & 시장
// =============================================================
function initMarket() {
  S.market = { demand: {}, hist: {}, t: 0 };
  for (const b of BUS_BODIES) { S.market.demand[b.id] = 0.9 + Math.random() * 0.25; S.market.hist[b.id] = [S.market.demand[b.id]]; }
}
function specCost(spec) {
  const b = BUS_BODIES.find(x => x.id === spec.body), e = BUS_ENGINES.find(x => x.id === spec.engine), i = BUS_INTERIORS.find(x => x.id === spec.interior);
  let c = b.cost + e.cost + i.cost;
  for (const o of spec.options) c += BUS_OPTIONS.find(x => x.id === o).cost;
  return c;
}
function specValue(spec) {
  const b = BUS_BODIES.find(x => x.id === spec.body), e = BUS_ENGINES.find(x => x.id === spec.engine), i = BUS_INTERIORS.find(x => x.id === spec.interior);
  let v = b.value + e.value + i.value;
  for (const o of spec.options) v += BUS_OPTIONS.find(x => x.id === o).value;
  return v;
}
function specTime(spec) {
  const b = BUS_BODIES.find(x => x.id === spec.body);
  return Math.round((b.time + spec.options.length * 3 + (spec.engine === 'h2' ? 12 : spec.engine === 'ev' ? 8 : 0)) * Math.pow(0.85, S.factory.auto));
}
function startBuild(spec) {
  const cost = specCost(spec);
  if (S.money < cost) { UI.toast('제작비가 부족해요', 'bad'); AUDIO.bad(); return false; }
  if (S.factory.queue.length >= S.factory.lines + 3) { UI.toast('대기열이 가득 찼어요', 'bad'); return false; }
  S.money -= cost; S.factory.spent += cost;
  S.factory.queue.push({ id: S.factory.nextId++, spec: JSON.parse(JSON.stringify(spec)), cost, dur: specTime(spec), start: 0 });
  AUDIO.coin(); UI.toast('버스 제작을 시작했어요!', 'good');
  tickFactory(0);
  saveGame();
  return true;
}
function tickFactory() {
  const F = S.factory, now = Date.now();
  // 시작
  let running = F.queue.filter(q => q.start > 0).length;
  for (const q of F.queue) if (!q.start && running < F.lines) { q.start = now; running++; }
  // 완료
  for (const q of F.queue.slice()) {
    if (q.start && now >= q.start + q.dur * 1000) {
      F.queue.splice(F.queue.indexOf(q), 1);
      const roll = 0.92 + Math.random() * 0.16 + F.quality * 0.04;
      const grade = roll > 1.1 ? 'S' : roll > 1.03 ? 'A' : roll > 0.96 ? 'B' : 'C';
      F.inv.push({ id: q.id, spec: q.spec, cost: q.cost, q: roll, grade, made: now });
      F.built++;
      UI.toast(`버스 제작 완료! (${BUS_BODIES.find(b => b.id === q.spec.body).name}, 품질 ${grade})`, 'good');
      AUDIO.fanfare();
      addXP(80);
      saveGame();
    }
  }
}
function salePrice(bus) {
  const d = S.market.demand[bus.spec.body] || 1;
  return Math.round(specValue(bus.spec) * d * bus.q * (1 + S.factory.quality * 0.05) * (1 + S.factory.rep / 250) / 1000) * 1000;
}
function sellBus(id, price, buyer) {
  const F = S.factory; const b = F.inv.find(x => x.id === id); if (!b) return;
  const p = price || salePrice(b);
  F.inv.splice(F.inv.indexOf(b), 1);
  S.money += p; F.sold++; F.revenue += p;
  F.rep = Math.min(100, F.rep + (b.grade === 'S' ? 2 : 1));
  F.history.unshift({ t: Date.now(), name: BUS_BODIES.find(x => x.id === b.spec.body).name, price: p, cost: b.cost, buyer: buyer || '중고버스 시장' });
  F.history = F.history.slice(0, 30);
  // 판매하면 해당 수요 감소
  S.market.demand[b.spec.body] = Math.max(0.6, S.market.demand[b.spec.body] - 0.04);
  AUDIO.coin(); UI.money(p, `버스 판매 (이익 ${won(p - b.cost)})`);
  addXP(100);
  saveGame();
}
function tickMarket(dt) {
  const M = S.market; M.t += dt;
  if (M.t > 20) {
    M.t = 0;
    for (const b of BUS_BODIES) {
      let d = M.demand[b.id];
      d += (Math.random() - 0.5) * 0.14 + (1.05 - d) * 0.08;
      d = clamp(d, 0.6, 1.55);
      M.demand[b.id] = d;
      M.hist[b.id].push(d); if (M.hist[b.id].length > 30) M.hist[b.id].shift();
    }
  }
  // 주문
  S.nextOrder -= dt;
  S.orders = S.orders.filter(o => {
    if (Date.now() > o.until) { S.factory.rep = Math.max(0, S.factory.rep - 2); UI.toast(`${o.company} 주문이 만료되었어요`, 'bad'); return false; }
    return true;
  });
  if (S.nextOrder <= 0 && S.orders.length < 3) { S.nextOrder = 60 + Math.random() * 70; makeOrder(); }
}
function makeOrder() {
  const lv = level();
  const bodies = BUS_BODIES.filter(b => b.lv <= lv + 1);
  const b = rpick(bodies);
  const color = rpick(BUS_COLORS.slice(0, 4));
  const opts = BUS_OPTIONS.filter(() => Math.random() < 0.3).map(o => o.id).slice(0, 2);
  const eng = Math.random() < 0.35 ? rpick(BUS_ENGINES.filter(e => e.lv <= lv + 1)).id : null;
  const qty = Math.random() < 0.7 ? 1 : 2;
  const spec = { body: b.id, engine: eng || 'diesel', interior: 'basic', color: color.id, options: opts };
  const unit = Math.round(specValue(spec) * (1.18 + Math.random() * 0.25) / 10000) * 10000;
  S.orders.push({ id: Date.now() + Math.floor(Math.random() * 1000), company: rpick(BUS_COMPANIES), body: b.id, color: color.id, engine: eng, options: opts, qty, unit, until: Date.now() + (6 + Math.random() * 5) * 60000 });
  UI.toast(`새 버스 주문 도착: ${S.orders[S.orders.length - 1].company}`, 'info');
}
function busMatches(bus, o) {
  if (bus.spec.body !== o.body || bus.spec.color !== o.color) return false;
  if (o.engine && bus.spec.engine !== o.engine) return false;
  for (const x of o.options) if (!bus.spec.options.includes(x)) return false;
  return true;
}
function fulfillOrder(oid) {
  const o = S.orders.find(x => x.id === oid); if (!o) return;
  const match = S.factory.inv.filter(b => busMatches(b, o));
  if (match.length < o.qty) { UI.toast(`조건에 맞는 버스가 ${o.qty - match.length}대 부족해요`, 'bad'); AUDIO.bad(); return; }
  for (let i = 0; i < o.qty; i++) sellBus(match[i].id, o.unit, o.company);
  S.factory.rep = Math.min(100, S.factory.rep + 5);
  S.orders.splice(S.orders.indexOf(o), 1);
  UI.toast(`${o.company} 납품 완료! 평판 +5`, 'good');
  saveGame();
}
function buyUpgrade(kind) {
  const F = S.factory;
  const cur = kind === 'lines' ? F.lines : F[kind];
  const arr = FACTORY_UPGRADES[kind];
  const cost = arr[kind === 'lines' ? cur : cur];
  if (cost === undefined) return;
  if (S.money < cost) { UI.toast('돈이 부족해요', 'bad'); AUDIO.bad(); return; }
  S.money -= cost; F.spent += cost;
  if (kind === 'lines') F.lines++; else F[kind]++;
  AUDIO.coin(); UI.toast('공장 업그레이드 완료!', 'good');
  saveGame();
}

// ---------------- 업적 ----------------
const ACH = [
  { id: 'first', name: '첫 운행', desc: '버스 노선 1회 완주', f: () => S.stats.missions >= 1 },
  { id: 'pax100', name: '시민의 발', desc: '승객 100명 태우기', f: () => S.stats.passengers >= 100 },
  { id: 'taxi10', name: '택시 기사', desc: '택시 손님 10명', f: () => S.stats.taxi >= 10 },
  { id: 'build1', name: '버스 제작자', desc: '버스 1대 제작', f: () => S.factory.built >= 1 },
  { id: 'sell5', name: '버스 판매왕', desc: '버스 5대 판매', f: () => S.factory.sold >= 5 },
  { id: 'rich', name: '버스 재벌', desc: '버스 판매 매출 5천만원', f: () => S.factory.revenue >= 50000000 },
  { id: 'sky', name: '서울 한눈에', desc: '서울스카이 전망대 방문', f: () => S.stats.sky >= 1 },
  { id: 'hyper', name: '꿈의 차', desc: '하이퍼카 GT 구매', f: () => S.cars.includes('hyper') },
  { id: 'all', name: '잠실 마스터', desc: '모든 노선 완주', f: () => ROUTES.every(r => S.routesDone[r.id]) },
  { id: 'cars', name: '수집가', desc: '자동차 5대 보유', f: () => S.cars.length >= 6 },
];
function checkAch() {
  for (const a of ACH) if (!S.ach[a.id] && a.f()) { S.ach[a.id] = Date.now(); addMoney(100000, `업적 달성: ${a.name}`); AUDIO.fanfare(); }
}
function closeMenus() { UI.closeAll(); }
