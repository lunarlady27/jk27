// 지도 가공 본체: OSM 요소 → 게임용 지도(미터 좌표, 소수점 1자리)
import { ShapeUtils, Vector2 } from 'three';

export const ORIGIN = { lat: 37.5133, lon: 127.1001 }; // 잠실역 사거리 = (0, 0)
const KX = 111320 * Math.cos(ORIGIN.lat * Math.PI / 180), KZ = 110574;
// x = 동쪽(m), z = 남쪽(m)
export const toXZ = (lat, lon) => [(lon - ORIGIN.lon) * KX, -(lat - ORIGIN.lat) * KZ];
export const toLatLon = (x, z) => [ORIGIN.lat - z / KZ, ORIGIN.lon + x / KX];
const r1 = v => Math.round(v * 10) / 10;

// 도로 종류: 0 대로(20m), 1 일반(10m), 2 골목(6m)
const ROAD_CLASS = {
  motorway: 0, trunk: 0, primary: 0,
  motorway_link: 1, trunk_link: 1, primary_link: 1, secondary: 1, secondary_link: 1,
  tertiary: 1, tertiary_link: 1, unclassified: 1,
  residential: 2, living_street: 2,
};
const WIDTH = [20, 10, 6];
const WIDTH_ONEWAY = [10, 7, 6];   // 한 방향 도로(왕복 대로가 둘로 나뉜 것)는 절반 폭
const MERGE = 3;                   // 도로 끝 합치기 거리(m)
const BRIDGE_H = 6;                // 다리·고가 높이(층마다)
const MIN_BRIDGE = 30;             // 이보다 짧은 다리는 땅 높이로
const RAMP_GRADE = 0.06;           // 오르내림 경사(6%)
export const TOWER = { lat: 37.51254, lon: 127.10249, h: 555 };

const smooth = t => t * t * (3 - 2 * t);
const isOneway = t => ['yes', '1', 'true', '-1'].includes(t.oneway) || t.junction === 'roundabout' ||
  (t.highway === 'motorway' && t.oneway !== 'no');

