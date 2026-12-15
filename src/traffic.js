// 다른 차와 신호등: 내 주변 400m 안에서만 최대 40대, 차선 따라 달리고 앞차와 거리 유지, 빨간불 정지
import * as THREE from 'three';
import { carGeometries, LAMP } from './car.js';
import { busGeometries } from './bus.js';

const RADIUS = 400;               // 이 안에서만 다른 차가 달린다
const SPAWN_MIN = 140;            // 새 차는 이보다 멀리서 나타난다 (눈앞에서 갑자기 생기지 않게)
const GREEN = 30, YELLOW = 3, CYCLE = (GREEN + YELLOW) * 2;
const SPEED = [50 / 3.6, 40 / 3.6, 25 / 3.6];  // 도로 종류별 바라는 속도
const HALF = { car: 2.25, bus: 5.5 };  // 차 길이의 절반
const BUS_SPEED = 40 / 3.6;
// 버스 전용차로: 대로(2차로 이상)의 맨 오른쪽 차로. 버스만 달리고 다른 차는 쓰지 않는다
const busLane = e => e.r.c === 0 && e.ln >= 2;
const COLORS = [0xf2f2f2, 0x1c1c1c, 0x9aa3ad, 0x2b4a7a, 0x8a1d1d, 0xdedad0, 0x3b5b3b, 0x5a5f66, 0xc8a24a, 0x2d6fb5];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
const _pt = { x: 0, z: 0, y: 0, fx: 0, fz: 1 };

