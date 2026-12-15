// =============================================================
//  보행자: 보도 네트워크 보행, 횡단보도 신호 대기, 광장/호수 산책, 승객
// =============================================================
'use strict';
const PEDS = { list: [], body: null, head: null, grid: new Map(), cell: 16, maxN: 0 };
const SHIRTS = [0xd23a32, 0x1f5fc6, 0xf2b705, 0x2e9e4f, 0xffffff, 0x222222, 0xe86aa6, 0x7b4fc9, 0xff7a1a, 0x8a8f98, 0x47a8e0, 0xc9a27e, 0x334455, 0xa0d8b3];
const WANDER = [
  { x0: 60, x1: 365, z0: 19, z1: 128, w: 5 },   // 롯데타워 광장
  { x0: -355, x1: -25, z0: 18, z1: 28, w: 1 },  // 롯데월드 앞
  { x0: -1340, x1: -1030, z0: -140, z1: 210, w: 1 }, // 종합운동장
  { x0: -980, x1: -640, z0: -580, z1: -330, w: 1 }, // 아시아공원
  { x0: -1300, x1: 1000, z0: -700, z1: -640, w: 1.2 }, // 한강공원
];

function initPeds(scene, n) {
  PEDS.maxN = n;
  const B = new GeoBuilder();
  B.box(-0.11, 0, 0, 0.17, 0.84, 0.2, 0x3a3f4a); B.box(0.11, 0, 0, 0.17, 0.84, 0.2, 0x3a3f4a);
  B.box(0, 0.84, 0, 0.5, 0.64, 0.3, 0xffffff);
  B.box(-0.31, 0.92, 0, 0.12, 0.55, 0.14, 0xffffff); B.box(0.31, 0.92, 0, 0.12, 0.55, 0.14, 0xffffff);
  const H = new GeoBuilder();
  H.box(0, 1.5, 0, 0.32, 0.34, 0.32, 0xf1c9a5); H.box(0, 1.78, 0.02, 0.34, 0.1, 0.36, 0x1d1510);
  PEDS.body = new THREE.InstancedMesh(B.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), n);
  PEDS.head = new THREE.InstancedMesh(H.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), n);
  PEDS.body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  PEDS.head.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  PEDS.body.frustumCulled = false; PEDS.head.frustumCulled = false;
  PEDS.body.castShadow = true;
  scene.add(PEDS.body); scene.add(PEDS.head);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const p = { i, x: 0, z: 0, h: 0, mode: 'off', speed: 1.2 + Math.random() * 0.5, phase: Math.random() * 6, scale: 0.92 + Math.random() * 0.16 };
    c.setHex(rpick(SHIRTS)); PEDS.body.setColorAt(i, c);
    PEDS.list.push(p);
  }
  PEDS.body.instanceColor.needsUpdate = true;
  // 마커 (택시 호출 표시)
}
function spawnAmbientPeds(netN, plazaN, lakeN) {
  // 네트워크 보행자
  const edges = MAP.edges.filter(e => !e.hw && !e.bridge);
  const ws = edges.map(e => {
    const a = MAP.nodes[e.a], b = MAP.nodes[e.b];
    const near = Math.hypot((a.x + b.x) / 2 - 170, (a.z + b.z) / 2 - 40);
    return e.len * (near < 500 ? 3 : 1) * (e.alley ? 2.2 : 1);
  });
  const tot = ws.reduce((a, b) => a + b, 0);
  let k = 0;
  for (let i = 0; i < netN; i++) {
    let r = Math.random() * tot, e = edges[0];
    for (let j = 0; j < edges.length; j++) { r -= ws[j]; if (r <= 0) { e = edges[j]; break; } }
    const p = PEDS.list[k++]; if (!p) return;
    setNet(p, e, Math.random() < 0.5 ? 1 : -1, rr2(e.s0, e.s1), Math.random() < 0.5 ? 1 : -1);
  }
  const wt = WANDER.reduce((a, b) => a + b.w, 0);
  for (let i = 0; i < plazaN; i++) {
    const p = PEDS.list[k++]; if (!p) return;
    let r = Math.random() * wt, R = WANDER[0];
    for (const W of WANDER) { r -= W.w; if (r <= 0) { R = W; break; } }
    p.mode = 'wander'; p.region = R; const q = wanderPoint(R); p.x = q.x; p.z = q.z; p.tx = p.x; p.tz = p.z; p.idle = Math.random() * 3;
  }
  for (let i = 0; i < lakeN; i++) {
    const p = PEDS.list[k++]; if (!p) return;
    p.mode = 'lake'; p.lake = LAKES[i % 2]; p.ang = Math.random() * Math.PI * 2; p.ring = 9 + Math.random() * 6; p.dir = Math.random() < 0.5 ? 1 : -1;
  }
  PEDS.ambientEnd = k;
}
function rr2(a, b) { return a + (b - a) * Math.random(); }
function wanderPoint(R) {
  for (let k = 0; k < 20; k++) {
    const x = rr2(R.x0, R.x1), z = rr2(R.z0, R.z1);
    if (queryColliders(x, z, 2).some(b => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1)) continue;
    if (inWater(x, z)) continue;
    return { x, z };
  }
  return { x: (R.x0 + R.x1) / 2, z: R.z0 + 1 };
}
function pedOff(e) { return e.alley ? e.half - 0.9 : e.half + 1.8; }
function setNet(p, e, side, s, dir) {
  p.mode = 'net'; p.e = e; p.side = side; p.s = s; p.dir = dir;
  const a = MAP.nodes[e.a], off = pedOff(e) + (Math.random() - 0.5) * (e.alley ? 0.6 : 1.4);
  p.off = off;
  p.x = a.x + e.dx * s - e.dz * off * side; p.z = a.z + e.dz * s + e.dx * off * side;
}
function netPos(e, s, side, off) {
  const a = MAP.nodes[e.a];
  return { x: a.x + e.dx * s - e.dz * off * side, z: a.z + e.dz * s + e.dx * off * side };
}
function pedArriveNode(p) {
  const nodeId = p.dir > 0 ? p.e.b : p.e.a;
  const node = MAP.nodes[nodeId];
  const opts = node.edges.filter(e => !e.hw && !e.bridge);
  if (!opts.length || node.deadEnd) { p.dir *= -1; return; }
  let ne = rpick(opts);
  if (ne === p.e && opts.length > 1 && Math.random() < 0.7) ne = rpick(opts.filter(e => e !== p.e));
  const out = ne.a === nodeId ? 1 : -1;
  const side = Math.random() < 0.5 ? 1 : -1;
  const s = out > 0 ? ne.s0 : ne.s1;
  const off = pedOff(ne);
  const Q = netPos(ne, s, side, off);
  // 건너야 하는 도로 판정
  const aP = Math.atan2(p.z - node.z, p.x - node.x), aQ = Math.atan2(Q.z - node.z, Q.x - node.x);
  const d = angDiff(aP, aQ);
  let crossAxis = null;
  for (const e of node.edges) {
    if (e.alley && !p.e.alley) continue;
    const o = e.a === nodeId ? 1 : -1;
    const ae = Math.atan2(e.dz * o, e.dx * o);
    const de = angDiff(aP, ae);
    if ((d > 0 && de > 0.02 && de < d - 0.02) || (d < 0 && de < -0.02 && de > d + 0.02)) {
      if (!e.alley) crossAxis = Math.abs(e.dx) > Math.abs(e.dz) ? 'EW' : 'NS';
    }
  }
  p.next = { e: ne, side, s, dir: out, off, Q };
  p.cross = crossAxis && node.signal ? { node, axis: crossAxis } : null;
  p.mode = p.cross ? 'wait' : 'cross';
  p.tx = Q.x; p.tz = Q.z;
}
function pedsNear(x, z, r) {
  const out = [];
  const c = PEDS.cell;
  for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
    for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
      const a = PEDS.grid.get(i * 7919 + j); if (a) for (const p of a) out.push(p);
    }
  return out;
}
function freePed() {
  for (let i = PEDS.ambientEnd || 0; i < PEDS.list.length; i++) if (PEDS.list[i].mode === 'off') return PEDS.list[i];
  // 부족하면 먼 일반 보행자 재활용
  const P = GAME.player;
  let best = null, bd = 0;
  for (const p of PEDS.list) if ((p.mode === 'net' || p.mode === 'wander') && !p.keep) {
    const d = Math.hypot(p.x - P.x, p.z - P.z); if (d > bd) { bd = d; best = p; }
  }
  return best;
}
function spawnPedAt(x, z, mode) {
  const p = freePed(); if (!p) return null;
  p.mode = mode || 'idle'; p.x = x; p.z = z; p.keep = true; p.cb = null; p.fall = 0;
  return p;
}
function releasePed(p) { p.mode = 'off'; p.keep = false; p.cb = null; if (p.marker) { p.marker.visible = false; } }
function pedGoto(p, x, z, cb, speed) { p.mode = 'goto'; p.tx = x; p.tz = z; p.cb = cb; p.gs = speed || 1.6; }

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
function moveTo(p, tx, tz, sp, dt) {
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return true;
  const st = Math.min(d, sp * dt);
  p.x += dx / d * st; p.z += dz / d * st;
  p.h = Math.atan2(dx, -dz);
  p.moving = true;
  return d <= sp * dt;
}
function updatePeds(dt, time) {
  const P = GAME.player;
  PEDS.grid.clear();
  const driving = P && !GAME.walking;
  const pc = driving ? P.circles.map((_, i) => P.circlePos(i)) : null;
  for (const p of PEDS.list) {
    p.moving = false;
    if (p.mode === 'off') continue;
    const sp = p.speed * (p.scare > 0 ? 2.6 : 1);
    if (p.scare > 0) p.scare -= dt;
    switch (p.mode) {
      case 'net': {
        p.s += p.dir * sp * dt;
        if ((p.dir > 0 && p.s >= p.e.s1 + (p.e.alley ? 1 : 0)) || (p.dir < 0 && p.s <= p.e.s0 - (p.e.alley ? 1 : 0))) pedArriveNode(p);
        else {
          const q = netPos(p.e, p.s, p.side, p.off);
          p.h = Math.atan2(q.x - p.x, -(q.z - p.z)); p.x = q.x; p.z = q.z; p.moving = true;
        }
        break;
      }
      case 'wait':
        if (pedCanCross(p.cross.node, p.cross.axis)) p.mode = 'cross';
        break;
      case 'cross':
        if (moveTo(p, p.tx, p.tz, sp * 1.15, dt)) { const n = p.next; p.e = n.e; p.side = n.side; p.s = n.s; p.dir = n.dir; p.off = n.off; p.mode = 'net'; }
        break;
      case 'wander':
        if (p.idle > 0) { p.idle -= dt; break; }
        if (moveTo(p, p.tx, p.tz, sp * 0.8, dt)) { const q = wanderPoint(p.region); p.tx = q.x; p.tz = q.z; p.idle = Math.random() * 4; }
        break;
      case 'lake': {
        const L = p.lake;
        p.ang += p.dir * sp * dt / ((L.rx + L.rz) / 2 + p.ring);
        const x = L.cx + Math.cos(p.ang) * (L.rx + p.ring), z = L.cz + Math.sin(p.ang) * (L.rz + p.ring);
        p.h = Math.atan2(x - p.x, -(z - p.z)); p.x = x; p.z = z; p.moving = true;
        break;
      }
      case 'goto':
        if (moveTo(p, p.tx, p.tz, p.gs, dt)) { const cb = p.cb; p.cb = null; p.mode = 'idle'; if (cb) cb(p); }
        break;
      case 'fallen':
        p.fall -= dt;
        if (p.fall <= 0) { p.mode = p.prevMode === 'net' ? 'net' : (p.keep ? 'idle' : 'wander'); if (p.mode === 'wander') { p.region = WANDER[0]; p.tx = p.x; p.tz = p.z; p.idle = 1; } }
        break;
    }
    // 플레이어 차량 충돌
    if (driving && !p.immune && p.mode !== 'fallen' && p.mode !== 'hidden') {
      for (const c of pc) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
        const r = P.radius + 0.45;
        if (d < r) {
          if (Math.abs(P.v) > 2.2) {
            p.prevMode = p.mode === 'net' ? 'net' : p.mode;
            if (p.mode === 'net' || p.mode === 'wander' || p.mode === 'lake') { p.prevMode = p.mode === 'net' ? 'net' : 'wander'; }
            p.mode = 'fallen'; p.fall = 3;
            p.x += dx / (d || 1) * (r - d + 0.6); p.z += dz / (d || 1) * (r - d + 0.6);
            GAME.onPedHit(p);
          } else { p.x += dx / (d || 1) * (r - d); p.z += dz / (d || 1) * (r - d); }
          break;
        }
      }
    }
    // 그리드
    const k = Math.floor(p.x / PEDS.cell) * 7919 + Math.floor(p.z / PEDS.cell);
    let a = PEDS.grid.get(k); if (!a) PEDS.grid.set(k, a = []); a.push(p);
  }
  // 렌더링
  const n = PEDS.list.length;
  for (let i = 0; i < n; i++) {
    const p = PEDS.list[i];
    if (p.mode === 'off' || p.mode === 'hidden' || (P && (Math.abs(p.x - P.x) > 330 || Math.abs(p.z - P.z) > 330))) {
      _s.set(0, 0, 0); _m4.makeScale(0, 0, 0);
    } else {
      p.phase += dt * (p.moving ? 9 : 0);
      const bob = p.moving ? Math.abs(Math.sin(p.phase)) * 0.07 : 0;
      if (p.mode === 'fallen') _e.set(-Math.PI / 2, -p.h, 0, 'YXZ'); else _e.set(0, -p.h + (p.moving ? Math.sin(p.phase) * 0.06 : 0), 0, 'YXZ');
      _q.setFromEuler(_e);
      _v.set(p.x, p.mode === 'fallen' ? 0.3 : 0.08 + bob, p.z);
      _s.set(p.scale, p.scale, p.scale);
      _m4.compose(_v, _q, _s);
    }
    PEDS.body.setMatrixAt(i, _m4); PEDS.head.setMatrixAt(i, _m4);
    if (p.marker) { p.marker.position.set(p.x, 3.2, p.z); }
  }
  PEDS.body.instanceMatrix.needsUpdate = true; PEDS.head.instanceMatrix.needsUpdate = true;
}
function scarePeds(x, z, r) { for (const p of pedsNear(x, z, r)) if (p.mode === 'net' || p.mode === 'wander' || p.mode === 'lake' || p.mode === 'wait') p.scare = 2; }
