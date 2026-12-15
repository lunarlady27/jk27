// 놀이: 목적지 운전 · 자유 운전 · 버스 미션, 길찾기, 지도 글씨, 목적지 표시
import * as THREE from 'three';

// ---------- 길찾기 (도로 그래프, 다익스트라) ----------
export function createRouter(data) {
  const roads = data.roads, N = data.nodes.length / 2;
  const len = roads.map(r => { let L = 0; for (let i = 2; i < r.p.length; i += 2) L += Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]); return L; });
  const out = Array.from({ length: N }, () => []);
  roads.forEach((r, i) => {
    const cost = len[i] * (r.c === 2 ? 1.6 : r.c === 1 ? 1.15 : 1); // 큰길을 더 좋아한다
    out[r.n[0]].push({ i, to: r.n[1], cost, fwd: true });
    if (!r.o) out[r.n[1]].push({ i, to: r.n[0], cost, fwd: false });
  });
  // 가장 가까운 도로 위 점
  const G = 60, grid = new Map();
  roads.forEach((r, i) => {
    for (let k = 0; k < r.p.length - 2; k += 2) {
      const n = Math.ceil(Math.hypot(r.p[k + 2] - r.p[k], r.p[k + 3] - r.p[k + 1]) / G) + 1;
      for (let j = 0; j <= n; j++) {
        const x = r.p[k] + (r.p[k + 2] - r.p[k]) * j / n, z = r.p[k + 1] + (r.p[k + 3] - r.p[k + 1]) * j / n;
        const key = Math.floor(x / G) + ',' + Math.floor(z / G);
        let l = grid.get(key); if (!l) grid.set(key, l = new Set());
        l.add(i * 4096 + k / 2);
      }
    }
  });
  function nearest(x, z) {
    let best = null, bd = Infinity;
    const gx = Math.floor(x / G), gz = Math.floor(z / G);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = grid.get((gx + a) + ',' + (gz + b)); if (!l) continue;
      for (const code of l) {
        const i = Math.floor(code / 4096), k = (code % 4096) * 2, p = roads[i].p;
        const ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az, L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < bd) {
          let u = 0; for (let j = 2; j <= k; j += 2) u += Math.hypot(p[j] - p[j - 2], p[j + 1] - p[j - 1]);
          bd = d; best = { i, k, u: u + Math.sqrt(L2) * t, d, fx: dx / Math.sqrt(L2), fz: dz / Math.sqrt(L2) };
        }
      }
    }
    return best;
  }
  // 도로 i 위 u에서 끝 쪽(fwd) 또는 처음 쪽으로 가는 점들
  function partial(i, u, toEnd, outPts) {
    const p = roads[i].p;
    let acc = 0;
    const pts = [];
    for (let k = 0; k < p.length; k += 2) {
      if (k > 0) acc += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      pts.push([p[k], p[k + 1], acc]);
    }
    const sel = toEnd ? pts.filter(q => q[2] > u) : pts.filter(q => q[2] < u).reverse();
    for (const q of sel) outPts.push(q[0], q[1]);
  }
  // (x,z, 방향 h)에서 목표 점까지의 길 → [x,z,...]
  function route(x, z, h, gx, gz) {
    const s = nearest(x, z), g = nearest(gx, gz);
    if (!s || !g) return null;
    const fx = Math.sin(h), fz = Math.cos(h);
    const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), prevEdge = new Array(N);
    const heap = [];
    const push = (n, d) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const rs = roads[s.i], Ls = len[s.i], facing = s.fx * fx + s.fz * fz;
    const startCost = { [rs.n[1]]: Ls - s.u + (facing < -0.3 ? 150 : 0) };
    if (!rs.o) startCost[rs.n[0]] = s.u + (facing > 0.3 ? 150 : 0);
    for (const n in startCost) { const nn = +n; if (startCost[n] < dist[nn]) { dist[nn] = startCost[n]; push(nn, dist[nn]); } }
    const rg = roads[g.i], Lg = len[g.i];
    const goalCost = { [rg.n[0]]: g.u };
    if (!rg.o) goalCost[rg.n[1]] = Lg - g.u;
    while (heap.length) {
      const [d, n] = pop();
      if (d > dist[n]) continue;
      for (const e of out[n]) {
        const nd = d + e.cost;
        if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = n; prevEdge[e.to] = e; push(e.to, nd); }
      }
    }
    let bestNode = -1, bestCost = Infinity;
    for (const n in goalCost) { const c = dist[+n] + goalCost[n]; if (c < bestCost) { bestCost = c; bestNode = +n; } }
    const pts = [x, z];
    // 같은 도로 위에서 바로 갈 수 있으면 곧장
    if (s.i === g.i && (g.u > s.u || !rs.o) && Math.abs(g.u - s.u) < bestCost) {
      partial(s.i, s.u, g.u > s.u, pts);
      const filtered = []; // 목표를 지나친 점은 버린다
      for (let k = 2; k < pts.length; k += 2) { const q = pts.slice(k, k + 2); filtered.push(q); }
      const res = [x, z];
      let acc = 0, lx = x, lz = z, limit = Math.abs(g.u - s.u);
      for (const [qx, qz] of filtered) { acc += Math.hypot(qx - lx, qz - lz); if (acc > limit) break; res.push(qx, qz); lx = qx; lz = qz; }
      res.push(gx, gz);
      return res;
    }
    if (bestNode < 0 || !isFinite(bestCost)) return null;
    const chain = [];
    for (let n = bestNode; prev[n] >= 0; n = prev[n]) chain.push(prevEdge[n]);
    chain.reverse();
    // 출발 도로에서 첫 점까지
    const firstNode = chain.length ? (chain[0].fwd ? roads[chain[0].i].n[0] : roads[chain[0].i].n[1]) : bestNode;
    partial(s.i, s.u, firstNode === rs.n[1], pts);
    for (const e of chain) {
      const p = roads[e.i].p;
      if (e.fwd) for (let k = 0; k < p.length; k += 2) pts.push(p[k], p[k + 1]);
      else for (let k = p.length - 2; k >= 0; k -= 2) pts.push(p[k], p[k + 1]);
    }
    // 목표 도로: bestNode에서 g.u까지
    const p = roads[g.i].p;
    const ptsG = [];
    let acc = 0;
    for (let k = 0; k < p.length; k += 2) { if (k > 0) acc += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]); ptsG.push([p[k], p[k + 1], acc]); }
    const sel = bestNode === rg.n[0] ? ptsG.filter(q => q[2] < g.u) : ptsG.filter(q => q[2] > g.u).reverse();
    for (const q of sel) pts.push(q[0], q[1]);
    pts.push(gx, gz);
    return pts;
  }
  return { route, nearest, length: len };
}

