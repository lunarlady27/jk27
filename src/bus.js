// 버스 모양: 길이·색·띠·지붕 에어컨·창 색·행선지 LED판을 설정에서 만든다 (내 버스, 다른 버스 공용)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sideExtrude } from './car.js';

// 버스 만들기 기본값 (브랜드 이름은 지어낸 것)
export const DEFAULT_BUS = {
  name: '내 첫 버스', brand: '하늘모터스', color: '#2f9a56', stripe: '#ffffff', len: 11,
  roof: true, glass: 'dark', route: '3217', dest: '잠실역', engine: 'diesel',
};
export const ENGINES = {
  diesel: { label: '디젤', accel: 2.4, vmax: 70 },
  cng: { label: '천연가스(CNG)', accel: 2.2, vmax: 70 },
  electric: { label: '전기', accel: 3.0, vmax: 75 },
};
export const H = 3.1; // 버스 높이

const cache = new Map();
const clean = g => { if (g.attributes.uv) g.deleteAttribute('uv'); return g; };

// 길이 L(m)에 맞춘 부품 모양. 같은 길이는 한 번만 만든다
export function busGeometries(L = 11) {
  if (cache.has(L)) return cache.get(L);
  const s = new THREE.Shape();
  s.moveTo(-L / 2, 0.35);
  s.lineTo(L / 2 - 0.2, 0.35);
  s.quadraticCurveTo(L / 2, 0.35, L / 2, 0.7);
  s.lineTo(L / 2, H - 0.3);
  s.quadraticCurveTo(L / 2, H, L / 2 - 0.4, H);
  s.lineTo(-L / 2 + 0.3, H);
  s.quadraticCurveTo(-L / 2, H, -L / 2, H - 0.3);
  s.lineTo(-L / 2, 0.35);
  const fw = L / 2 - 1.9, rw = -L / 2 + 2.3; // 앞바퀴·뒷바퀴 위치
  const wheels = [];
  for (const x of [-1.1, 1.1]) for (const z of [rw, fw]) {
    wheels.push(new THREE.CylinderGeometry(0.5, 0.5, 0.32, 12).rotateZ(Math.PI / 2).translate(x, 0.5, z));
  }
  const glass = mergeGeometries([
    new THREE.BoxGeometry(2.56, 1.0, L - 1.8).translate(0, 2.05, -0.5),        // 옆 창 띠
    new THREE.BoxGeometry(2.2, 1.5, 0.1).translate(0, 1.95, L / 2 + 0.01),      // 앞유리
    new THREE.BoxGeometry(2.0, 0.9, 0.1).translate(0, 2.25, -L / 2 - 0.01),     // 뒷창
  ].map(clean));
  const lamp = (x, y, z, w, h) => clean(new THREE.BoxGeometry(w, h, 0.08).translate(x, y, z));
  const g = {
    L, frontDoor: L / 2 - 1.0, rearDoor: -0.6,
    body: sideExtrude(s, 2.5, 0.12),
    cabin: glass,
    wheels: clean(mergeGeometries(wheels)),
    head: mergeGeometries([lamp(-0.85, 0.75, L / 2 + 0.03, 0.4, 0.2), lamp(0.85, 0.75, L / 2 + 0.03, 0.4, 0.2)]),
    tail: mergeGeometries([lamp(-1.0, 0.9, -L / 2 - 0.03, 0.3, 0.4), lamp(1.0, 0.9, -L / 2 - 0.03, 0.3, 0.4)]),
    stripe: clean(new THREE.BoxGeometry(2.54, 0.28, L - 0.6).translate(0, 1.05, 0)),
    roof: clean(new THREE.BoxGeometry(1.9, 0.32, 2.6).translate(0, H + 0.14, -L / 4)),
    door: clean(new THREE.BoxGeometry(0.06, 2.1, 1.1)),
  };
  cache.set(L, g);
  return g;
}

