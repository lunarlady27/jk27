// 시작: 렌더러, 장면, 지도 불러오기, 놀이 고르기, 고정 시간 간격 게임 루프, 품질 자동 조절
import * as THREE from 'three';
import * as UI from './ui.js';
import { Car, followCamera, resetCamera } from './car.js';
import { loadMap, buildMap } from './map.js';
import { createTraffic } from './traffic.js';
import { createEnv } from './env.js';
import { createRouter, addPlaceLabels, makeGoalMarker, makeBusStops, busRoute } from './game.js';

const STEP = 1 / 60;      // 물리 고정 시간 간격
const MAX_FRAME = 0.1;    // 한 프레임 최대 시간(이보다 길면 잘라서 순간이동 방지)

// 태블릿 모드: 터치 기기이거나 주소에 ?tablet=1 (?tablet=0 이면 끔)
const params = new URLSearchParams(location.search);
const TABLET = params.get('tablet') === '1' ||
  (params.get('tablet') !== '0' && matchMedia('(pointer: coarse)').matches);
const AUTOTEST = params.get('autotest') === '1';

const renderer = new THREE.WebGLRenderer({ antialias: !TABLET, powerPreference: 'high-performance' });
const BASE_PR = Math.min(window.devicePixelRatio, 1.5);
renderer.setPixelRatio(BASE_PR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !TABLET; // 그림자는 내 차 하나만, 태블릿은 끔
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb4cde0, 400, 1700);
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 3000);
scene.add(camera); // 1인칭 운전석이 카메라에 붙어 있다

const hemi = new THREE.HemisphereLight(0xe6f0ff, 0x7a776a, 1.5);
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
const SUN_OFF = new THREE.Vector3(-30, 50, 20);
if (!TABLET) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const c = sun.shadow.camera;
  c.left = -10; c.right = 10; c.top = 10; c.bottom = -10; c.near = 1; c.far = 140;
}
scene.add(hemi, sun, sun.target);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xbdbaa9 }));
ground.receiveShadow = !TABLET;
ground.matrixAutoUpdate = false;
scene.add(ground);

const env = createEnv(scene, hemi, sun, SUN_OFF, TABLET);
env.apply('day', false);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
UI.initUI(TABLET);

// ---------- 품질 자동 조절: 느리면 해상도 → 먼 건물 → 다른 차 순서로 낮춘다 ----------
const QUALITY = [
  { pr: BASE_PR, detail: 450, far: 1800, cars: 40 },
  { pr: Math.min(BASE_PR, 1.0), detail: 450, far: 1800, cars: 40 },
  { pr: Math.min(BASE_PR, 0.75), detail: 450, far: 1800, cars: 40 },
  { pr: Math.min(BASE_PR, 0.75), detail: 350, far: 1100, cars: 40 },
  { pr: Math.min(BASE_PR, 0.75), detail: 260, far: 700, cars: 40 },
  { pr: Math.min(BASE_PR, 0.75), detail: 260, far: 700, cars: 25 },
  { pr: Math.min(BASE_PR, 0.75), detail: 260, far: 700, cars: 15 },
];