// ---------- 지도 글씨 (실제 장소 이름은 여기서만) ----------
export function makeLabel(text, color = '#ffffff') {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  ctx.font = "700 44px 'Noto Sans KR', sans-serif";
  const w = Math.ceil(ctx.measureText(text).width) + 40;
  cv.width = w; cv.height = 72;
  ctx.font = "700 44px 'Noto Sans KR', sans-serif";
  ctx.fillStyle = 'rgba(20,28,38,0.78)';
  ctx.beginPath(); ctx.roundRect(0, 0, w, 72, 16); ctx.fill();
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 38);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false }));
  s.scale.set(w / 72 * 9, 9, 1);
  s.userData.aspect = w / 72;
  return s;
}

export function addPlaceLabels(scene, data) {
  const list = [];
  for (const p of data.places) {
    const s = makeLabel(p.name);
    s.position.set(p.lx, p.name === '롯데월드타워' ? 140 : 32, p.lz);
    scene.add(s);
    list.push(s);
  }
  // 멀어져도 읽을 수 있게 거리에 따라 크기를 조금 키운다
  return function update(camera) {
    for (const s of list) {
      const d = s.position.distanceTo(camera.position);
      const k = Math.max(9, d * 0.035);
      s.scale.set(s.userData.aspect * k, k, 1);
    }
  };
}

// ---------- 목적지 기둥 ----------
export function makeGoalMarker(scene) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, 70, 20, 1, true).translate(0, 35, 0),
    new THREE.MeshBasicMaterial({ color: 0x33c3ff, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false })
  );
  m.visible = false;
  scene.add(m);
  return m;
}

