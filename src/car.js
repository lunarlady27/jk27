// 차: 둥근 차체 모양(내 차·다른 차·버스 공용), 브레이크등·전조등, 주행 물리, 3인칭 카메라
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LIMIT = 3500;

// 차종별 주행 값 (최고속도 기본 100km/h)
export const SPECS = {
  car: { vmax: 100, vrev: 20, accel: 5.2, brake: 10, wheelbase: 2.7, L: 4.4, W: 1.8 },
  bus: { vmax: 70, vrev: 12, accel: 2.4, brake: 7, wheelbase: 6.0, L: 11, W: 2.5 },
};

// ---------- 모양 (앞이 +z) ----------
// 옆모습 윤곽을 x방향으로 밀어내고 모서리를 둥글게 깎는다. 삼각형 수를 낮게 유지(차 1대 약 600개)
function sideExtrude(shape, width, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8,
    bevelSegments: 2, curveSegments: 4,
  });
  g.rotateY(-Math.PI / 2);            // 윤곽 x → 차 앞뒤(z), 밀어낸 방향 → 차 폭(x)
  g.translate((width - bevel * 2) / 2, 0, 0);
  g.deleteAttribute('uv');
  return g;
}

function carShapes() {
  const body = new THREE.Shape();
  body.moveTo(-2.2, 0.3);
  body.lineTo(2.05, 0.3);
  body.quadraticCurveTo(2.25, 0.3, 2.25, 0.52);
  body.quadraticCurveTo(2.24, 0.78, 1.85, 0.82);
  body.lineTo(0.75, 0.93);
  body.lineTo(-1.55, 0.96);
  body.quadraticCurveTo(-2.2, 0.96, -2.2, 0.68);
  body.lineTo(-2.2, 0.3);
  const cabin = new THREE.Shape();
  cabin.moveTo(0.8, 0.9);
  cabin.quadraticCurveTo(0.1, 1.38, -0.15, 1.42);
  cabin.lineTo(-1.05, 1.42);
  cabin.quadraticCurveTo(-1.45, 1.38, -1.8, 0.94);
  cabin.lineTo(0.8, 0.9);
  return { body, cabin };
}

let _carGeo = null;
// 다른 차(인스턴스)와 내 차가 같이 쓰는 부품 모양
export function carGeometries() {
  if (_carGeo) return _carGeo;
  const { body, cabin } = carShapes();
  const wheels = [];
  for (const x of [-0.78, 0.78]) for (const z of [-1.35, 1.38]) {
    wheels.push(new THREE.CylinderGeometry(0.33, 0.33, 0.26, 10).rotateZ(Math.PI / 2).translate(x, 0.33, z));
  }
  const lamp = (x, y, z, w) => new THREE.BoxGeometry(w, 0.12, 0.08).translate(x, y, z);
  const clean = g => { g.deleteAttribute('uv'); return g; };
  _carGeo = {
    body: sideExtrude(body, 1.8, 0.1),
    cabin: sideExtrude(cabin, 1.5, 0.08),
    wheels: clean(mergeGeometries(wheels)),
    head: clean(mergeGeometries([lamp(-0.58, 0.64, 2.2, 0.36), lamp(0.58, 0.64, 2.2, 0.36)])),
    tail: clean(mergeGeometries([lamp(-0.62, 0.78, -2.21, 0.34), lamp(0.62, 0.78, -2.21, 0.34)])),
  };
  return _carGeo;
}

