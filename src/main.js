// 시작: 렌더러, 장면, 고정 시간 간격 게임 루프
import * as THREE from 'three';
import { initUI, updateStats } from './ui.js';

const STEP = 1 / 60;      // 물리 고정 시간 간격
const MAX_FRAME = 0.1;    // 한 프레임 최대 시간(이보다 길면 잘라서 순간이동 방지)

// 태블릿 모드: 터치 기기이거나 주소에 ?tablet=1
const params = new URLSearchParams(location.search);
export const TABLET = params.get('tablet') === '1' ||
  (params.get('tablet') !== '0' && matchMedia('(pointer: coarse)').matches);

const renderer = new THREE.WebGLRenderer({ antialias: !TABLET, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !TABLET; // 그림자는 내 차 하나만 쓸 예정, 태블릿은 끔
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc4e4);
scene.fog = new THREE.Fog(0x9cc4e4, 300, 900);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 1200);
camera.position.set(0, 40, 80);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xdfeeff, 0x6b6b5a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(-120, 200, 80);
scene.add(sun);

// 임시 바닥 (2단계 지도가 들어오면 교체)
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ color: 0x8f9a86 })
);
scene.add(ground);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 물리 갱신: 고정 간격으로만 호출된다 (다음 단계에서 차·교통이 들어온다)
function fixedUpdate(dt) { }

initUI();

let last = performance.now() / 1000;
let acc = 0;
function frame() {
  const now = performance.now() / 1000;
  let dt = now - last;
  last = now;
  if (dt > MAX_FRAME) dt = MAX_FRAME;
  acc += dt;
  while (acc >= STEP) {
    fixedUpdate(STEP);
    acc -= STEP;
  }
  renderer.render(scene, camera);
  updateStats(dt, renderer.info);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
