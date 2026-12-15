// 차: 모양(상자)과 주행 물리
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MAX_KMH = 100;           // 최고속도 (기본 100km/h)
const VMAX = MAX_KMH / 3.6;           // m/s
const VREV = 20 / 3.6;                // 후진 최고속도
const ACCEL = 5.2;                    // 가속 (m/s²)
const BRAKE = 10;                     // 브레이크 (m/s²)
const WHEELBASE = 2.7;
const LIMIT = 3500;                   // 땅 끝

function boxGeo(w, h, l, x, y, z) {
  return new THREE.BoxGeometry(w, h, l).translate(x, y, z);
}

// 앞이 +z 방향인 상자 차
function makeCarMesh(color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    mergeGeometries([boxGeo(1.8, 0.6, 4.4, 0, 0.55, 0), boxGeo(1.7, 0.12, 0.3, 0, 0.6, 2.25)]),
    new THREE.MeshLambertMaterial({ color })
  );
  const cabin = new THREE.Mesh(boxGeo(1.6, 0.55, 2.3, 0, 1.12, -0.25), new THREE.MeshLambertMaterial({ color: 0x1e2a35 }));
  const wheels = [];
  for (const x of [-0.85, 0.85]) for (const z of [-1.35, 1.35]) wheels.push(boxGeo(0.3, 0.64, 0.64, x, 0.32, z));
  const wheel = new THREE.Mesh(mergeGeometries(wheels), new THREE.MeshLambertMaterial({ color: 0x1a1a1a }));
  for (const m of [body, cabin, wheel]) { m.castShadow = true; g.add(m); }
  return g;
}

export class Car {
  constructor(scene, color = 0xd23a32) {
    this.mesh = makeCarMesh(color);
    scene.add(this.mesh);
    this.x = 0; this.y = 0; this.z = 0; this.h = 0; // 위치(m), 방향(라디안, 0 = +z)
    this.px = 0; this.py = 0; this.pz = 0; this.ph = 0; // 이전 물리 단계 값(화면 보간용)
    this.ground = null;                           // (x, z, 지금 높이) → 서 있을 높이
    this.bounds = [-LIMIT, -LIMIT, LIMIT, LIMIT]; // 갈 수 있는 범위 [xmin, zmin, xmax, zmax]
    this.v = 0;                                   // 속도 m/s (음수 = 후진)
    this.steer = 0;                               // 앞바퀴 각도
    this.braking = false;
    this.reverse = false;
  }

  // 고정 시간 간격으로만 호출된다. inp = { steer: -1..1(+왼쪽), gas: 0..1, brake: 0..1 }
  update(dt, inp) {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.ph = this.h;
    let v = this.v;
    const gas = inp.gas, brk = inp.brake;

    // 앞으로 가는 중이거나 멈춤에서 가속 → 전진, 멈춤에서 브레이크 계속 → 후진
    if (v > 0.3 || (v >= -0.3 && !this.reverse)) {
      this.reverse = false;
      if (gas > 0) v += ACCEL * gas * Math.max(0.12, 1 - (v / VMAX) ** 2) * dt;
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
    const maxSteer = 0.55 / (1 + Math.abs(v) / 8);
    const target = inp.steer * maxSteer;
    this.steer += (target - this.steer) * Math.min(1, dt * 8);

    this.h += (v / WHEELBASE) * Math.tan(this.steer) * dt;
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
  }

  // 출발 위치에 놓기
  place(x, z, h) {
    this.x = this.px = x; this.z = this.pz = z; this.h = this.ph = h;
    this.y = this.py = 0; this.v = 0;
  }

  get kmh() { return Math.abs(this.v) * 3.6; }
}

// 3인칭 카메라: 차 뒤 위에서 부드럽게 따라온다 (흔들림 없음)
const _want = new THREE.Vector3(), _look = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camReady = false;
export function followCamera(camera, car, dt) {
  const p = car.mesh.position, h = car.mesh.rotation.y;
  const fx = Math.sin(h), fz = Math.cos(h);
  const back = 8 + Math.min(car.kmh, 100) * 0.02;
  _want.set(p.x - fx * back, p.y + 3.4, p.z - fz * back);
  _look.set(p.x + fx * 4, p.y + 1.0, p.z + fz * 4);
  if (!camReady) { camera.position.copy(_want); camLook.copy(_look); camReady = true; }
  const k = 1 - Math.exp(-dt * 5);
  camera.position.lerp(_want, k);
  camLook.lerp(_look, 1 - Math.exp(-dt * 10));
  camera.lookAt(camLook);
}