export function createTraffic(scene, data) {
  const roads = data.roads;
  // ---- 길 준비 (불러올 때 한 번) ----
  const R = roads.map(r => {
    const n = r.p.length / 2, cum = new Float32Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(r.p[i * 2] - r.p[i * 2 - 2], r.p[i * 2 + 1] - r.p[i * 2 - 1]);
    return { r, cum, L: cum[n - 1], ln: Math.max(1, r.ln) };
  });
  const nodeCount = data.nodes.length / 2;
  const out = Array.from({ length: nodeCount }, () => []);   // 점에서 나가는 (도로, 방향)
  R.forEach((e, i) => {
    out[e.r.n[0]].push({ i, dir: 1 });
    if (!e.r.o) out[e.r.n[1]].push({ i, dir: -1 });
  });
  // 신호: 점 → 묶음
  const sigOf = new Int32Array(nodeCount).fill(-1);
  const groups = data.signals.map((s, gi) => {
    for (const n of s.n) sigOf[n] = gi;
    return { axis: s.a, offset: (gi * 17.3) % CYCLE, phase: -1 };
  });
  // 차가 나타날 자리 찾기용 100m 격자
  const G = 100, grid = new Map();
  R.forEach((e, i) => {
    const p = e.r.p;
    for (let k = 0; k < p.length; k += 2) {
      const key = Math.floor(p[k] / G) + ',' + Math.floor(p[k + 1] / G);
      let l = grid.get(key); if (!l) grid.set(key, l = []);
      if (l[l.length - 1] !== i) l.push(i);
    }
  });

  // 도로 e 위, 진행 방향 dir, 차로 lane, 진행 거리 s 의 점 → _pt
  function lanePoint(e, dir, lane, s) {
    const r = e.r, p = r.p, cum = e.cum;
    let u = dir > 0 ? s : e.L - s;
    u = Math.max(0, Math.min(e.L, u));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= u) lo = mid; else hi = mid; }
    const segL = cum[hi] - cum[lo] || 1, t = (u - cum[lo]) / segL;
    const ax = p[lo * 2], az = p[lo * 2 + 1], bx = p[hi * 2], bz = p[hi * 2 + 1];
    let fx = (bx - ax) / segL, fz = (bz - az) / segL;
    if (dir < 0) { fx = -fx; fz = -fz; }
    const hw = r.w / 2;
    const off = r.o ? -hw + (lane + 0.5) * r.w / e.ln : (r.ln === 0 ? r.w / 4 : 0.3 + (lane + 0.5) * (hw - 0.3) / e.ln);
    _pt.x = ax + (bx - ax) * t - fz * off;   // 오른쪽 = (-fz, fx)
    _pt.z = az + (bz - az) * t + fx * off;
    _pt.y = r.y ? r.y[lo] + (r.y[hi] - r.y[lo]) * t : 0;
    _pt.fx = fx; _pt.fz = fz;
    return _pt;
  }
  const trimAt = (e, dir, atEnd) => (dir > 0) === atEnd ? e.r.t[1] : e.r.t[0];
  const endNode = (e, dir) => dir > 0 ? e.r.n[1] : e.r.n[0];

  function signalState(gi, fx, fz, time) {
    const g = groups[gi];
    const tt = (time + g.offset) % CYCLE;
    const alongMain = Math.abs(fx * Math.cos(g.axis) - fz * Math.sin(g.axis)) < 0.7071; // 큰길 방향과 나란한가
    const t = alongMain ? tt : (tt + GREEN + YELLOW) % CYCLE;
    return t < GREEN ? 0 : t < GREEN + YELLOW ? 1 : 2; // 0 초록, 1 노랑, 2 빨강
  }

  // ---- 그리기: 같은 모양은 InstancedMesh ----
  const MAX = 40;
  const geo = carGeometries();
  const mk = (g, mat) => {
    const m = new THREE.InstancedMesh(g, mat, MAX);
    m.count = 0; m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
    return m;
  };
  const im = {
    body: mk(geo.body, new THREE.MeshLambertMaterial()),
    cabin: mk(geo.cabin, new THREE.MeshLambertMaterial({ color: 0x1b2631 })),
    wheels: mk(geo.wheels, new THREE.MeshLambertMaterial({ color: 0x1a1a1a })),
    head: mk(geo.head, new THREE.MeshBasicMaterial()),
    tail: mk(geo.tail, new THREE.MeshBasicMaterial()),
  };
  const MAXB = 6, bgeo = busGeometries();
  const mkB = (g, mat) => { const m = new THREE.InstancedMesh(g, mat, MAXB); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
  const ib = {
    body: mkB(bgeo.body, new THREE.MeshLambertMaterial({ color: 0x2f9a56 })),
    cabin: mkB(bgeo.cabin, new THREE.MeshLambertMaterial({ color: 0x1b2631 })),
    wheels: mkB(bgeo.wheels, new THREE.MeshLambertMaterial({ color: 0x1a1a1a })),
    head: mkB(bgeo.head, new THREE.MeshBasicMaterial()),
    tail: mkB(bgeo.tail, new THREE.MeshBasicMaterial()),
  };
  for (let i = 0; i < MAXB; i++) { ib.head.setColorAt(i, LAMP.headOff); ib.tail.setColorAt(i, LAMP.tailOff); }
  for (let i = 0; i < MAX; i++) { im.body.setColorAt(i, _c.setHex(COLORS[i % COLORS.length])); im.head.setColorAt(i, LAMP.headOff); im.tail.setColorAt(i, LAMP.tailOff); }

  const signalView = buildSignalMeshes(scene, data, R, sigOf, groups, lanePoint, trimAt);

  // ---- 차 ----
  const cars = [];
  let maxCars = MAX, spawnTimer = 0, time = 0, lightsOn = false;
  let seed = 12345;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function trySpawn(px, pz, minD, bus) {
    const a = rnd() * Math.PI * 2, d = minD + rnd() * (RADIUS - 20 - minD);
    const cx = px + Math.cos(a) * d, cz = pz + Math.sin(a) * d;
    const list = grid.get(Math.floor(cx / G) + ',' + Math.floor(cz / G));
    if (!list) return;
    const i = list[Math.floor(rnd() * list.length)], e = R[i];
    if (e.L < 20 || (bus && !busLane(e))) return;
    const dir = e.r.o || rnd() < 0.5 ? 1 : -1;
    const lane = bus ? e.ln - 1 : Math.floor(rnd() * (busLane(e) ? e.ln - 1 : e.ln));
    const s = e.r.t[0] + 2 + rnd() * Math.max(1, e.L - e.r.t[0] - e.r.t[1] - 4);
    const p = lanePoint(e, dir, lane, s);
    const dd = Math.hypot(p.x - px, p.z - pz);
    if (dd < minD || dd > RADIUS - 10) return;
    for (const o of cars) if (Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < (bus ? 24 : 14)) return;
    const v0 = bus ? BUS_SPEED : SPEED[e.r.c] * (0.85 + rnd() * 0.3);
    cars.push({ e: i, dir, lane, s, v: v0 * 0.7, v0, x: p.x, z: p.z, y: p.y, fx: p.fx, fz: p.fz, turn: null, braking: false, color: cars.length, bus: !!bus, half: bus ? HALF.bus : HALF.car });
  }

  // 길 끝에서 다음 길 고르기 + 교차로를 지나는 곡선
  function beginTurn(c) {
    const e = R[c.e], node = endNode(e, c.dir);
    const here = lanePoint(e, c.dir, c.lane, c.s);
    const x0 = here.x, z0 = here.z, y0 = here.y, f0x = here.fx, f0z = here.fz;
    const opts = out[node].filter(o => !(o.i === c.e && o.dir === -c.dir));
    if (!opts.length) return false;
    // 곧은 길을 더 자주 고른다
    let total = 0;
    const w = opts.map(o => {
      const ne = R[o.i], q = lanePoint(ne, o.dir, 0, Math.min(ne.L, 5));
      const dot = q.fx * f0x + q.fz * f0z;
      let wt = dot > 0.7 ? 3 : dot > -0.3 ? 1 : 0.15;
      if (c.bus) wt *= busLane(ne) ? 6 : 0.3;   // 버스는 버스 차로가 있는 큰길로
      total += wt; return wt;
    });
    let pick = rnd() * total, k = 0;
    while (pick > w[k] && k < w.length - 1) pick -= w[k++];
    const o = opts[k], ne = R[o.i];
    const lane = c.bus ? ne.ln - 1 : Math.min(c.lane, busLane(ne) ? ne.ln - 2 : ne.ln - 1);
    const s1 = Math.min(ne.L * 0.5, trimAt(ne, o.dir, false) + 1);
    const q = lanePoint(ne, o.dir, lane, s1);
    const chord = Math.hypot(q.x - x0, q.z - z0), kk = chord * 0.45;
    c.turn = {
      x0, z0, y0, x1: x0 + f0x * kk, z1: z0 + f0z * kk, x2: q.x - q.fx * kk, z2: q.z - q.fz * kk, x3: q.x, z3: q.z, y3: q.y,
      len: Math.max(0.5, chord * 1.15), t: 0, ne: o.i, nd: o.dir, nl: lane, ns: s1,
    };
    return true;
  }

  function update(dt, player, playerKind) {
    time += dt;
    const px = player.x, pz = player.z;
    // 신호등 불빛: 바뀔 때만 색을 고친다
    signalView.update(time, signalState);

    // 넘치는 차·먼 차 없애기, 모자라면 새로 만들기
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      if (Math.abs(c.x - px) + Math.abs(c.z - pz) > (RADIUS + 30) * 1.42 || Math.hypot(c.x - px, c.z - pz) > RADIUS + 30 || cars.length > maxCars) {
        cars[i] = cars[cars.length - 1]; cars.pop();
      }
    }
    spawnTimer -= dt;
    if (cars.length < maxCars && spawnTimer <= 0) {
      let nb = 0; for (const c of cars) if (c.bus) nb++;
      const wantB = Math.min(MAXB, Math.round(maxCars / 7));
      for (let k = 0; k < 4 && cars.length < maxCars; k++) trySpawn(px, pz, time < 2 ? 25 : SPAWN_MIN, nb < wantB && k === 0);
      spawnTimer = time < 3 ? 0 : 0.25;
    }

    const pfx = Math.sin(player.h), pfz = Math.cos(player.h), pHalf = playerKind === 'bus' ? 5.5 : 2.2;
    for (const c of cars) {
      // 앞차(다른 차·내 차) 찾기
      let gap = 1e9, lv = 0;
      const rx = -c.fz, rz = c.fx;
      for (const o of cars) {
        if (o === c) continue;
        const dx = o.x - c.x, dz = o.z - c.z;
        if (Math.abs(dx) > 50 || Math.abs(dz) > 50) continue;
        const along = dx * c.fx + dz * c.fz;
        if (along <= 0 || along > 50) continue;
        if (Math.abs(dx * rx + dz * rz) > 1.7 || Math.abs(o.y - c.y) > 2.5) continue;
        const g = along - c.half - o.half;
        if (g < gap) { gap = g; lv = o.v * (o.fx * c.fx + o.fz * c.fz); }
      }
      {
        const dx = px - c.x, dz = pz - c.z;
        const along = dx * c.fx + dz * c.fz;
        if (along > 0 && along < 60 && Math.abs(dx * rx + dz * rz) < 2.2 && Math.abs(player.y - c.y) < 2.5) {
          const g = along - c.half - pHalf;
          if (g < gap) { gap = g; lv = player.v * (pfx * c.fx + pfz * c.fz); }
        }
      }
      // 신호: 빨간불(또는 멈출 수 있는 노란불)이면 정지선을 앞차처럼 본다
      if (!c.turn) {
        const e = R[c.e], node = endNode(e, c.dir), gi = sigOf[node];
        if (gi >= 0) {
          const stop = e.L - trimAt(e, c.dir, true) - 2 - c.s;
          if (stop > -0.5 && stop < 80) {
            const st = signalState(gi, c.fx, c.fz, time);
            if (st === 2 || (st === 1 && stop > c.v * c.v / 8)) { if (stop < gap) { gap = Math.max(0.01, stop); lv = 0; } }
          }
        }
      }
      // 앞차와 거리 유지 (간단한 IDM)
      const A = 1.8, B = 3;
      let acc = A * (1 - Math.pow(c.v / c.v0, 4));
      if (gap < 1e8) {
        const ss = 2.5 + c.v * 1.3 + c.v * (c.v - lv) / (2 * Math.sqrt(A * B));
        acc -= A * Math.pow(Math.max(ss, 0) / Math.max(gap, 0.1), 2);
      }
      acc = Math.max(-9, Math.min(A, acc));
      c.v = Math.max(0, c.v + acc * dt);
      c.braking = acc < -0.6 || (c.v < 0.5 && gap < 10);

      // 움직이기
      if (!c.turn) {
        c.s += c.v * dt;
        const e = R[c.e];
        if (c.s >= e.L - trimAt(e, c.dir, true) - 0.5) {
          if (!beginTurn(c)) { c.v = 0; c.dead = true; continue; }
        } else {
          const p = lanePoint(e, c.dir, c.lane, c.s);
          c.x = p.x; c.z = p.z; c.y = p.y; c.fx = p.fx; c.fz = p.fz;
        }
      }
      if (c.turn) {
        const T = c.turn;
        T.t += c.v * dt / T.len;
        if (T.t >= 1) {
          c.e = T.ne; c.dir = T.nd; c.lane = T.nl; c.s = T.ns; c.turn = null;
          const p = lanePoint(R[c.e], c.dir, c.lane, c.s);
          c.x = p.x; c.z = p.z; c.y = p.y; c.fx = p.fx; c.fz = p.fz;
          c.v0 = c.bus ? BUS_SPEED : SPEED[R[c.e].r.c] * (0.85 + rnd() * 0.3);
        } else {
          const t = T.t, u = 1 - t;
          const a = u * u * u, b = 3 * u * u * t, cc = 3 * u * t * t, d = t * t * t;
          c.x = a * T.x0 + b * T.x1 + cc * T.x2 + d * T.x3;
          c.z = a * T.z0 + b * T.z1 + cc * T.z2 + d * T.z3;
          c.y = T.y0 + (T.y3 - T.y0) * t;
          const dx = 3 * u * u * (T.x1 - T.x0) + 6 * u * t * (T.x2 - T.x1) + 3 * t * t * (T.x3 - T.x2);
          const dz = 3 * u * u * (T.z1 - T.z0) + 6 * u * t * (T.z2 - T.z1) + 3 * t * t * (T.z3 - T.z2);
          const l = Math.hypot(dx, dz);
          if (l > 1e-4) { c.fx = dx / l; c.fz = dz / l; }
        }
      }
    }
    for (let i = cars.length - 1; i >= 0; i--) if (cars[i].dead) { cars[i] = cars[cars.length - 1]; cars.pop(); }
  }

  // 화면에 옮기기 (그리기 직전 한 번)
  function sync() {
    let n = 0, nb = 0;
    for (const c of cars) {
      _p.set(c.x, c.y, c.z);
      _q.setFromAxisAngle(_up, Math.atan2(c.fx, c.fz));
      _m.compose(_p, _q, _s);
      const set = c.bus ? ib : im, i = c.bus ? nb++ : n++;
      if (c.bus && i >= MAXB) { nb--; continue; }
      for (const k in set) set[k].setMatrixAt(i, _m);
      if (!c.bus) im.body.setColorAt(i, _c.setHex(COLORS[c.color % COLORS.length]));
      set.tail.setColorAt(i, c.braking ? LAMP.tailOn : (lightsOn ? _c.copy(LAMP.tailOff).lerp(LAMP.tailOn, 0.4) : LAMP.tailOff));
      set.head.setColorAt(i, lightsOn ? LAMP.headOn : LAMP.headOff);
    }
    for (const [set, cnt] of [[im, n], [ib, nb]]) for (const k in set) {
      set[k].count = cnt;
      set[k].instanceMatrix.needsUpdate = true;
      if (set[k].instanceColor) set[k].instanceColor.needsUpdate = true;
    }
  }

  // 내 차가 다른 차와 부딪히면 밀어내고 속도를 줄인다 (차를 원 몇 개로 본다)
  const OB_CAR = [-1.1, 1.1], OB_BUS = [-4.2, -1.4, 1.4, 4.2];
  function collidePlayer(player) {
    const L = player.spec.L, n = player.kind === 'bus' ? 5 : 2;
    const pfx = Math.sin(player.h), pfz = Math.cos(player.h);
    let hit = false;
    for (const c of cars) {
      if (Math.abs(c.x - player.x) > 16 || Math.abs(c.z - player.z) > 16 || Math.abs(c.y - player.y) > 2) continue;
      for (let a = 0; a < n; a++) {
        const oa = (a / (n - 1) - 0.5) * (L - 2);
        const ax = player.x + pfx * oa, az = player.z + pfz * oa;
        for (const ob of c.bus ? OB_BUS : OB_CAR) {
          const bx = c.x + c.fx * ob, bz = c.z + c.fz * ob;
          const dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz), min = player.kind === 'bus' ? 2.3 : 1.9;
          if (d < min && d > 1e-3) {
            const push = (min - d);
            player.x += dx / d * push; player.z += dz / d * push;
            hit = true;
          }
        }
      }
    }
    if (hit) player.v *= 0.6;
    return hit;
  }

  return {
    update, sync, collidePlayer,
    setMax(n) { maxCars = Math.min(MAX, n); },
    setLights(on) { lightsOn = on; },
    reset() { cars.length = 0; time = 0; },
    get count() { return cars.length; },
    get max() { return maxCars; },
    cars,
  };
}