let _busGeo = null;
export function busGeometries() {
  if (_busGeo) return _busGeo;
  const L = 11, H = 3.1;
  const s = new THREE.Shape();
  s.moveTo(-L / 2, 0.35);
  s.lineTo(L / 2 - 0.2, 0.35);
  s.quadraticCurveTo(L / 2, 0.35, L / 2, 0.7);
  s.lineTo(L / 2, H - 0.3);
  s.quadraticCurveTo(L / 2, H, L / 2 - 0.4, H);
  s.lineTo(-L / 2 + 0.3, H);
  s.quadraticCurveTo(-L / 2, H, -L / 2, H - 0.3);
  s.lineTo(-L / 2, 0.35);
  const wheels = [];
  for (const x of [-1.1, 1.1]) for (const z of [-3.4, 3.2]) {
    wheels.push(new THREE.CylinderGeometry(0.5, 0.5, 0.32, 12).rotateZ(Math.PI / 2).translate(x, 0.5, z));
  }
  const glass = mergeGeometries([
    new THREE.BoxGeometry(2.56, 1.0, 9.2).translate(0, 2.05, -0.5),       // 옆 창 띠
    new THREE.BoxGeometry(2.2, 1.5, 0.1).translate(0, 1.95, L / 2 + 0.01), // 앞유리
    new THREE.BoxGeometry(2.0, 0.9, 0.1).translate(0, 2.25, -L / 2 - 0.01), // 뒷창
  ]);
  const lamp = (x, y, z, w, h) => new THREE.BoxGeometry(w, h, 0.08).translate(x, y, z);
  const clean = g => { if (g.attributes.uv) g.deleteAttribute('uv'); return g; };
  return _busGeo = {
    body: sideExtrude(s, 2.5, 0.12),
    cabin: clean(glass),
    wheels: clean(mergeGeometries(wheels)),
    head: clean(mergeGeometries([lamp(-0.85, 0.75, L / 2 + 0.03, 0.4, 0.2), lamp(0.85, 0.75, L / 2 + 0.03, 0.4, 0.2)])),
    tail: clean(mergeGeometries([lamp(-1.0, 0.9, -L / 2 - 0.03, 0.3, 0.4), lamp(1.0, 0.9, -L / 2 - 0.03, 0.3, 0.4)])),
  };
}

export const LAMP = {
  tailOff: new THREE.Color(0x5a0c0c), tailOn: new THREE.Color(0xff2a2a),
  headOff: new THREE.Color(0xc9ccd0), headOn: new THREE.Color(0xfff6d8),
};

function makePlayerMesh(kind, color, tablet) {
  const geo = kind === 'bus' ? busGeometries() : carGeometries();
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo.body, new THREE.MeshPhongMaterial({ color, shininess: 60, specular: 0x444444 }));
  const cabin = new THREE.Mesh(geo.cabin, new THREE.MeshPhongMaterial({ color: 0x1b2631, shininess: 90, specular: 0x666666 }));
  const wheels = new THREE.Mesh(geo.wheels, new THREE.MeshLambertMaterial({ color: 0x1a1a1a }));
  const headMat = new THREE.MeshBasicMaterial({ color: LAMP.headOff.clone() });
  const tailMat = new THREE.MeshBasicMaterial({ color: LAMP.tailOff.clone() });
  g.add(body, cabin, wheels, new THREE.Mesh(geo.head, headMat), new THREE.Mesh(geo.tail, tailMat));
  body.castShadow = cabin.castShadow = !tablet;
  // 밤 전조등: 차 앞을 비추는 조명 하나
  const spot = new THREE.SpotLight(0xfff2d0, 0, 70, 0.55, 0.6, 1.2);
  spot.position.set(0, 1.0, kind === 'bus' ? 5 : 2);
  spot.target.position.set(0, 0, kind === 'bus' ? 30 : 25);
  g.add(spot, spot.target);
  return { group: g, headMat, tailMat, spot, color };
}

// ---------- 내 차 ----------
export class Car {
  constructor(scene, kind = 'car', color = 0xd23a32, tablet = false) {
    this.kind = kind;
    this.spec = SPECS[kind];
    this.parts = makePlayerMesh(kind, color, tablet);
    this.mesh = this.parts.group;
    scene.add(this.mesh);
    this.x = 0; this.y = 0; this.z = 0; this.h = 0; // 위치(m), 방향(라디안, 0 = +z)
    this.px = 0; this.py = 0; this.pz = 0; this.ph = 0; // 이전 물리 단계 값(화면 보간용)
    this.ground = null;                           // (x, z, 지금 높이) → 서 있을 높이
    this.bounds = [-LIMIT, -LIMIT, LIMIT, LIMIT]; // 갈 수 있는 범위 [xmin, zmin, xmax, zmax]
    this.v = 0;                                   // 속도 m/s (음수 = 후진)
    this.steer = 0;                               // 앞바퀴 각도
    this.braking = false;
    this.reverse = false;
    this.wet = false;                             // 비: 브레이크와 핸들이 덜 듣는다
    this.lightsOn = false;
  }

  dispose(scene) { scene.remove(this.mesh); }

