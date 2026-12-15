// 지도: data/jamsil.json을 읽어 200m 칸별로 합친 메시를 만들고, 내 차 주변 칸만 보여 준다.
// (모양 계산은 scripts/에서 미리 끝냈다. 여기서는 숫자를 그리기용 배열로 옮기기만 한다)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CELL = 200;                 // 칸 크기(m)
const GROUP = 3;                  // 먼 건물 상자는 3×3칸(600m)씩 묶는다
const ROAD_Y = 0.06, MARK_Y = 0.09;
const DIST = { road: 900, mark: 320, detail: 450, far: 1800 };

const ROAD_COL = [0x4a4d52, 0x55585d, 0x6a6c70];
const BUILD_COL = [
  [0xe8e4da, 0xdcd6c8, 0xf0ece4],   // 아파트
  [0xa9b6c2, 0x8f9eab, 0xc4ccd4],   // 상가·사무
  [0xc9a98a, 0xb8977a, 0xd6c0a6],   // 주택
  [0xd9cfbf, 0xc4b8a4, 0xe2dccf],   // 학교·공공
  [0xbfbcb4, 0xaeaba3, 0xcfccc4],   // 기타
];

const _c = new THREE.Color();
// 그리기용 배열 모음: 위치·색 (색인 없음)
class Buf {
  constructor() { this.p = []; this.c = []; }
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, col, up = true) {
    // 위를 보는 면이 앞면이 되도록 감는 방향을 맞춘다
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if ((ny > 0) === up) this.p.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    else this.p.push(ax, ay, az, cx, cy, cz, bx, by, bz);
    _c.setHex(col);
    for (let i = 0; i < 3; i++) this.c.push(_c.r, _c.g, _c.b);
  }
  // 세로 벽: a→b 방향의 오른쪽(바깥)을 보게
  wall(ax, az, bx, bz, y0, y1, col) {
    this.p.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
    _c.setHex(col);
    for (let i = 0; i < 6; i++) this.c.push(_c.r, _c.g, _c.b);
  }
  geometry() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    this.p = this.c = null;
    return g;
  }
}

export async function loadMap() {
  const res = await fetch(new URL('../data/jamsil.json', import.meta.url));
  if (!res.ok) throw new Error('지도 파일을 읽지 못했습니다: ' + res.status);
  return res.json();
}