// ---------- 버스 정류장: 지붕 있는 쉼터 + 기다리는 사람들(InstancedMesh) ----------
export function makeBusStops(scene, data, stops) {
  const g = new THREE.Group();
  const roof = new THREE.MeshLambertMaterial({ color: 0x2e7d4f }), glass = new THREE.MeshLambertMaterial({ color: 0x9fc3d6, transparent: true, opacity: 0.6 });
  const pole = new THREE.MeshLambertMaterial({ color: 0x6b6f75 });
  const people = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.25, 1.2, 6).translate(0, 0.6, 0),
    new THREE.MeshLambertMaterial(), 16 * stops.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6).translate(0, 1.4, 0), new THREE.MeshLambertMaterial({ color: 0xe8c39e }), 16 * stops.length);
  people.count = heads.count = 0;
  people.frustumCulled = heads.frustumCulled = false;
  const shirt = [0x2b5fa8, 0xc0392b, 0x2e8b57, 0xf2b705, 0x6c3483, 0x34495e, 0xe67e22];
  const _o = new THREE.Object3D(), _c = new THREE.Color();
  const zones = [];
  for (const s of stops) {
    // 도로 오른쪽 길가에 쉼터
    const fx = Math.sin(s.h), fz = Math.cos(s.h), rx = -fz, rz = fx, off = s.side;
    const sx = s.x + rx * off, sz = s.z + rz * off;
    const shelter = new THREE.Group();
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.15, 1.8), roof); b1.position.y = 2.6;
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.4, 0.08), glass); b2.position.set(0, 1.3, 0.85);
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), pole); p1.position.set(-2.1, 1.3, -0.8);
    const p2 = p1.clone(); p2.position.x = 2.1;
    shelter.add(b1, b2, p1, p2);
    shelter.position.set(sx, 0, sz);
    shelter.rotation.y = Math.atan2(rx, rz) + Math.PI;
    g.add(shelter);
    // 정차 구역 (노란 사각형)
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(4, 14).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }));
    const zx = s.x + rx * (off - 2.6), zz = s.z + rz * (off - 2.6);
    zone.position.set(zx, 0.12, zz); zone.rotation.y = Math.atan2(fx, fz);
    zone.visible = false;
    g.add(zone);
    zones.push({ zone, sx, sz, rx, rz, fx, fz, zx, zz });
  }
  scene.add(g, people, heads);
  // 정류장마다 기다리는 사람 수 → 사람 모양 배치
  function setWaiting(counts) {
    let n = 0;
    counts.forEach((cnt, si) => {
      const z = zones[si];
      for (let k = 0; k < cnt; k++) {
        const a = (k - cnt / 2) * 0.6;
        _o.position.set(z.sx + z.fx * a - z.rx * 0.2, 0, z.sz + z.fz * a - z.rz * 0.2);
        _o.rotation.set(0, Math.atan2(-z.rx, -z.rz), 0); _o.updateMatrix();
        people.setMatrixAt(n, _o.matrix); heads.setMatrixAt(n, _o.matrix);
        people.setColorAt(n, _c.setHex(shirt[(si * 5 + k) % shirt.length]));
        n++;
      }
    });
    people.count = heads.count = n;
    people.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    if (people.instanceColor) people.instanceColor.needsUpdate = true;
  }
  function highlight(i) { zones.forEach((z, k) => { z.zone.visible = k === i; }); }
  function dispose() { scene.remove(g, people, heads); }
  return { zones, setWaiting, highlight, dispose };
}

// ---------- 버스 노선: 4곳을 차례로 (도로 오른쪽에 정류장) ----------
export function busRoute(data) {
  const order = ['잠실역', '롯데월드타워', '석촌호수', '잠실종합운동장'];
  return order.map(name => data.places.find(p => p.name === name)).filter(Boolean).map((p, i) => {
    const road = nearestRoadWidth(data, p.x, p.z);
    return { name: p.name, x: p.x, z: p.z, h: p.h, side: road / 2 + 1.5, board: i === 3 ? 0 : 3 + ((i * 7) % 5) };
  });
}
function nearestRoadWidth(data, x, z) {
  let best = 10, bd = Infinity;
  for (const r of data.roads) for (let k = 0; k < r.p.length; k += 2) {
    const d = Math.abs(r.p[k] - x) + Math.abs(r.p[k + 1] - z);
    if (d < bd) { bd = d; best = r.w; }
  }
  return best;
}