async function start() {
  UI.setLoading('지도 불러오는 중…');
  const data = await loadMap();
  const map = buildMap(scene, data);
  const traffic = createTraffic(scene, data);
  const router = createRouter(data);
  const updateLabels = addPlaceLabels(scene, data);
  const marker = makeGoalMarker(scene);
  UI.setAttribution(data.source === 'osm' ? data.attribution : ''); // 손으로 만든 지도면 표시 없음
  UI.initMinimap(data);
  UI.setLoading('');

  let car = null;
  const G = {
    mode: null, choice: null, goal: null, route: null, routeTimer: 0, t: 0, dist: 0,
    bus: null, quality: 0, qTimer: 0, qSamples: [], playing: false,
  };
  function setQuality(i) {
    G.quality = i;
    const q = QUALITY[i];
    renderer.setPixelRatio(q.pr);
    map.setDistances(q.detail, q.far);
    traffic.setMax(q.cars);
  }

  function makeVehicle(kind) {
    if (car && car.kind === kind) return;
    if (car) car.dispose(scene);
    car = new Car(scene, kind, kind === 'bus' ? 0x2f9a56 : 0xd23a32, TABLET);
    car.ground = map.heightAt;
    car.bounds = data.rect;
  }
  makeVehicle('car');
  car.place(data.start.x, data.start.z, data.start.h);

  // ---------- 놀이 시작 ----------
  function startGame(choice) {
    G.choice = choice;
    G.mode = choice.mode;
    UI.hideResult();
    if (G.bus) { G.bus.stops.dispose(); G.bus = null; }
    makeVehicle(G.mode === 'bus' ? 'bus' : 'car');
    car.place(data.start.x, data.start.z, data.start.h);
    resetCamera();
    traffic.reset();
    const time = G.mode === 'free' ? choice.time : 'day', rain = G.mode === 'free' && choice.weather === 'rain';
    env.apply(time, rain);
    car.wet = rain;
    car.setLights(env.lights, time === 'night' || (time === 'evening' && rain));
    traffic.setLights(env.lights);
    G.t = 0; G.dist = 0; G.goal = null; G.route = null; G.routeTimer = 0;
    marker.visible = false;
    if (G.mode === 'dest') {
      let name = choice.dest;
      if (name === 'random') {
        const far = data.places.filter(p => Math.hypot(p.x - data.start.x, p.z - data.start.z) > 300);
        name = far[Math.floor(Math.random() * far.length)].name;
      }
      const p = data.places.find(q => q.name === name);
      G.goal = { x: p.x, z: p.z, name };
      marker.position.set(p.x, 0, p.z); marker.visible = true;
      UI.toast(`${name}까지 가 보세요!`);
    } else if (G.mode === 'bus') {
      const stops = busRoute(data);
      // 정류장 쉼터는 버스가 들어오는 방향의 오른쪽 길가에 둔다
      let fx = data.start.x, fz = data.start.z, fh = data.start.h;
      for (const s of stops) {
        const r = router.route(fx, fz, fh, s.x, s.z);
        if (r && r.length >= 4) {
          const n = r.length;
          let k = n - 4;
          while (k > 0 && Math.hypot(r[n - 2] - r[k], r[n - 1] - r[k + 1]) < 5) k -= 2;
          s.h = Math.atan2(r[n - 2] - r[k], r[n - 1] - r[k + 1]);
        }
        fx = s.x; fz = s.z; fh = s.h;
      }
      G.bus = { stops: makeBusStops(scene, data, stops), list: stops, i: 0, waiting: stops.map(s => s.board), riders: 0, carried: 0, open: false, stopT: 0, stepT: 0, warned: false };
      G.bus.stops.setWaiting(G.bus.waiting);
      G.bus.stops.highlight(0);
      setBusGoal();
      UI.toast('첫 정류장 노란 칸에 멈추세요');
    } else {
      UI.toast('자유 운전');
    }
    UI.showTitle(false);
    G.playing = true;
  }
  function setBusGoal() {
    const b = G.bus, z = b.stops.zones[b.i], s = b.list[b.i];
    G.goal = { x: z.zx, z: z.zz, name: s.name };
    marker.position.set(z.zx, 0, z.zz); marker.visible = true;
    G.route = null; G.routeTimer = 0;
  }
  function backToTitle() {
    G.playing = false;
    marker.visible = false;
    if (G.bus) { G.bus.stops.dispose(); G.bus = null; }
    UI.setMission('');
    UI.showTitle(true);
  }
  function finish(title, rows) {
    G.playing = false;
    UI.showResult(title, rows, () => startGame(G.choice), backToTitle);
  }
  UI.initTitle(startGame);
  UI.onExit(backToTitle);

  const fmtTime = t => `${Math.floor(t / 60)}분 ${String(Math.floor(t % 60)).padStart(2, '0')}초`;

  // ---------- 버스 정류장 처리 ----------
  function updateBus(dt) {
    const b = G.bus, z = b.stops.zones[b.i], s = b.list[b.i];
    const d = Math.hypot(car.x - z.zx, car.z - z.zz);
    const stopped = d < 12 && car.kmh < 3;
    if (b.open && car.kmh > 5) {
      if (!b.warned) { UI.toast('멈춰서 승객을 기다려 주세요'); b.warned = true; }
    }
    if (stopped) {
      b.stopT += dt;
      if (!b.open && b.stopT > 0.8) { b.open = true; b.warned = false; b.alight = b.i === b.list.length - 1 ? b.riders : Math.min(b.riders, 1 + (b.i % 3)); UI.toast('문 열림'); }
      if (b.open) {
        b.stepT += dt;
        if (b.stepT > 0.5) {
          b.stepT = 0;
          if (b.alight > 0) { b.alight--; b.riders--; b.carried++; }
          else if (b.waiting[b.i] > 0) { b.waiting[b.i]--; b.riders++; b.stops.setWaiting(b.waiting); }
          else {
            b.open = false; b.stopT = 0; b.i++;
            if (b.i >= b.list.length) {
              const km = G.dist / 1000, expect = km / 25 * 3600; // 평균 25km/h 기준
              const stars = G.t < expect ? 3 : G.t < expect * 1.5 ? 2 : 1;
              finish('운행 완료!', [`걸린 시간 ${fmtTime(G.t)}`, `태운 승객 ${b.carried}명`, `달린 거리 ${km.toFixed(2)} km`, '★'.repeat(stars) + '☆'.repeat(3 - stars)]);
              return;
            }
            b.stops.highlight(b.i);
            setBusGoal();
            UI.toast(`출발! 다음: ${b.list[b.i].name}`);
          }
        }
      }
    } else if (!b.open) b.stopT = 0;
    const state = b.open ? '<span style="color:#7dffa0">문 열림 · 승하차 중</span>' : `남은 거리 ${Math.round(d)} m`;
    UI.setMission(`버스 미션 · 다음 정류장 <b>${s.name}</b> (${b.i + 1}/${b.list.length})<br>${state} · 승객 ${b.riders}명 · ${fmtTime(G.t)}`);
  }

  // ---------- 자동 검사용 자율 주행 (?autotest=1) ----------
  let autoStuck = 0;
  if (AUTOTEST) {
    UI.setAutoInput(inp => {
      inp.gas = 0; inp.brake = 0; inp.steer = 0;
      if (!G.playing || !G.route) { inp.brake = 1; return; }
      const r = G.route, look = 8 + car.v * 0.8;
      let best = 0, bd = Infinity;
      for (let i = 0; i < r.length; i += 2) { const d = Math.hypot(r[i] - car.x, r[i + 1] - car.z); if (d < bd) { bd = d; best = i; } }
      let tx = r[r.length - 2], tz = r[r.length - 1], acc = 0;
      for (let i = best; i < r.length - 2; i += 2) {
        acc += Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]);
        if (acc > look) { tx = r[i + 2]; tz = r[i + 3]; break; }
      }
      let diff = Math.atan2(tx - car.x, tz - car.z) - car.h;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      inp.steer = Math.max(-1, Math.min(1, diff * 2.5));
      let want = Math.abs(diff) > 0.5 ? 20 : 45;
      for (const c of traffic.cars) {
        const dx = c.x - car.x, dz = c.z - car.z, along = dx * Math.sin(car.h) + dz * Math.cos(car.h);
        if (along > 0 && along < 16 && Math.abs(dx * Math.cos(car.h) - dz * Math.sin(car.h)) < 2) want = 0;
      }
      if (G.mode === 'bus' && G.goal) {
        const dg = Math.hypot(car.x - G.goal.x, car.z - G.goal.z);
        if (dg < 45) want = Math.min(want, 15);
        if (dg < 8 || G.bus.open) want = 0;
      }
      if (car.kmh < want) inp.gas = 1; else if (car.kmh > want + 3 || (want === 0 && car.kmh > 0.5)) inp.brake = 1;
    });
    window.__test = { G, traffic, get car() { return car; }, data, renderer, quality: () => G.quality };
  }

  // 확인용: 브라우저 콘솔·자동 검사에서 상태를 볼 수 있게
  window.__game = { get car() { return car; }, renderer, map, data, camera, traffic, G, freeCam: false, start: startGame };

  if (AUTOTEST) startGame({ mode: 'free', time: 'day', weather: 'clear' });

  let last = performance.now() / 1000, acc = 0;
  function frame() {
    const now = performance.now() / 1000;
    let dt = now - last;
    last = now;
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    UI.readInput(dt);
    acc += dt;
    while (acc >= STEP) {
      if (G.playing) {
        const ox = car.x, oz = car.z;
        car.update(STEP, UI.input);
        traffic.collidePlayer(car);
        G.dist += Math.hypot(car.x - ox, car.z - oz);
      }
      traffic.update(STEP, car, car.kind);
      acc -= STEP;
    }
    car.sync(acc / STEP);
    traffic.sync();
    map.update(car.mesh.position.x, car.mesh.position.z, dt);

    if (G.playing) {
      G.t += dt;
      // 길 안내: 1.5초마다 다시 찾는다
      if (G.goal) {
        G.routeTimer -= dt;
        if (G.routeTimer <= 0) { G.route = router.route(car.x, car.z, car.h, G.goal.x, G.goal.z); G.routeTimer = 1.5; }
      }
      if (G.mode === 'dest') {
        const d = Math.hypot(car.x - G.goal.x, car.z - G.goal.z);
        UI.setMission(`목적지 <b>${G.goal.name}</b><br>남은 거리 ${Math.round(d)} m · ${fmtTime(G.t)}`);
        if (d < 18) finish('도착!', [`${G.goal.name}에 도착했어요`, `걸린 시간 ${fmtTime(G.t)}`, `달린 거리 ${(G.dist / 1000).toFixed(2)} km`]);
      } else if (G.mode === 'bus') {
        updateBus(dt);
      } else if (G.mode === 'free') {
        const c = G.choice;
        UI.setMission(`자유 운전 · ${{ day: '낮', evening: '저녁', night: '밤' }[c.time]} · ${c.weather === 'rain' ? '비' : '맑음'}`);
        // 자동 검사: 목적지를 계속 바꿔 가며 달린다
        if (AUTOTEST && (!G.goal || Math.hypot(car.x - G.goal.x, car.z - G.goal.z) < 25)) {
          const p = data.places[Math.floor(Math.random() * data.places.length)];
          G.goal = { x: p.x, z: p.z, name: p.name }; G.routeTimer = 0;
        }
      }
      if (AUTOTEST) {
        autoStuck = car.kmh < 2 ? autoStuck + dt : 0;
        if (autoStuck > 8) { const n = router.nearest(car.x, car.z); if (n) { const p = data.roads[n.i].p; car.place(p[n.k], p[n.k + 1], Math.atan2(n.fx, n.fz)); } autoStuck = 0; }
      }
      followCamera(camera, car, dt, UI.view.first);
    } else if (!window.__game.freeCam) {
      // 첫 화면: 롯데월드타워 쪽을 천천히 돌며 보여 준다
      const a = now * 0.05, t = data.tower;
      camera.position.set(t.x + Math.cos(a) * 420, 160, t.z + Math.sin(a) * 420);
      camera.lookAt(t.x, 120, t.z);
    }
    if (window.__game.freeCam) { /* 검사용 고정 카메라 */ }
    UI.drawMinimap(car, G.route, G.goal, dt);
    env.update(dt, camera);
    updateLabels(camera);
    sun.target.position.copy(car.mesh.position);
    sun.position.copy(car.mesh.position).add(SUN_OFF);
    renderer.render(scene, camera);
    UI.updateSpeed(car);
    UI.updateStats(dt, renderer.info, `차 ${traffic.count}/${traffic.max} · 품질 ${G.quality + 1}/${QUALITY.length}`);

    // 3초 평균 fps가 30보다 낮으면 한 단계 낮춘다 (놀이 중에만)
    if (G.playing) {
      G.qTimer += dt; G.qSamples.push(dt);
      if (G.qTimer > 3) {
        const fps = G.qSamples.length / G.qTimer;
        if (fps < 30 && G.quality < QUALITY.length - 1 && G.t > 3) setQuality(G.quality + 1);
        G.qTimer = 0; G.qSamples.length = 0;
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start().catch(e => { console.error(e); UI.setLoading('지도를 불러오지 못했습니다: ' + e.message); });