export function buildMap(scene, data) {
  const cells = new Map(), groups = new Map();
  const cellOf = (x, z) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = i + ',' + j;
    let c = cells.get(k);
    if (!c) { c = { i, j, cx: (i + 0.5) * CELL, cz: (j + 0.5) * CELL, road: new Buf(), mark: new Buf(), bld: new Buf(), meshes: {} }; cells.set(k, c); }
    return c;
  };
  const groupOf = (x, z) => {
    const i = Math.floor(x / (CELL * GROUP)), j = Math.floor(z / (CELL * GROUP)), k = i + ',' + j;
    let g = groups.get(k);
    if (!g) {
      g = { x0: i * CELL * GROUP, z0: j * CELL * GROUP, far: new Buf(), cells: [], mesh: null };
      groups.set(k, g);
    }
    return g;
  };

  const mats = {
    road: new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    mark: new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
    bld: new THREE.MeshLambertMaterial({ vertexColors: true }),
    water: new THREE.MeshLambertMaterial({ color: 0x5b8fbf, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    park: new THREE.MeshLambertMaterial({ color: 0x8db87a, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  };

  // ---- 도로: 꺾이는 곳은 마이터로 이어 틈이 없게 ----
  const elevated = [];   // 높이 있는 선분 (차 높이 찾기용)
  for (const r of data.roads) {
    const p = r.p, n = p.length / 2, hw = r.w / 2;
    const ys = r.y;
    const Lx = new Float32Array(n), Lz = new Float32Array(n), Rx = new Float32Array(n), Rz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = p[i * 2], z = p[i * 2 + 1];
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let d1x = x - p[a * 2], d1z = z - p[a * 2 + 1], d2x = p[b * 2] - x, d2z = p[b * 2 + 1] - z;
      let l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
      if (l1 < 1e-3) { d1x = d2x; d1z = d2z; l1 = l2; }
      if (l2 < 1e-3) { d2x = d1x; d2z = d1z; l2 = l1; }
      l1 = l1 || 1; l2 = l2 || 1;
      const n1x = -d1z / l1, n1z = d1x / l1, n2x = -d2z / l2, n2z = d2x / l2;
      let mx = n1x + n2x, mz = n1z + n2z;
      const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const s = hw / Math.max(0.35, mx * n2x + mz * n2z);
      Lx[i] = x + mx * s; Lz[i] = z + mz * s; Rx[i] = x - mx * s; Rz[i] = z - mz * s;
    }
    const col = ROAD_COL[r.c];
    for (let i = 0; i < n - 1; i++) {
      const y0 = (ys ? ys[i] : 0) + ROAD_Y, y1 = (ys ? ys[i + 1] : 0) + ROAD_Y;
      const c = cellOf((p[i * 2] + p[i * 2 + 2]) / 2, (p[i * 2 + 1] + p[i * 2 + 3]) / 2);
      c.road.tri(Lx[i], y0, Lz[i], Rx[i], y0, Rz[i], Lx[i + 1], y1, Lz[i + 1], col);
      c.road.tri(Rx[i], y0, Rz[i], Rx[i + 1], y1, Rz[i + 1], Lx[i + 1], y1, Lz[i + 1], col);
      if (ys && (ys[i] > 0.3 || ys[i + 1] > 0.3)) {
        // 다리 옆면과 아랫면 (밑으로 지나갈 때 보이도록)
        const t = 1.2, sc = 0x8a8c8f;
        c.road.wall(Lx[i + 1], Lz[i + 1], Lx[i], Lz[i], y1 - t, y1, sc);
        c.road.wall(Lx[i], Lz[i], Lx[i + 1], Lz[i + 1], y0 - t, y0, sc);
        c.road.wall(Rx[i], Rz[i], Rx[i + 1], Rz[i + 1], y0 - t, y0, sc);
        c.road.wall(Rx[i + 1], Rz[i + 1], Rx[i], Rz[i], y1 - t, y1, sc);
        c.road.tri(Lx[i], y0 - t, Lz[i], Rx[i], y0 - t, Rz[i], Lx[i + 1], y1 - t, Lz[i + 1], sc, false);
        c.road.tri(Rx[i], y0 - t, Rz[i], Rx[i + 1], y1 - t, Rz[i + 1], Lx[i + 1], y1 - t, Lz[i + 1], sc, false);
      }
      if (ys && (ys[i] > 0.05 || ys[i + 1] > 0.05)) {
        elevated.push({ ax: p[i * 2], az: p[i * 2 + 1], bx: p[i * 2 + 2], bz: p[i * 2 + 3], ay: ys[i], by: ys[i + 1], hw });
      }
    }
    addMarkings(r, cellOf);
  }

  // ---- 교차로 바닥: 도로와 같은 색 원판을 깔아 틈을 덮는다 ----
  const J = data.junctions;
  for (let k = 0; k < J.length; k += 4) {
    const x = J[k], z = J[k + 1], r = J[k + 2], y = J[k + 3] + ROAD_Y, c = cellOf(x, z);
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
      c.road.tri(x, y, z, x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r, ROAD_COL[0]);
    }
  }

  // ---- 건물: 가까이는 실제 모양, 멀리는 단순한 상자 ----
  data.buildings.forEach((b, bi) => {
    const p = b.p, n = p.length / 2;
    let cx = 0, cz = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = p[i * 2], z = p[i * 2 + 1];
      cx += x; cz += z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    cx /= n; cz /= n;
    const pal = BUILD_COL[b.k] || BUILD_COL[4];
    const wallCol = pal[(bi * 7) % 3], roofCol = darker(wallCol);
    const c = cellOf(cx, cz), g = groupOf(cx, cz);
    if (!g.cells.includes(c)) g.cells.push(c);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      c.bld.wall(p[j * 2], p[j * 2 + 1], p[i * 2], p[i * 2 + 1], 0, b.h, wallCol);
    }
    const t = b.i;
    for (let i = 0; i < t.length; i += 3) {
      c.bld.tri(p[t[i] * 2], b.h, p[t[i] * 2 + 1], p[t[i + 1] * 2], b.h, p[t[i + 1] * 2 + 1], p[t[i + 2] * 2], b.h, p[t[i + 2] * 2 + 1], roofCol);
    }
    // 먼 곳용 상자 (옆면 4개 + 지붕)
    const f = g.far;
    f.wall(x0, z1, x1, z1, 0, b.h, wallCol); f.wall(x1, z1, x1, z0, 0, b.h, wallCol);
    f.wall(x1, z0, x0, z0, 0, b.h, wallCol); f.wall(x0, z0, x0, z1, 0, b.h, wallCol);
    f.tri(x0, b.h, z0, x1, b.h, z0, x1, b.h, z1, roofCol);
    f.tri(x0, b.h, z0, x1, b.h, z1, x0, b.h, z1, roofCol);
  });

  // ---- 메시 만들기 ----
  let maxTris = 0;
  for (const c of cells.values()) {
    for (const kind of ['road', 'mark', 'bld']) {
      const geo = c[kind].geometry();
      if (!geo) continue;
      const m = new THREE.Mesh(geo, mats[kind]);
      m.matrixAutoUpdate = false;
      m.visible = false;
      c.meshes[kind] = m;
      scene.add(m);
      maxTris += geo.attributes.position.count / 3;
    }
    c.road = c.mark = c.bld = null;
  }
  for (const g of groups.values()) {
    const geo = g.far.geometry();
    g.far = null;
    if (!geo) continue;
    g.mesh = new THREE.Mesh(geo, mats.bld);
    g.mesh.matrixAutoUpdate = false;
    g.mesh.visible = false;
    scene.add(g.mesh);
  }
  // 물·공원은 지도 전체에 한 덩어리씩
  for (const [list, mat, y] of [[data.water, mats.water, 0.03], [data.parks, mats.park, 0.02]]) {
    const b = new Buf();
    for (const a of list) {
      const p = a.p, t = a.i;
      for (let i = 0; i < t.length; i += 3) b.tri(p[t[i] * 2], y, p[t[i] * 2 + 1], p[t[i + 1] * 2], y, p[t[i + 1] * 2 + 1], p[t[i + 2] * 2], y, p[t[i + 2] * 2 + 1], 0xffffff);
    }
    const geo = b.geometry();
    if (geo) { const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; scene.add(m); }
  }
  scene.add(makeTower(data.tower));

  // ---- 높이 있는 도로 찾기용 50m 격자 ----
  const EG = 50, egrid = new Map();
  for (const s of elevated) {
    const i0 = Math.floor((Math.min(s.ax, s.bx) - s.hw) / EG), i1 = Math.floor((Math.max(s.ax, s.bx) + s.hw) / EG);
    const j0 = Math.floor((Math.min(s.az, s.bz) - s.hw) / EG), j1 = Math.floor((Math.max(s.az, s.bz) + s.hw) / EG);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i + ',' + j; if (!egrid.has(k)) egrid.set(k, []); egrid.get(k).push(s);
    }
  }

  // 차가 서 있을 높이: 지금 높이와 이어지는 다리·고가 위면 그 높이, 아니면 땅(0)
  function heightAt(x, z, curY) {
    const list = egrid.get(Math.floor(x / EG) + ',' + Math.floor(z / EG));
    if (!list) return 0;
    let best = 0, bd = 1.0; // 지금 높이에서 1m 안에 이어지는 면만 (밑을 지날 때 위로 올라가지 않게)
    for (const s of list) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz;
      if (L2 < 1e-4) continue;
      const t = ((x - s.ax) * dx + (z - s.az) * dz) / L2;
      if (t < 0 || t > 1) continue;
      const px = s.ax + dx * t - x, pz = s.az + dz * t - z;
      if (px * px + pz * pz > (s.hw + 0.5) * (s.hw + 0.5)) continue;
      const h = s.ay + (s.by - s.ay) * t, d = Math.abs(h - curY);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  // ---- 보이기/숨기기: 0.2초마다 또는 20m 넘게 움직였을 때 ----
  let lastX = 1e9, lastZ = 1e9, timer = 0;
  function update(x, z, dt) {
    timer += dt;
    if (timer < 0.2 && Math.abs(x - lastX) + Math.abs(z - lastZ) < 20) return;
    timer = 0; lastX = x; lastZ = z;
    for (const g of groups.values()) {
      const S = CELL * GROUP;
      const dx = Math.max(g.x0 - x, 0, x - (g.x0 + S)), dz = Math.max(g.z0 - z, 0, z - (g.z0 + S));
      const d = Math.hypot(dx, dz);
      g.near = d < DIST.detail;
      if (g.mesh) g.mesh.visible = !g.near && d < DIST.far;
    }
    for (const c of cells.values()) {
      const d = Math.hypot(c.cx - x, c.cz - z);
      const m = c.meshes;
      if (m.road) m.road.visible = d < DIST.road;
      if (m.mark) m.mark.visible = d < DIST.mark;
      if (m.bld) m.bld.visible = groups.get(Math.floor(c.cx / (CELL * GROUP)) + ',' + Math.floor(c.cz / (CELL * GROUP))).near;
    }
  }

  // 품질 조절: 자세한 건물·먼 건물 상자를 보여 줄 거리
  function setDistances(detail, far) { DIST.detail = detail; DIST.far = far; lastX = 1e9; }

  return { update, heightAt, setDistances, start: data.start, cells: cells.size, groups: groups.size, tris: maxTris };
}