// 행선지 LED판 글자 (검은 바탕, 주황 글자)
function signTexture(route, dest) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 48;
  const x = c.getContext('2d');
  x.fillStyle = '#111'; x.fillRect(0, 0, 256, 48);
  x.fillStyle = '#ffa31a';
  x.font = 'bold 30px sans-serif'; x.textBaseline = 'middle';
  x.fillText(String(route).slice(0, 5), 8, 25);
  x.font = 'bold 22px sans-serif';
  x.fillText(String(dest).slice(0, 8), 100, 25);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 내 버스(또는 미리 보기) 한 대: 설정 cfg로 만든다. 문은 오른쪽(-x)에 앞문·뒷문
export function makeBusMesh(cfg, tablet) {
  const geo = busGeometries(cfg.len);
  const L = geo.L, gr = new THREE.Group();
  const body = new THREE.Mesh(geo.body, new THREE.MeshPhongMaterial({ color: cfg.color, shininess: 60, specular: 0x444444 }));
  const glass = new THREE.Mesh(geo.cabin, new THREE.MeshPhongMaterial({ color: cfg.glass === 'light' ? 0x5d7c94 : 0x1b2631, shininess: 90, specular: 0x666666 }));
  const wheels = new THREE.Mesh(geo.wheels, new THREE.MeshLambertMaterial({ color: 0x1a1a1a }));
  const stripe = new THREE.Mesh(geo.stripe, new THREE.MeshLambertMaterial({ color: cfg.stripe }));
  const headMat = new THREE.MeshBasicMaterial({ color: 0xc9ccd0 }), tailMat = new THREE.MeshBasicMaterial({ color: 0x5a0c0c });
  gr.add(body, glass, wheels, stripe, new THREE.Mesh(geo.head, headMat), new THREE.Mesh(geo.tail, tailMat));
  if (cfg.roof) gr.add(new THREE.Mesh(geo.roof, new THREE.MeshLambertMaterial({ color: 0xd9dde2 })));
  // 행선지 LED판: 앞 위, 오른쪽 옆
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture(cfg.route, cfg.dest) });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.34), signMat);
  front.position.set(0, H - 0.32, L / 2 + 0.07);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.3), signMat);
  side.position.set(-1.3, 2.75, L / 2 - 2.6); side.rotation.y = -Math.PI / 2;
  gr.add(front, side);
  // 문: 열리면 바깥으로 살짝 나와 옆으로 미끄러진다
  const doorMat = new THREE.MeshPhongMaterial({ color: 0x22313d, shininess: 80 });
  const doors = [geo.frontDoor, geo.rearDoor].map(z => {
    const d = new THREE.Mesh(geo.door, doorMat);
    d.position.set(-1.28, 1.4, z);
    gr.add(d);
    return { mesh: d, z, t: 0 };
  });
  body.castShadow = glass.castShadow = !tablet;
  const spot = new THREE.SpotLight(0xfff2d0, 0, 70, 0.55, 0.6, 1.2);
  spot.position.set(0, 1.0, L / 2);
  spot.target.position.set(0, 0, L / 2 + 25);
  gr.add(spot, spot.target);
  return { group: gr, headMat, tailMat, spot, color: cfg.color, doors };
}

// 문 열림 정도(0~1)를 부드럽게 따라가게 그린다
export function animateDoors(parts, open, dt) {
  if (!parts.doors) return;
  parts.doors.forEach((d, i) => {
    const want = open[i] ? 1 : 0;
    d.t += Math.sign(want - d.t) * Math.min(Math.abs(want - d.t), dt * 1.6);
    d.mesh.position.x = -1.28 - Math.min(d.t * 2, 1) * 0.14;
    d.mesh.position.z = d.z + Math.max(0, d.t * 2 - 1) * (i === 0 ? -0.95 : 0.95);
  });
}

// 저장한 버스들 (이 브라우저에만)
const KEY = 'jk27.buses';
export function loadBuses() {
  try { const a = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(a) && a.length) return a.map(b => ({ ...DEFAULT_BUS, ...b })); } catch { /* 없음 */ }
  return [{ ...DEFAULT_BUS }];
}
export function saveBuses(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 6))); } catch { /* 저장 안 됨 */ }
}
