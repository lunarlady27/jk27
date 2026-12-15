// 인터넷이 안 될 때 쓰는 손으로 만든 단순 지도 (주요 도로와 랜드마크만, 위치는 대략)
// 좌표는 잠실역 사거리 기준 미터(x 동쪽, z 남쪽)로 적고 위경도로 바꿔 OSM 요소처럼 만든다.
import { toLatLon } from './map_build.js';

const ROADS = [
  // [highway, 점들, 다리?]
  ['primary', [[-3150, -150], [-2300, -150], [-1200, -60], [0, 0], [900, 40], [2000, 60], [3150, 60]]],   // 올림픽로
  ['primary', [[-630, -780], [-300, -450], [0, 0], [150, 600], [320, 1150]]],                             // 송파대로
  ['primary', [[-630, -1640], [-630, -780]], true],                                                         // 잠실대교
  ['motorway', [[-3150, -830], [-1500, -840], [0, -860], [1500, -880], [3150, -900]]],                    // 올림픽대로
  ['secondary', [[-3150, 420], [-1500, 300], [-300, 230], [600, 250], [1600, 300], [3150, 350]]],         // 잠실로
  ['secondary', [[-1500, -470], [-1500, 1150]]],
  ['secondary', [[-2600, -476.8], [-2600, 1150]]],
  ['secondary', [[1200, -450], [1200, 1150]]],
  ['secondary', [[2300, -450], [2300, 1150]]],
  ['secondary', [[-3150, -480], [-1500, -470], [-480, -450], [1200, -450], [3150, -450]]],
  ['secondary', [[-3150, 800], [-1500, 780], [180, 760], [1200, 780], [3150, 800]]],
  ['residential', [[150, 600], [1200, 600]]], ['residential', [[181, 700], [1200, 700]]],
  ['residential', [[500, 250], [500, 765]]], ['residential', [[700, 255], [700, 770]]], ['residential', [[900, 260], [900, 774]]],
  ['residential', [[-1500, -350], [-233, -350]]], ['residential', [[-1500, -200], [-133, -200]]],
  ['residential', [[-1200, -464], [-1200, -60]]], ['residential', [[-900, -458], [-900, -45]]],
];
const ellipse = (cx, cz, rx, rz, n = 28) => Array.from({ length: n }, (_, i) => [cx + Math.cos(i / n * 6.283) * rx, cz + Math.sin(i / n * 6.283) * rz]);
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const AREAS = [
  [{ natural: 'water' }, rect(-3400, -1900, 3400, -870)],                 // 한강
  [{ natural: 'water' }, ellipse(-80, 430, 230, 95)],                     // 석촌호수 서호
  [{ natural: 'water' }, ellipse(430, 500, 260, 100)],                    // 석촌호수 동호
  [{ leisure: 'park' }, rect(-2750, -620, -2050, 60)],                     // 종합운동장 일대
  [{ building: 'stadium', height: '40' }, ellipse(-2390, -250, 130, 110, 20)],
  [{ building: 'retail', height: '40' }, rect(90, 130, 330, 230)],         // 롯데월드몰
  [{ building: 'commercial', height: '30' }, rect(-160, 70, 40, 200)],     // 롯데월드
  [{ building: 'office', height: '60' }, rect(-260, -160, -120, -60)],
];

let nextId = 1;
const ids = new Map();
const idOf = ([x, z]) => {
  const k = Math.round(x * 10) + ',' + Math.round(z * 10);
  if (!ids.has(k)) ids.set(k, nextId++);
  return ids.get(k);
};
const geo = pts => pts.map(([x, z]) => { const [lat, lon] = toLatLon(x, z); return { lat, lon }; });

// 다리가 아닌 도로끼리 만나는 곳에 공통 점을 끼워 넣는다
function addCrossings(roads) {
  const lines = roads.map(r => r[1].map(p => p.slice()));
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
    if (roads[a][2] || roads[b][2] || roads[a][0] === 'motorway' || roads[b][0] === 'motorway') continue;
    for (let i = 0; i < lines[a].length - 1; i++) for (let j = 0; j < lines[b].length - 1; j++) {
      const p = isect(lines[a][i], lines[a][i + 1], lines[b][j], lines[b][j + 1]);
      if (!p) continue;
      lines[a].splice(i + 1, 0, p); lines[b].splice(j + 1, 0, p);
      i++; j++;
    }
  }
  return lines;
}
function isect(p, q, r, s) {
  const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
  const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
  if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
}

// 도로·물·공원·랜드마크를 피해 단순한 아파트 동과 낮은 건물을 채운다 (위치는 지어낸 것)
function fillerBuildings(lines) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = { primary: 10, motorway: 6, secondary: 5, residential: 3 };
  const segs = [];
  ROADS.forEach(([hw], i) => { for (let k = 0; k < lines[i].length - 1; k++) segs.push([lines[i][k], lines[i][k + 1], W[hw]]); });
  const roadDist = (x, z) => {
    let best = Infinity;
    for (const [a, b, w] of segs) {
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
      best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) - w);
    }
    return best;
  };
  const inPoly = (x, z, pts) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      if ((pts[i][1] > z) !== (pts[j][1] > z) && x < (pts[j][0] - pts[i][0]) * (z - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c;
    }
    return c;
  };
  const out = [];
  for (let x = -3050; x < 1030; x += 55) for (let z = -800; z < 1120; z += 48) {
    const px = x + rnd() * 10, pz = z + rnd() * 10;
    const along = rnd() < 0.5, big = rnd() < 0.7;
    const w = big ? (along ? 46 : 14) : 18, d = big ? (along ? 14 : 46) : 18;
    const cx = px + w / 2, cz = pz + d / 2;
    if (roadDist(cx, cz) < Math.max(w, d) / 2 + 8) continue;
    if (AREAS.some(([t, pts]) => (t.natural || t.leisure || t.building) && inPoly(cx, cz, pts))) continue;
    if (Math.hypot(cx - 211, cz - 84) < 90) continue;
    if (rnd() < 0.25) continue;
    const lv = big ? 12 + Math.floor(rnd() * 20) : 2 + Math.floor(rnd() * 4);
    out.push([{ building: big ? 'apartments' : 'yes', 'building:levels': String(lv) }, rect(px, pz, px + w, pz + d)]);
  }
  return out;
}

export function fallbackElements() {
  const out = [];
  const lines = addCrossings(ROADS);
  ROADS.forEach(([hw, , bridge], i) => {
    const pts = lines[i];
    out.push({ type: 'way', id: out.length + 1, tags: { highway: hw, ...(bridge ? { bridge: 'yes' } : {}) }, nodes: pts.map(idOf), geometry: geo(pts) });
  });
  for (const [tags, pts] of AREAS.concat(fillerBuildings(lines))) {
    const closed = pts.concat([pts[0]]);
    out.push({ type: 'way', id: out.length + 1, tags, nodes: closed.map(idOf), geometry: geo(closed) });
  }
  return out;
}