function darker(hex) { _c.setHex(hex).multiplyScalar(0.82); return _c.getHex(); }

// ---- 차선: 왕복은 가운데 노란 선(대로는 두 줄), 차로 사이는 흰 점선. 교차로 바닥 안은 비운다 ----
function addMarkings(r, cellOf) {
  if (r.ln === 0) return;
  const p = r.p, n = p.length / 2, ys = r.y, hw = r.w / 2;
  const lines = [];
  const laneW = r.o ? r.w / r.ln : (hw - 0.3) / r.ln;
  // 버스 전용차로(대로 맨 오른쪽 차로)는 파란 실선으로 나눈다
  const bus = k => r.c === 0 && r.ln >= 2 && k === r.ln - 1;
  const lineAt = (off, k) => bus(k) ? { off, col: 0x2f6fe0, w: 0.3 } : { off, col: 0xf2f2f2, dash: true };
  if (r.o) {
    for (let k = 1; k < r.ln; k++) lines.push(lineAt(-hw + k * laneW, k));
  } else {
    if (r.c === 0) { lines.push({ off: 0.2, col: 0xf2c200 }, { off: -0.2, col: 0xf2c200 }); }
    else lines.push({ off: 0, col: 0xf2c200 });
    for (let k = 1; k < r.ln; k++) lines.push(lineAt(0.3 + k * laneW, k), lineAt(-0.3 - k * laneW, k));
  }
  // 전체 길이
  let total = 0;
  const segL = new Float32Array(n);
  for (let i = 1; i < n; i++) { segL[i] = Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); total += segL[i]; }
  const s0 = r.t[0] + 1, s1 = total - r.t[1] - 1;
  if (s1 - s0 < 4) return;
  let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    const L = segL[i + 1];
    if (L < 0.01) continue;
    const ax = p[i * 2], az = p[i * 2 + 1], dx = (p[i * 2 + 2] - ax) / L, dz = (p[i * 2 + 3] - az) / L;
    const nx = -dz, nz = dx;
    const ya = (ys ? ys[i] : 0) + MARK_Y, yb = (ys ? ys[i + 1] : 0) + MARK_Y;
    for (const ln of lines) {
      const hwM = ln.w ? ln.w / 2 : 0.08;
      // 이 선분에서 칠할 구간들 [u0, u1] (선분 안 거리)
      const parts = [];
      if (ln.dash) {
        // 3m 칠하고 5m 비움 (도로 전체 기준 위치로 맞춘다)
        let s = Math.ceil((acc - s0) / 8) * 8 + s0;
        for (; s < acc + L; s += 8) parts.push([s - acc, s - acc + 3]);
      } else parts.push([0, L]);
      for (let [u0, u1] of parts) {
        u0 = Math.max(u0, s0 - acc, 0); u1 = Math.min(u1, s1 - acc, L);
        if (u1 - u0 < 0.3) continue;
        const x0 = ax + dx * u0 + nx * ln.off, z0 = az + dz * u0 + nz * ln.off;
        const x1 = ax + dx * u1 + nx * ln.off, z1 = az + dz * u1 + nz * ln.off;
        const y0 = ya + (yb - ya) * (u0 / L), y1 = ya + (yb - ya) * (u1 / L);
        const c = cellOf((x0 + x1) / 2, (z0 + z1) / 2);
        c.mark.tri(x0 + nx * hwM, y0, z0 + nz * hwM, x0 - nx * hwM, y0, z0 - nz * hwM, x1 + nx * hwM, y1, z1 + nz * hwM, ln.col);
        c.mark.tri(x0 - nx * hwM, y0, z0 - nz * hwM, x1 - nx * hwM, y1, z1 - nz * hwM, x1 + nx * hwM, y1, z1 + nz * hwM, ln.col);
      }
    }
    acc += L;
  }
}