export function buildMap(elements, bbox, source) {
  const [xmin, zmin] = toXZ(bbox.n, bbox.w), [xmax, zmax] = toXZ(bbox.s, bbox.e);
  const inside = (x, z, m = 0) => x >= xmin - m && x <= xmax + m && z >= zmin - m && z <= zmax + m;

  // ---------- 1. 도로 조각 읽기 (지도 밖은 잘라냄) ----------
  const nodes = new Map();         // id → {x, z}
  const edgeNode = new Set();      // 지도 가장자리에서 잘린 끝
  const runs = [];                 // {ids, cls, oneway, bridge, layer}
  for (const el of elements) {
    if (el.type !== 'way' || !el.tags || !(el.tags.highway in ROAD_CLASS) || !el.geometry) continue;
    const t = el.tags;
    if (t.area === 'yes' || (t.tunnel && t.tunnel !== 'no') || t.covered === 'yes') continue;
    const props = { cls: ROAD_CLASS[t.highway], oneway: isOneway(t), bridge: !!t.bridge && t.bridge !== 'no', layer: Math.max(1, parseInt(t.layer) || 1) };
    let ids = el.nodes.slice(), geo = el.geometry.slice();
    if (t.oneway === '-1') { ids.reverse(); geo.reverse(); }
    let cur = [];
    let prev = null;
    // 지도 경계를 지나는 곳에는 경계 위에 새 점을 만들어 거기서 자른다
    const boundaryNode = (a, b2, tag) => {
      const t = clipT(a, b2, xmin, zmin, xmax, zmax);
      const id = `b${el.id}_${tag}`;
      nodes.set(id, { x: a[0] + (b2[0] - a[0]) * t, z: a[1] + (b2[1] - a[1]) * t });
      edgeNode.add(id);
      return id;
    };
    for (let i = 0; i < ids.length; i++) {
      const pt = toXZ(geo[i].lat, geo[i].lon);
      const ins = inside(pt[0], pt[1]);
      if (ins) {
        if (!nodes.has(ids[i])) nodes.set(ids[i], { x: pt[0], z: pt[1] });
        if (cur.length === 0 && prev) cur.push(boundaryNode(pt, prev, i + 'in'));
        cur.push(ids[i]);
      } else if (cur.length) {
        cur.push(boundaryNode(prev, pt, i + 'out'));
        runs.push({ ids: cur, ...props });
        cur = [];
      }
      prev = pt;
    }
    if (cur.length > 1) runs.push({ ids: cur, ...props });
  }

  const degree = () => {
    const d = new Map();
    for (const r of runs) for (let i = 0; i < r.ids.length; i++) {
      const k = r.ids[i];
      d.set(k, (d.get(k) || 0) + (i === 0 || i === r.ids.length - 1 ? 1 : 2));
    }
    return d;
  };
  const deadEnds = d => { let n = 0; for (const [k, v] of d) if (v === 1 && !edgeNode.has(k)) n++; return n; };

  // ---------- 2. 끊긴 끝 합치기: 3m 안의 점에 붙이고, 안 되면 3m 안의 도로 위에 붙인다 ----------
  let deg = degree();
  const deadEndsBefore = deadEnds(deg);
  const grid = new Map(), G = 10;
  const gkey = (x, z) => Math.floor(x / G) + ',' + Math.floor(z / G);
  for (const [id, p] of nodes) { const k = gkey(p.x, p.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id); }
  const near = (p, fn) => {
    const cx = Math.floor(p.x / G), cz = Math.floor(p.z / G);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const id of grid.get((cx + i) + ',' + (cz + j)) || []) fn(id);
  };
  const alias = new Map();
  const neighborsOf = new Map();
  for (const r of runs) for (let i = 0; i < r.ids.length; i++) {
    const s = neighborsOf.get(r.ids[i]) || new Set();
    if (i > 0) s.add(r.ids[i - 1]);
    if (i < r.ids.length - 1) s.add(r.ids[i + 1]);
    neighborsOf.set(r.ids[i], s);
  }
  const taken = new Set();
  for (const [id, v] of deg) {
    if (v !== 1 || edgeNode.has(id) || alias.has(id) || taken.has(id)) continue;
    const p = nodes.get(id);
    let best = null, bd = MERGE;
    near(p, o => {
      if (o === id || alias.has(o) || neighborsOf.get(id).has(o)) return;
      const q = nodes.get(o), d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) { bd = d; best = o; }
    });
    if (best !== null) { alias.set(id, best); taken.add(best); }
  }
  for (const r of runs) {
    r.ids = r.ids.map(id => alias.get(id) ?? id).filter((id, i, a) => i === 0 || id !== a[i - 1]);
  }
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].ids.length < 2) runs.splice(i, 1);

  // T자 붙이기: 남은 끊긴 끝을 3m 안의 도로 선분 위로 옮겨 그 도로에 끼워 넣는다
  deg = degree();
  const segGrid = new Map();
  runs.forEach((r, ri) => {
    for (let i = 0; i < r.ids.length - 1; i++) {
      const a = nodes.get(r.ids[i]), b = nodes.get(r.ids[i + 1]);
      const x0 = Math.floor((Math.min(a.x, b.x) - MERGE) / G), x1 = Math.floor((Math.max(a.x, b.x) + MERGE) / G);
      const z0 = Math.floor((Math.min(a.z, b.z) - MERGE) / G), z1 = Math.floor((Math.max(a.z, b.z) + MERGE) / G);
      if ((x1 - x0) * (z1 - z0) > 400) continue;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const k = x + ',' + z; if (!segGrid.has(k)) segGrid.set(k, []); segGrid.get(k).push([ri, r.ids[i], r.ids[i + 1]]);
      }
    }
  });
  const inserts = [];
  for (const [id, v] of deg) {
    if (v !== 1 || edgeNode.has(id)) continue;
    const p = nodes.get(id);
    let best = null, bd = MERGE;
    for (const [ri, ia, ib] of segGrid.get(gkey(p.x, p.z)) || []) {
      if (ia === id || ib === id) continue;
      const a = nodes.get(ia), b = nodes.get(ib);
      const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
      if (L2 < 0.01) continue;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2));
      const qx = a.x + dx * t, qz = a.z + dz * t, d = Math.hypot(p.x - qx, p.z - qz);
      if (d < bd) { bd = d; best = { ri, ia, ib, qx, qz }; }
    }
    if (best) inserts.push({ id, ...best });
  }
  for (const s of inserts) {
    const r = runs[s.ri];
    const i = r.ids.findIndex((v, k) => v === s.ia && r.ids[k + 1] === s.ib);
    if (i < 0) continue;
    const p = nodes.get(s.id); p.x = s.qx; p.z = s.qz;
    r.ids.splice(i + 1, 0, s.id);
  }
  deg = degree();

  // ---------- 3. 조각난 길 이어 붙이기: 교차로(갈림길)에서 교차로까지 한 줄로 ----------
  const segs = [], adj = new Map();
  const key = r => `${r.cls}|${r.oneway}|${r.bridge}|${r.layer}`;
  for (const r of runs) for (let i = 0; i < r.ids.length - 1; i++) {
    const s = { a: r.ids[i], b: r.ids[i + 1], r, k: key(r) };
    segs.push(s);
    for (const n of [s.a, s.b]) { if (!adj.has(n)) adj.set(n, []); adj.get(n).push(segs.length - 1); }
  }
  const isStop = n => {
    const l = adj.get(n);
    return l.length !== 2 || segs[l[0]].k !== segs[l[1]].k || edgeNode.has(n);
  };
  const seen = new Uint8Array(segs.length);
  const edges = [];
  const walk = (start, si) => {
    const ids = [start];
    let cur = start, s = si, forward = segs[si].a === start;
    for (;;) {
      seen[s] = 1;
      const next = segs[s].a === cur ? segs[s].b : segs[s].a;
      ids.push(next);
      if (next === start || isStop(next)) break;
      const ns = adj.get(next).find(o => o !== s && !seen[o]);
      if (ns === undefined) break;
      cur = next; s = ns;
    }
    const r = segs[si].r;
    if (r.oneway && !forward) ids.reverse();
    edges.push({ ids, cls: r.cls, oneway: r.oneway, bridge: r.bridge, layer: r.layer });
  };
  for (const [n, l] of adj) if (isStop(n)) for (const si of l) if (!seen[si]) walk(n, si);
  segs.forEach((s, si) => { if (!seen[si]) walk(s.a, si); });

  // ---------- 4. 다리·고가 높이: 다리는 일정 높이, 이어진 길에서 부드럽게 오르내림 ----------
  const P = id => nodes.get(id);
  const edgesAt = new Map();
  edges.forEach((e, ei) => {
    e.len = 0;
    for (let i = 1; i < e.ids.length; i++) e.len += Math.hypot(P(e.ids[i]).x - P(e.ids[i - 1]).x, P(e.ids[i]).z - P(e.ids[i - 1]).z);
    e.y = new Array(e.ids.length).fill(0);
    e.H = e.bridge && e.len >= MIN_BRIDGE ? BRIDGE_H * e.layer : 0;
    if (e.H) e.y.fill(e.H);
    for (const n of [e.ids[0], e.ids[e.ids.length - 1]]) { if (!edgesAt.has(n)) edgesAt.set(n, []); edgesAt.get(n).push(ei); }
  });
  // 끝점 n에서 바깥으로 나가는 방향
  const outDir = (e, atStart) => {
    const a = P(e.ids[atStart ? 0 : e.ids.length - 1]), b = P(e.ids[atStart ? 1 : e.ids.length - 2]);
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return [(b.x - a.x) / L, (b.z - a.z) / L];
  };
  const ramp = (H, d) => d * RAMP_GRADE >= H ? 0 : H * smooth(1 - d * RAMP_GRADE / H);
  edges.forEach((e, ei) => {
    if (!e.H) return;
    for (const atStart of [true, false]) {
      let n = e.ids[atStart ? 0 : e.ids.length - 1];
      let [dx, dz] = outDir(e, atStart); dx = -dx; dz = -dz; // 다리에서 나가는 방향
      let from = ei, dist = 0;
      for (let guard = 0; guard < 20 && dist * RAMP_GRADE < e.H; guard++) {
        let best = -1, bc = 0.6, bStart = true; // 53도 안쪽으로 이어지는 길만
        for (const oi of edgesAt.get(n) || []) {
          if (oi === from) continue;
          const o = edges[oi], st = o.ids[0] === n;
          const [ox, oz] = outDir(o, st);
          const c = ox * dx + oz * dz;
          if (c > bc) { bc = c; best = oi; bStart = st; }
        }
        if (best < 0 || edges[best].H) break; // 이어지는 길이 없거나 또 다리면 끝
        const o = edges[best];
        (o.ramps ||= []).push({ fromStart: bStart, d0: dist, H: e.H });
        const d = dist + o.len;
        const order = bStart ? o.ids.map((_, i) => i) : o.ids.map((_, i) => o.ids.length - 1 - i);
        dist = d; from = best;
        n = o.ids[order[order.length - 1]];
        [dx, dz] = outDir(o, !bStart); dx = -dx; dz = -dz;
      }
    }
  });

  // 오르내림 길은 8m마다 점을 넣고 높이를 매겨 부드럽게
  for (const e of edges) {
    if (!e.ramps) continue;
    const pts = e.ids.map(id => [P(id).x, P(id).z]);
    const out = [pts[0]], keep = [0];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      const L = Math.hypot(bx - ax, bz - az), k = Math.floor(L / 8);
      for (let j = 1; j < k; j++) out.push([ax + (bx - ax) * j / k, az + (bz - az) * j / k]), keep.push(-1);
      out.push(pts[i]); keep.push(i);
    }
    let s = 0;
    const along = out.map((p, i) => (i && (s += Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1])), s));
    e.pts = out;
    e.y = along.map(a => Math.max(0, ...e.ramps.map(r => ramp(r.H, r.d0 + (r.fromStart ? a : e.len - a)))));
  }

  // ---------- 5. 교차로 바닥 ----------
  const nodeY = new Map(), nodeR = new Map();
  for (const [n, list] of edgesAt) {
    if (list.length < 2) continue;
    let r = 0, y = 0;
    for (const ei of list) {
      const e = edges[ei];
      r = Math.max(r, (e.oneway ? WIDTH_ONEWAY : WIDTH)[e.cls] / 2);
      y = Math.max(y, e.ids[0] === n ? e.y[0] : e.y[e.y.length - 1]);
    }
    nodeR.set(n, r); nodeY.set(n, y);
  }
  const junctions = [];
  for (const [n, r] of nodeR) junctions.push(r1(P(n).x), r1(P(n).z), r1(r * 1.05), r1(nodeY.get(n)));

  let roadLen = 0;
  const roads = edges.map(e => {
    roadLen += e.len;
    const w = (e.oneway ? WIDTH_ONEWAY : WIDTH)[e.cls];
    const ln = e.cls === 2 ? 0 : e.cls === 0 ? 3 : e.oneway ? 2 : 1; // 한 방향 차선 수
    const pts = e.pts || e.ids.map(id => [P(id).x, P(id).z]);
    const o = { c: e.cls, w, o: e.oneway ? 1 : 0, ln, p: pts.flatMap(([x, z]) => [r1(x), r1(z)]),
      t: [r1(nodeR.get(e.ids[0]) || 0), r1(nodeR.get(e.ids[e.ids.length - 1]) || 0)] };
    if (e.y.some(v => v > 0.05)) o.y = e.y.map(r1);
    return o;
  });

  // ---------- 6. 건물 (높이 정보 → 층수 → 종류·크기로 추정) ----------
  let tower = toXZ(TOWER.lat, TOWER.lon);
  const buildings = [];
  for (const el of elements) {
    if (el.type !== 'way' || !el.tags || !el.tags.building || !el.geometry || el.nodes[0] !== el.nodes[el.nodes.length - 1]) continue;
    const t = el.tags;
    const name = (t.name || '') + (t['name:en'] || '');
    let pts = ring(el.geometry);
    if (pts.length < 3) continue;
    const c = centroid(pts);
    if (!inside(c[0], c[1])) continue;
    if (/롯데월드타워|Lotte World Tower/i.test(name)) { tower = c; continue; }
    let h = parseFloat(t.height);
    const lv = parseFloat(t['building:levels']);
    const area = Math.abs(signedArea(pts));
    if (!(h > 0)) h = lv > 0 ? lv * 3.2 : estimateHeight(t.building, area);
    if (Math.hypot(c[0] - tower[0], c[1] - tower[1]) < 45 && h > 120) continue;
    const tri = triangulate(pts);
    if (!tri) continue;
    buildings.push({ p: pts.flatMap(([x, z]) => [r1(x), r1(z)]), h: r1(Math.min(h, 400)), k: buildingKind(t.building), i: tri });
  }

  // ---------- 7. 물·공원 (여러 조각 테두리는 이어 붙여 고리로) ----------
  const water = [], parks = [];
  const clipRect = { xmin: xmin - 150, xmax: xmax + 150, zmin: zmin - 150, zmax: zmax + 150 };
  for (const el of elements) {
    const t = el.tags || {};
    const isWater = t.natural === 'water' || t.waterway === 'riverbank';
    const isPark = t.leisure === 'park';
    if (!isWater && !isPark) continue;
    let rings = [];
    if (el.type === 'way' && el.geometry) rings = [el.geometry];
    else if (el.type === 'relation') rings = joinRings(el.members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry));
    for (const g of rings) {
      let pts = clip(ring(g), clipRect);
      if (pts.length < 3 || Math.abs(signedArea(pts)) < 50) continue;
      const tri = triangulate(pts);
      if (!tri) continue;
      (isWater ? water : parks).push({ p: pts.flatMap(([x, z]) => [r1(x), r1(z)]), i: tri });
    }
  }

  // ---------- 8. 출발점: 잠실역 사거리에서 가장 가까운 대로, 오른쪽 차로 ----------
  let start = { x: 0, z: 0, h: 0 }, bestD = Infinity;
  for (const r of roads) {
    if (r.c !== 0 || r.y) continue;
    for (let i = 0; i < r.p.length - 2; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 30) continue;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, d = Math.hypot(mx, mz);
      if (d < bestD) {
        bestD = d;
        const fx = (bx - ax) / L, fz = (bz - az) / L, off = r.o ? 0 : r.w / 4;
        start = { x: r1(mx - fz * off), z: r1(mz + fx * off), h: Math.round(Math.atan2(fx, fz) * 1000) / 1000 };
      }
    }
  }

  const deg2 = degree();
  return {
    v: 1, source, attribution: '© OpenStreetMap contributors',
    origin: ORIGIN, rect: [xmin, zmin, xmax, zmax].map(r1),
    stats: {
      roads: roads.length, roadKm: r1(roadLen / 1000), junctions: junctions.length / 4,
      buildings: buildings.length, water: water.length, parks: parks.length,
      deadEndsBefore, deadEnds: deadEnds(deg2), edgeEnds: edgeNode.size,
    },
    roads, junctions, buildings, water, parks,
    tower: { x: r1(tower[0]), z: r1(tower[1]), h: TOWER.h },
    start,
  };
}

