// 시작: 렌더러, 장면, 지도 불러오기, 고정 시간 간격 게임 루프
import * as THREE from 'three';
import { initUI, readInput, input, updateSpeed, updateStats, setAttribution, setLoading } from './ui.js';
import { Car, followCamera } from './car.js';
import { loadMap, buildMap } from './map.js';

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

const SKY = 0xb4cde0;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 400, 1700);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 3000);

scene.add(new THREE.HemisphereLight(0xe6f0ff, 0x7a776a, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
const SUN_OFF = new THREE.Vector3(-30, 50, 20);
if (!TABLET) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const c = sun.shadow.camera;
  c.left = -8; c.right = 8; c.top = 8; c.bottom = -8; c.near = 1; c.far = 120;
}
scene.add(sun, sun.target);

// 땅 (지도 바깥까지 넉넉히)
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ color: 0xbdbaa9 })
);
ground.receiveShadow = !TABLET;
ground.matrixAutoUpdate = false;
scene.add(ground);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

initUI(TABLET);

async function start() {
  setLoading('지도 불러오는 중…');
  const data = await loadMap();
  const map = buildMap(scene, data);
  setAttribution(data.attribution + (data.source === 'osm' ? '' : ' (손으로 만든 단순 지도)'));
  setLoading('');

  const car = new Car(scene);
  car.ground = map.heightAt;
  car.bounds = data.rect;
  car.place(data.start.x, data.start.z, data.start.h);

  // 확인용: 브라우저 콘솔·자동 검사에서 상태를 볼 수 있게
  window.__game = { car, renderer, map, data, camera, freeCam: false };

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
    map.update(car.mesh.position.x, car.mesh.position.z, dt);
    if (!window.__game.freeCam) followCamera(camera, car, dt);
    sun.target.position.copy(car.mesh.position);
    sun.position.copy(car.mesh.position).add(SUN_OFF);
    renderer.render(scene, camera);
    updateSpeed(car);
    updateStats(dt, renderer.info);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start().catch(e => { console.error(e); setLoading('지도를 불러오지 못했습니다: ' + e.message); });