  // 고정 시간 간격으로만 호출된다. inp = { steer: -1..1(+왼쪽), gas: 0..1, brake: 0..1 }
  update(dt, inp) {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.ph = this.h;
    const S = this.spec, VMAX = S.vmax / 3.6, VREV = S.vrev / 3.6;
    const BRAKE = S.brake * (this.wet ? 0.7 : 1);
    let v = this.v;
    const gas = inp.gas, brk = inp.brake;

    // 앞으로 가는 중이거나 멈춤에서 가속 → 전진, 멈춤에서 브레이크 계속 → 후진
    if (v > 0.3 || (v >= -0.3 && !this.reverse)) {
      this.reverse = false;
      if (gas > 0) v += S.accel * gas * Math.max(0.12, 1 - (v / VMAX) ** 2) * dt;
      if (brk > 0) {
        v -= BRAKE * brk * dt;
        if (v < 0) { v = 0; if (gas === 0) this.reverse = true; }
      }
    } else {
      // 후진 중: 브레이크(뒤) 키가 후진 가속, 가속 키가 정지
      if (brk > 0) v -= 3.2 * brk * (1 - (v / -VREV) ** 2) * dt;
      if (gas > 0) {
        v += BRAKE * gas * dt;
        if (v > 0) { v = 0; this.reverse = false; }
      }
      if (brk === 0 && gas === 0 && Math.abs(v) < 0.3) this.reverse = false;
    }
    // 저항(구름 + 공기): 페달을 밟지 않을 때만 서서히 줄어든다
    if (gas === 0 && brk === 0) {
      const drag = (0.35 + 0.0009 * v * v) * dt;
      v = Math.abs(v) <= drag ? 0 : v - Math.sign(v) * drag;
    }
    v = Math.min(VMAX, Math.max(-VREV, v));
    this.v = v;
    this.braking = brk > 0 && v >= 0 && !this.reverse;

    // 조향: 빠를수록 덜 꺾인다, 부드럽게 따라감
    const maxSteer = (this.kind === 'bus' ? 0.6 : 0.55) / (1 + Math.abs(v) / 8);
    this.wheelIn = inp.steer;                     // 1인칭 핸들 그림용
    const target = inp.steer * maxSteer;
    this.steer += (target - this.steer) * Math.min(1, dt * (this.wet ? 5 : 8));

    this.h += (v / S.wheelbase) * Math.tan(this.steer) * dt;
    this.x += Math.sin(this.h) * v * dt;
    this.z += Math.cos(this.h) * v * dt;
    const B = this.bounds;
    if (this.x < B[0] || this.x > B[2] || this.z < B[1] || this.z > B[3]) {
      this.x = Math.max(B[0], Math.min(B[2], this.x));
      this.z = Math.max(B[1], Math.min(B[3], this.z));
      this.v *= 0.5;
    }
    this.y = this.ground ? this.ground(this.x, this.z, this.y) : 0;
  }

  // 화면 그리기 직전: 두 물리 단계 사이를 보간해 떨림을 없앤다
  sync(alpha) {
    const m = this.mesh;
    m.position.set(this.px + (this.x - this.px) * alpha, this.py + (this.y - this.py) * alpha, this.pz + (this.z - this.pz) * alpha);
    m.rotation.y = this.ph + (this.h - this.ph) * alpha;
    const P = this.parts;
    P.tailMat.color.copy(this.braking ? LAMP.tailOn : LAMP.tailOff);
    if (this.lightsOn && !this.braking) P.tailMat.color.lerp(LAMP.tailOn, 0.4);
    P.headMat.color.copy(this.lightsOn ? LAMP.headOn : LAMP.headOff);
  }

  setLights(on, night) {
    this.lightsOn = on;
    this.parts.spot.intensity = night ? 60 : 0;
  }

  // 출발 위치에 놓기
  place(x, z, h) {
    this.x = this.px = x; this.z = this.pz = z; this.h = this.ph = h;
    this.y = this.py = 0; this.v = 0; this.steer = 0; this.reverse = false;
  }

  get kmh() { return Math.abs(this.v) * 3.6; }
}

// 3인칭 카메라: 차 뒤 위에서 부드럽게 따라온다 (흔들림 없음)
const _want = new THREE.Vector3(), _look = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camReady = false;
export function resetCamera() { camReady = false; }

