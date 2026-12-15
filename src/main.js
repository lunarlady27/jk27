// 시작: 렌더러, 장면, 고정 시간 간격 게임 루프
import * as THREE from 'three';
import { initUI, readInput, input, updateSpeed, updateStats } from './ui.js';
import { Car, followCamera } from './car.js';

const STEP = 1 / 60;      // 물리 고정 시간 간격
const MAX_FRAME = 0.1;    // 한 프레임 최대 시간(이보다 길면 잘라서 순간이동 방지)

// 태블릿 모드: 터치 기기이거나 주소에 ?tablet=1 (?tablet=0 이면 끔)
const params = new URLSearchParams(location.search);
const TABLET = params.get('tablet') === '1' ||
  (params.get('tablet') !== '0' && matchMedia('(pointer: coarse)').matches);

const renderer = new THREE.WebGLRenderer({ antialias: !TABLET, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !TABLET; // 그림자는 내 차 하나만, 태블릿은 끔
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc4e4);
scene.fog = new THREE.Fog(0x9cc4e4, 300, 900);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 1200);

scene.add(new THREE.HemisphereLight(0xdfeeff, 0x6b6b5a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
const SUN_OFF = new THREE.Vector3(-30, 50, 20);
if (!TABLET) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const c = sun.shadow.camera;
  c.left = -8; c.right = 8; c.top = 8; c.bottom = -8; c.near = 1; c.far = 120;
}
scene.add(sun, sun.target);

// 평평한 땅: 10m 격자 무늬(움직임이 잘 보이게). 밉맵·비등방 필터로 반짝임을 줄인다
function groundTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#7d8a74'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#6f7c67'; g.fillRect(0, 0, 256, 6); g.fillRect(0, 0, 6, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(200, 200);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ map: groundTexture() })
);
ground.receiveShadow = !TABLET;
scene.add(ground);

const car = new Car(scene);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

initUI(TABLET);

// 확인용: 브라우저 콘솔·자동 검사에서 상태를 볼 수 있게
window.__game = { car, renderer };

let last = performance.now() / 1000;
let acc = 0;
function frame() {
  const now = performance.now() / 1000;
  let dt = now - last;
  last = now;
  if (dt > MAX_FRAME) dt = MAX_FRAME;
  readInput(dt);
  acc += dt;
  while (acc >= STEP) {
    car.update(STEP, input);
    acc -= STEP;
  }
  car.sync(acc / STEP);
  followCamera(camera, car, dt);
  sun.target.position.copy(car.mesh.position);
  sun.position.copy(car.mesh.position).add(SUN_OFF);
  renderer.render(scene, camera);
  updateSpeed(car);
  updateStats(dt, renderer.info);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