// ---------- 도우미 ----------
// 안쪽 점 a에서 바깥 점 b로 갈 때 사각형 경계를 만나는 비율 t
function clipT(a, b, xmin, zmin, xmax, zmax) {
  let t = 1;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  if (dx > 0 && b[0] > xmax) t = Math.min(t, (xmax - a[0]) / dx);
  if (dx < 0 && b[0] < xmin) t = Math.min(t, (xmin - a[0]) / dx);
  if (dz > 0 && b[1] > zmax) t = Math.min(t, (zmax - a[1]) / dz);
  if (dz < 0 && b[1] < zmin) t = Math.min(t, (zmin - a[1]) / dz);
  return Math.max(0, t);
}
function ring(geo) {
  const pts = [];
  for (const g of geo) {
    if (!g) continue;
    const [x, z] = toXZ(g.lat, g.lon);
    const l = pts[pts.length - 1];
    if (!l || Math.hypot(l[0] - x, l[1] - z) > 0.5) pts.push([x, z]);
  }
  if (pts.length > 2) {
    const a = pts[0], l = pts[pts.length - 1];
    if (Math.hypot(a[0] - l[0], a[1] - l[1]) < 0.5) pts.pop();
  }
  if (signedArea(pts) < 0) pts.reverse(); // 모든 고리를 같은 방향으로
  return pts;
}
function signedArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
}
function centroid(p) {
  let x = 0, z = 0;
  for (const q of p) { x += q[0]; z += q[1]; }
  return [x / p.length, z / p.length];
}
function triangulate(pts) {
  const faces = ShapeUtils.triangulateShape(pts.map(([x, z]) => new Vector2(x, z)), []);
  if (!faces.length) return null;
  return faces.flat();
}
function estimateHeight(type, area) {
  const F = 3.2;
  switch (type) {
    case 'apartments': return (area > 400 ? 20 : 8) * F;
    case 'house': case 'detached': case 'semidetached_house': case 'hut': case 'shed': case 'garage': case 'garages': return 2 * F;
    case 'office': return 12 * F;
    case 'commercial': return 6 * F;
    case 'retail': case 'kiosk': return 3 * F;
    case 'school': case 'university': case 'hospital': case 'public': case 'civic': return 5 * F;
    case 'church': return 4 * F;
    case 'industrial': case 'warehouse': return 2 * F;
    case 'stadium': return 12 * F;
    default: return (area < 100 ? 2 : area < 300 ? 3 : area < 1000 ? 5 : 8) * F;
  }
}
function buildingKind(type) {
  if (type === 'apartments' || type === 'residential') return 0;
  if (['office', 'commercial', 'retail', 'hotel'].includes(type)) return 1;
  if (['house', 'detached', 'semidetached_house'].includes(type)) return 2;
  if (['school', 'university', 'hospital', 'public', 'civic', 'stadium', 'church'].includes(type)) return 3;
  return 4;
}
// 여러 선 조각을 끝점끼리 이어 고리로
function joinRings(parts) {
  const same = (a, b) => Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lon - b.lon) < 1e-7;
  const left = parts.map(p => p.filter(Boolean)).filter(p => p.length > 1);
  const rings = [];
  while (left.length) {
    let cur = left.shift().slice();
    for (let changed = true; changed && !same(cur[0], cur[cur.length - 1]);) {
      changed = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], end = cur[cur.length - 1];
        if (same(p[0], end)) cur = cur.concat(p.slice(1));
        else if (same(p[p.length - 1], end)) cur = cur.concat(p.slice(0, -1).reverse());
        else continue;
        left.splice(i, 1); changed = true; break;
      }
    }
    rings.push(cur);
  }
  return rings;
}
// 사각형으로 다각형 자르기 (Sutherland–Hodgman)
function clip(pts, R) {
  const edges = [
    [p => p[0] >= R.xmin, (a, b) => cut(a, b, 0, R.xmin)],
    [p => p[0] <= R.xmax, (a, b) => cut(a, b, 0, R.xmax)],
    [p => p[1] >= R.zmin, (a, b) => cut(a, b, 1, R.zmin)],
    [p => p[1] <= R.zmax, (a, b) => cut(a, b, 1, R.zmax)],
  ];
  let out = pts;
  for (const [ins, isect] of edges) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i], b = src[(i + 1) % src.length];
      if (ins(a)) { out.push(a); if (!ins(b)) out.push(isect(a, b)); }
      else if (ins(b)) out.push(isect(a, b));
    }
    if (!out.length) return out;
  }
  return out;
}
function cut(a, b, axis, v) {
  const t = (v - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