// ---- 신호등: 기둥·머리·불빛 3개를 InstancedMesh로 ----
function buildSignalMeshes(scene, data, R, sigOf, groups, lanePoint, trimAt) {
  const heads = [];   // { gi, x, z, rot, fx, fz }
  R.forEach(e => {
    for (const dir of e.r.o ? [1] : [1, -1]) {
      const node = dir > 0 ? e.r.n[1] : e.r.n[0], gi = sigOf[node];
      if (gi < 0 || e.L < 15) continue;
      const s = e.L - trimAt(e, dir, true) - 1;
      const p = lanePoint(e, dir, 0, s);
      const off = e.r.w / 2 + 1.2 - (e.r.o ? e.r.w / e.ln / 2 : 0.3 + (e.r.w / 2 - 0.3) / e.ln / 2);
      heads.push({ gi, x: p.x - p.fz * off, z: p.z + p.fx * off, y: p.y, rot: Math.atan2(p.fx, p.fz) + Math.PI, fx: p.fx, fz: p.fz });
    }
  });
  const n = heads.length;
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.12, 5.2, 6).translate(0, 2.6, 0), new THREE.MeshLambertMaterial({ color: 0x55595e }), Math.max(1, n));
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 1.3, 0.35).translate(0, 5.6, 0), new THREE.MeshLambertMaterial({ color: 0x222428 }), Math.max(1, n));
  const lamps = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 10).translate(0, 0, 0.18), new THREE.MeshBasicMaterial(), Math.max(1, n * 3));
  const _o = new THREE.Object3D();
  heads.forEach((h, i) => {
    _o.position.set(h.x, h.y, h.z); _o.rotation.set(0, h.rot, 0); _o.updateMatrix();
    pole.setMatrixAt(i, _o.matrix); head.setMatrixAt(i, _o.matrix);
    for (let k = 0; k < 3; k++) {
      _o.position.set(h.x, h.y + 6.0 - k * 0.4, h.z); _o.updateMatrix();
      lamps.setMatrixAt(i * 3 + k, _o.matrix);
      lamps.setColorAt(i * 3 + k, _c.setHex(0x222222));
    }
  });
  pole.count = head.count = n; lamps.count = n * 3;
  for (const m of [pole, head, lamps]) { m.frustumCulled = false; scene.add(m); }
  const ON = [0xff3030, 0xffc400, 0x22dd66], OFF = 0x2a2a2a; // 위부터 빨강·노랑·초록
  const last = new Int8Array(n).fill(-1);
  return {
    update(time, signalState) {
      let changed = false;
      for (let i = 0; i < n; i++) {
        const h = heads[i], st = signalState(h.gi, h.fx, h.fz, time);
        if (st === last[i]) continue;
        last[i] = st; changed = true;
        const lit = st === 2 ? 0 : st === 1 ? 1 : 2;
        for (let k = 0; k < 3; k++) lamps.setColorAt(i * 3 + k, _c.setHex(k === lit ? ON[k] : OFF));
      }
      if (changed && lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
    },
  };
}