// ---- 롯데월드타워: 둥근 모서리 사각 기둥이 위로 갈수록 가늘어져 뾰족하게 (약 555m) ----
function makeTower(t) {
  const H = t.h, body = H * 0.9, S0 = 34, RINGS = 14, CORNER = 4;
  const ringPts = s => {
    const pts = [], rc = s * 0.38;
    for (let q = 0; q < 4; q++) {
      const cx = (q === 0 || q === 3 ? 1 : -1) * (s - rc), cz = (q < 2 ? 1 : -1) * (s - rc);
      const a0 = q * Math.PI / 2;
      for (let k = 0; k <= CORNER; k++) {
        const a = a0 + k / CORNER * Math.PI / 2;
        pts.push([cx + Math.cos(a) * rc, cz + Math.sin(a) * rc]);
      }
    }
    return pts;
  };
  const pos = [];
  let prev = null, prevY = 0;
  for (let r = 0; r <= RINGS; r++) {
    const y = body * r / RINGS;
    const s = S0 * (1 - 0.7 * Math.pow(r / RINGS, 1.6));
    const ring = ringPts(s);
    if (prev) {
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        pos.push(prev[i][0], prevY, prev[i][1], ring[j][0], y, ring[j][1], prev[j][0], prevY, prev[j][1]);
        pos.push(prev[i][0], prevY, prev[i][1], ring[i][0], y, ring[i][1], ring[j][0], y, ring[j][1]);
      }
    }
    prev = ring; prevY = y;
  }
  // 꼭대기: 뾰족하게
  for (let i = 0; i < prev.length; i++) {
    const j = (i + 1) % prev.length;
    pos.push(prev[i][0], prevY, prev[i][1], 0, H, 0, prev[j][0], prevY, prev[j][1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const base = new THREE.CylinderGeometry(S0 * 1.25, S0 * 1.25, 6, 20).translate(0, 3, 0).toNonIndexed();
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const geo = mergeGeometries([g, base]);
  geo.computeVertexNormals();
  // 멀리서도 보이는 랜드마크라 안개를 적용하지 않는다
  const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0xc6d3de, specular: 0x8899aa, shininess: 60, fog: false }));
  m.position.set(t.x, 0, t.z);
  m.updateMatrix();
  m.matrixAutoUpdate = false;
  return m;
}
