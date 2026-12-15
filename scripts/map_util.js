// 지도 가공 도우미: 자르기·넓이·삼각형 나누기·높이 추정·고리 잇기
export const ORIGIN = { lat: 37.5133, lon: 127.1001 }; // 잠실역 사거리 = (0, 0)
const KX = 111320 * Math.cos(ORIGIN.lat * Math.PI / 180), KZ = 110574;
// x = 동쪽(m), z = 남쪽(m)
export const toXZ = (lat, lon) => [(lon - ORIGIN.lon) * KX, -(lat - ORIGIN.lat) * KZ];
export const toLatLon = (x, z) => [ORIGIN.lat - z / KZ, ORIGIN.lon + x / KX];
import { ShapeUtils, Vector2 } from 'three';

// ---------- 도우미 ----------
// 안쪽 점 a에서 바깥 점 b로 갈 때 사각형 경계를 만나는 비율 t
export function clipT(a, b, xmin, zmin, xmax, zmax) {
  let t = 1;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  if (dx > 0 && b[0] > xmax) t = Math.min(t, (xmax - a[0]) / dx);
  if (dx < 0 && b[0] < xmin) t = Math.min(t, (xmin - a[0]) / dx);
  if (dz > 0 && b[1] > zmax) t = Math.min(t, (zmax - a[1]) / dz);
  if (dz < 0 && b[1] < zmin) t = Math.min(t, (zmin - a[1]) / dz);
  return Math.max(0, t);
}
export function ring(geo) {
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
export function signedArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
}
export function centroid(p) {
  let x = 0, z = 0;
  for (const q of p) { x += q[0]; z += q[1]; }
  return [x / p.length, z / p.length];
}
export function triangulate(pts) {
  const faces = ShapeUtils.triangulateShape(pts.map(([x, z]) => new Vector2(x, z)), []);
  if (!faces.length) return null;
  return faces.flat();
}
export function estimateHeight(type, area) {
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
export function buildingKind(type) {
  if (type === 'apartments' || type === 'residential') return 0;
  if (['office', 'commercial', 'retail', 'hotel'].includes(type)) return 1;
  if (['house', 'detached', 'semidetached_house'].includes(type)) return 2;
  if (['school', 'university', 'hospital', 'public', 'civic', 'stadium', 'church'].includes(type)) return 3;
  return 4;
}
// 여러 선 조각을 끝점끼리 이어 고리로
export function joinRings(parts) {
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
export function clip(pts, R) {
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
export function cut(a, b, axis, v) {
  const t = (v - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
