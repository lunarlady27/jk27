// 시작: 렌더러, 장면, 지도 불러오기, 놀이 고르기, 고정 시간 간격 게임 루프, 품질 자동 조절
import * as THREE from 'three';
import * as UI from './ui.js';
import { Car, followCamera, resetCamera, setCockpitScreen, cockpitScreenDirty } from './car.js';
import { loadMap, buildMap } from './map.js';
import { createTraffic } from './traffic.js';
import { createEnv } from './env.js';
import { createRouter, addPlaceLabels, makeGoalMarker, makeBusStops, busRoute } from './game.js';
import * as A from './audio.js';
import { createBusMission } from './mission.js';
import { loadBuses, animateDoors } from './bus.js';
import { openBusMaker, openClusterMaker } from './workshop.js';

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
setCockpitScreen(UI.clusterCanvas());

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

  function makeVehicle(kind, cfg = null) {
    if (car && car.kind === kind && !cfg && !car.cfg) return;
    if (car) car.dispose(scene);
    car = new Car(scene, kind, kind === 'bus' ? 0x2f9a56 : 0xd23a32, TABLET, cfg);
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
    A.initAudio(); A.engineOff();
    const buses = loadBuses();
    makeVehicle(G.mode === 'bus' ? 'bus' : 'car', G.mode === 'bus' ? buses[Math.min(+choice.bus || 0, buses.length - 1)] : null);
    car.place(data.start.x, data.start.z, data.start.h);
    // 시동 꺼짐, 사이드브레이크 걸림, 문 닫힘으로 시작한다
    ctl.doors[0] = ctl.doors[1] = false; ctl.starting = false;
    car.engineOn = false; car.parkBrake = true;
    if (AUTOTEST) { car.engineOn = true; car.parkBrake = false; car.air = 9; }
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
      const busStops = makeBusStops(scene, data, stops);
      G.bus = {
        stops: busStops,
        mission: createBusMission({
          stops: busStops, list: stops, ui: UI.setMission, toast: UI.toast, finish,
          auto: AUTOTEST ? { doors: (work, rear) => { setDoor(0, work); setDoor(1, work && rear); } } : null,
        }),
      };
      setBusGoal();
      UI.toast('시동(E) → 사이드브레이크 풀기(Space) → 첫 정류장으로!');
    } else {
      UI.toast('시동(E)을 걸고 사이드브레이크(Space)를 풀어요');
    }
    UI.showTitle(false);
    G.playing = true;
  }
  function setBusGoal() {
    const g = G.bus.mission.goal;
    G.goal = g; G.busIndex = G.bus.mission.index;
    marker.position.set(g.x, 0, g.z); marker.visible = true;
    G.route = null; G.routeTimer = 0;
  }

  // ---------- 운전석 버튼: 시동, 사이드브레이크, 앞문·뒷문 ----------
  const ctl = { doors: [false, false], starting: false, warnT: 0 };
  function setDoor(i, open) {
    if (ctl.doors[i] === open) return;
    ctl.doors[i] = open; A.door(open);
  }
  function action(name) {
    if (!G.playing || !car) return;
    const bus = car.kind === 'bus', type = bus && car.cfg ? car.cfg.engine : 'gas';
    if (name === 'ignition') {
      if (ctl.starting) return;
      if (!car.engineOn) {
        ctl.starting = true;
        UI.toast(type === 'electric' ? '전원 켜는 중…' : '시동 거는 중…');
        A.starter(car.kind, type, () => {
          ctl.starting = false;
          if (!G.playing) return;
          car.engineOn = true; A.engineOn(car.kind, type);
          UI.toast(bus && car.air < 5.5 ? '시동 걸림 · 공기압이 오를 때까지 잠깐 기다려요' : '시동 걸림');
        });
      } else if (car.kmh < 1) { car.engineOn = false; A.engineOff(); UI.toast('시동 끔'); }
      else UI.toast('멈춘 뒤에 시동을 끌 수 있어요');
    } else if (name === 'park') {
      if (!car.parkBrake) {
        if (car.kmh > 5) { UI.toast('속도를 줄인 뒤에 사이드브레이크를 걸어요'); return; }
        car.parkBrake = true; A.airBrake(true);
      } else {
        if (bus && car.air < 5.5) { A.beep(); UI.toast(`공기압이 부족해요 (${car.air.toFixed(1)} bar) · 시동을 걸고 기다려요`); return; }
        car.parkBrake = false; A.airBrake(false);
      }
    } else if ((name === 'front' || name === 'rear') && bus) {
      const i = name === 'front' ? 0 : 1;
      if (!ctl.doors[i] && car.kmh > 3) { A.beep(); UI.toast('멈춘 뒤에 문을 열 수 있어요'); return; }
      setDoor(i, !ctl.doors[i]);
    }
  }
  UI.onAction(action);
  // 가속 페달을 밟았는데 안 나갈 때 이유 알려 주기 (문 열림이면 가속 막힘 = 도어 인터록)
  const drive = { steer: 0, gas: 0, brake: 0 };
  function driveInput() {
    const i = UI.input;
    drive.steer = i.steer; drive.brake = i.brake; drive.gas = i.gas;
    const doorOpen = ctl.doors[0] || ctl.doors[1];
    if (doorOpen) drive.gas = 0;
    if (i.gas > 0 && ctl.warnT <= 0) {
      const why = !car.engineOn ? '시동(E)을 먼저 걸어 주세요' : car.parkBrake ? '사이드브레이크(Space)를 풀어 주세요' : doorOpen ? '문이 열려 있으면 출발할 수 없어요' : '';
      if (why) { UI.toast(why); ctl.warnT = 2.5; }
    }
    return drive;
  }

  // 만들기 화면 (첫 화면 버튼)
  UI.onWorkshop(which => {
    if (which === 'bus') openBusMaker(() => UI.renderBusChips(loadBuses()));
    else openClusterMaker(cfg => UI.setClusterCfg(cfg));
  });
  UI.renderBusChips(loadBuses());
  function backToTitle() {
    G.playing = false;
    marker.visible = false;
    if (G.bus) { G.bus.stops.dispose(); G.bus = null; }
    A.engineOff();
    UI.setMission('');
    UI.showTitle(true);
  }
  function finish(title, rows) {
    G.playing = false;
    A.engineOff();
    UI.showResult(title, rows, () => startGame(G.choice), backToTitle);
  }
  UI.initTitle(startGame);
  UI.onExit(backToTitle);

  const fmtTime = t => `${Math.floor(t / 60)}분 ${String(Math.floor(t % 60)).padStart(2, '0')}초`;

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
        if (dg < 8 || ctl.doors[0] || ctl.doors[1]) want = 0;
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
        car.update(STEP, driveInput());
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
        if (G.bus.mission.update(dt, car, ctl.doors, fmtTime, G.t, G.dist)) { /* 끝 */ }
        else if (G.bus.mission.index !== G.busIndex) setBusGoal();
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
    ctl.warnT -= dt;
    animateDoors(car.parts, ctl.doors, dt);
    A.engineUpdate(car.rpm, G.playing ? drive.gas : 0, car.kind === 'bus' ? 600 : 800);
    if (UI.updateCluster(car, ctl.doors, G.bus ? G.bus.mission.state.bell : false, dt, UI.view.first) && UI.view.first) cockpitScreenDirty();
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