// 1인칭 운전석: 카메라에 붙는 계기판·핸들·앞 기둥 (차체 대신 보인다, 삼각형 적게)
const cockpits = {};
function cockpit(camera, kind, color) {
  if (!cockpits[kind]) {
    const bus = kind === 'bus', c = bus ? 0.6 : 0.38, W = bus ? 2.4 : 1.75; // c: 차 가운데까지 오른쪽 거리
    const g = new THREE.Group();
    const dark = new THREE.MeshLambertMaterial({ color: 0x23262b });
    const dash = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, 0.5), dark); dash.position.set(c, -0.5, -1.1);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.04, 1.6), new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -24 })); hood.position.set(c, -0.45, -1.9);
    hood.visible = !bus; // 버스는 앞이 납작해서 보닛이 없다
    const pil = new THREE.BoxGeometry(0.045, 0.9, 0.045);
    const pL = new THREE.Mesh(pil, dark); pL.position.set(c - W / 2 - 0.05, 0.02, -1.0); pL.rotation.x = -0.55;
    const pR = new THREE.Mesh(pil, dark); pR.position.set(c + W / 2 + 0.05, 0.02, -1.0); pR.rotation.x = -0.55;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.05, 0.3), dark); roof.position.set(c, 0.42, -0.85);
    // 귀여운 핸들: 통통한 분홍 고리, 노란 가운데, 꼭대기 흰 점
    const pink = new THREE.MeshLambertMaterial({ color: 0xff9ec4 }), R = bus ? 0.2 : 0.15;
    const wheel = new THREE.Group();
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.035, 6, 20), pink));
    wheel.add(new THREE.Mesh(new THREE.BoxGeometry(R * 2, 0.045, 0.03), pink));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd84a }));
    hub.position.z = 0.02; wheel.add(hub);
    const heart = new THREE.Mesh(new THREE.CircleGeometry(0.022, 10), new THREE.MeshBasicMaterial({ color: 0xff5c93 }));
    heart.position.z = 0.042; wheel.add(heart);
    const mark = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); mark.position.y = R; wheel.add(mark);
    const tilt = new THREE.Group(); tilt.position.set(0, -0.31, -0.7); tilt.rotation.x = bus ? -0.6 : -0.3; tilt.add(wheel);
    g.add(dash, hood, pL, pR, roof, tilt);
    g.traverse(m => { m.frustumCulled = false; m.renderOrder = 10; });
    g.visible = false;
    g.scale.setScalar(2); // 카메라 기준으로 2배 멀리·2배 크게 = 보이는 모양은 같고, 가까운 면에 잘리지 않음
    camera.add(g);
    cockpits[kind] = { g, wheel, hood };
  }
  return cockpits[kind];
}

export function followCamera(camera, car, dt, first) {
  const p = car.mesh.position, h = car.mesh.rotation.y;
  const fx = Math.sin(h), fz = Math.cos(h);
  const bus = car.kind === 'bus';
  const cp = cockpit(camera, car.kind, car.parts.color ?? 0xd23a32);
  for (const k in cockpits) cockpits[k].g.visible = first && k === car.kind;
  car.mesh.visible = !first;
  if (first) {
    cp.wheel.rotation.z = (car.wheelIn || 0) * 7.85; // 핸들 2바퀴 반(±450°)
    // 1인칭: 운전석(왼쪽 앞자리) 눈높이에 고정, 멀리 앞을 본다
    const up = bus ? 2.5 : 1.15, fwd = bus ? 4.2 : 0.05, left = bus ? 0.6 : 0.38;
    camera.position.set(p.x + fx * fwd + fz * left, p.y + up, p.z + fz * fwd - fx * left);
    camLook.set(camera.position.x + fx * 20, p.y + up - 1.2, camera.position.z + fz * 20);
    camera.lookAt(camLook);
    camReady = false;
    return;
  }
  const back = (bus ? 15 : 8) + Math.min(car.kmh, 100) * 0.02;
  _want.set(p.x - fx * back, p.y + (bus ? 6 : 3.4), p.z - fz * back);
  _look.set(p.x + fx * 4, p.y + (bus ? 2 : 1.0), p.z + fz * 4);
  if (!camReady) { camera.position.copy(_want); camLook.copy(_look); camReady = true; }
  const k = 1 - Math.exp(-dt * 5);
  camera.position.lerp(_want, k);
  camLook.lerp(_look, 1 - Math.exp(-dt * 10));
  camera.lookAt(camLook);
}
