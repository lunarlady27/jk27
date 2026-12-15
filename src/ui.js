// 화면: 입력(키보드·터치), 운전석 버튼, 계기판, fps·draw call 표시와 설정, 첫 화면, 미니맵, 안내·결과
import { drawCluster, stateOf, loadCluster } from './cluster.js';
import { setMuted } from './audio.js';
const KEY = 'jamsil-show-stats';
const MAX_WHEEL = 450;               // 터치 핸들: 끝에서 끝까지 2바퀴 반(±450도)

export const input = { steer: 0, gas: 0, brake: 0 };
const keys = new Set();
const touch = { wheel: 0, wheelId: null, wheelLast: 0, gas: false, brake: false };

let statsEl, statsBox, wheelEl, clusterEl;
let shown = true, frames = 0, time = 0, clusterT = 0, clusterCfg = loadCluster();
let actionFn = () => {}, workshopFn = () => {};
let autoInput = null;
export let fpsNow = 60;
// 자동 검사용: 사람 대신 입력을 채우는 함수
export function setAutoInput(fn) { autoInput = fn; }

export function initUI(tablet) {
  statsEl = document.getElementById('stats');
  statsBox = document.getElementById('opt-stats');
  clusterEl = document.getElementById('cluster');
  // 소리 켜기/끄기
  const snd = document.getElementById('opt-sound');
  snd.checked = localStorage.getItem('jk27.sound') !== '0'; setMuted(!snd.checked);
  snd.addEventListener('change', () => { setMuted(!snd.checked); localStorage.setItem('jk27.sound', snd.checked ? '1' : '0'); });
  // 운전석 버튼 (화면)
  document.getElementById('controls').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (b) { actionFn(b.dataset.act); b.blur(); }
  });
  document.querySelectorAll('[data-make]').forEach(b => b.addEventListener('click', () => workshopFn(b.dataset.make)));
  shown = localStorage.getItem(KEY) !== '0';
  statsBox.checked = shown;
  statsEl.style.display = shown ? '' : 'none';
  statsBox.addEventListener('change', () => {
    shown = statsBox.checked;
    localStorage.setItem(KEY, shown ? '1' : '0');
    statsEl.style.display = shown ? '' : 'none';
  });

  addEventListener('keydown', e => {
    keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'KeyC') toggleView();
    const act = { KeyE: 'ignition', Space: 'park', KeyQ: 'front', KeyF: 'rear' }[e.code];
    if (act) { e.preventDefault(); actionFn(act); }
  });
  document.getElementById('view').addEventListener('click', toggleView);
  setViewLabel();
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  if (tablet) {
    document.body.classList.add('tablet');
    setupTouch();
  }
}

function setupTouch() {
  wheelEl = document.getElementById('wheel');
  const angleOf = e => {
    const r = wheelEl.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    if (dx * dx + dy * dy < 15 * 15) return null; // 가운데 가까이는 각도가 튀므로 무시
    return Math.atan2(dy, dx) * 180 / Math.PI;
  };
  wheelEl.addEventListener('pointerdown', e => {
    touch.wheelId = e.pointerId;
    touch.wheelLast = angleOf(e);
    wheelEl.setPointerCapture(e.pointerId);
  });
  // 움직인 만큼 각도를 더해 간다 → 한 바퀴를 넘어 여러 바퀴 돌릴 수 있다
  wheelEl.addEventListener('pointermove', e => {
    if (e.pointerId !== touch.wheelId) return;
    const a = angleOf(e);
    if (a === null) return;
    if (touch.wheelLast !== null) {
      let d = a - touch.wheelLast;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      touch.wheel = Math.max(-MAX_WHEEL, Math.min(MAX_WHEEL, touch.wheel + d));
    }
    touch.wheelLast = a;
  });
  const release = e => { if (e.pointerId === touch.wheelId) touch.wheelId = null; };
  wheelEl.addEventListener('pointerup', release);
  wheelEl.addEventListener('pointercancel', release);

  for (const [id, prop] of [['pedal-gas', 'gas'], ['pedal-brake', 'brake']]) {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', e => { touch[prop] = true; el.classList.add('on'); el.setPointerCapture(e.pointerId); });
    const up = () => { touch[prop] = false; el.classList.remove('on'); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  // 화면 길게 누름 메뉴·확대 막기
  addEventListener('contextmenu', e => e.preventDefault());
}

// 매 프레임: 키보드와 터치를 합쳐 input을 채운다
export function readInput(dt) {
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');

  // 손을 떼면 터치 핸들이 가운데로 돌아온다
  if (wheelEl) {
    if (touch.wheelId === null) touch.wheel *= Math.exp(-dt * 4);
    wheelEl.style.transform = `rotate(${touch.wheel.toFixed(1)}deg)`;
  }
  if (autoInput) { autoInput(input); return; }
  const keySteer = (left ? 1 : 0) - (right ? 1 : 0);
  input.steer = keySteer !== 0 ? keySteer : -touch.wheel / MAX_WHEEL;
  input.gas = up || touch.gas ? 1 : 0;
  input.brake = down || touch.brake ? 1 : 0;
}

export function onAction(fn) { actionFn = fn; }
export function onWorkshop(fn) { workshopFn = fn; }
export function setClusterCfg(cfg) { clusterCfg = cfg; }

// 계기판: 1초에 15번 그린다. 버튼 표시(켜짐/꺼짐)도 함께. 다시 그렸으면 true
let lastBtn = '';
export function updateCluster(car, doors, stop, dt, first) {
  clusterT += dt;
  const bus = car.kind === 'bus';
  const btn = `${car.engineOn}|${car.parkBrake}|${doors[0]}|${doors[1]}|${bus}|${first}`;
  if (btn !== lastBtn) {
    lastBtn = btn;
    const set = (act, on, label) => { const el = document.querySelector(`[data-act="${act}"]`); el.classList.toggle('on', on); if (label) el.querySelector('b').textContent = label; };
    set('ignition', car.engineOn, car.engineOn ? '시동 끄기' : '시동');
    set('park', car.parkBrake, car.parkBrake ? '사이드 걸림' : '사이드 풀림');
    set('front', doors[0], doors[0] ? '앞문 닫기' : '앞문 열기');
    set('rear', doors[1], doors[1] ? '뒷문 닫기' : '뒷문 열기');
    document.body.classList.toggle('isbus', bus);
    clusterEl.style.visibility = first ? 'hidden' : '';
    document.body.classList.toggle('fp', first);   // 1인칭에서는 운전석 계기판에 보인다
  }
  if (clusterT < 1 / 15) return false;
  clusterT = 0;
  drawCluster(clusterEl, clusterCfg, stateOf(car, doors, stop));
  return true;
}
export const clusterCanvas = () => clusterEl;

// 버스 미션 카드: 내가 만든 버스 고르기
export function renderBusChips(list) {
  const box = document.querySelector('.chips[data-key="bus"]');
  const cur = Math.min(+(box.querySelector('.on')?.dataset.v || 0), list.length - 1);
  box.innerHTML = list.map((b, i) => `<button class="chip${i === cur ? ' on' : ''}" data-v="${i}"></button>`).join('');
  box.querySelectorAll('.chip').forEach((c, i) => { c.textContent = `${list[i].route} ${list[i].name}`; });
  if (titleChoice) titleChoice.bus = String(cur);
}

// 0.5초마다 한 번만 fps 글자를 바꾼다
export function updateStats(dt, info, extra = '') {
  frames++;
  time += dt;
  if (time < 0.5) return;
  fpsNow = frames / time;
  frames = 0;
  time = 0;
  if (!shown) return;
  statsEl.textContent = `${Math.round(fpsNow)} fps\ndraw ${info.render.calls}\ntri ${info.render.triangles}` + (extra ? '\n' + extra : '');
}

// 지도 출처 표시
export function setAttribution(text) {
  document.getElementById('attr').textContent = text;
}

// 불러오는 중 글자 (빈 글자면 숨김)
export function setLoading(text) {
  const el = document.getElementById('loading');
  el.textContent = text;
  el.style.display = text ? '' : 'none';
}

// ---------- 첫 화면: 카드 고르고 '출발' ----------
let titleChoice = null;
export function initTitle(onGo) {
  const choice = titleChoice = { mode: 'dest', dest: 'random', time: 'day', weather: 'clear', bus: '0' };
  document.querySelectorAll('.card').forEach(card => card.addEventListener('click', () => {
    document.querySelectorAll('.card').forEach(c => c.classList.toggle('on', c === card));
    choice.mode = card.dataset.mode;
  }));
  document.querySelectorAll('.chips').forEach(group => group.addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    group.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chip));
    choice[group.dataset.key] = chip.dataset.v;
  }));
  document.getElementById('go').addEventListener('click', () => onGo({ ...choice }));
  return choice;
}
export function showTitle(on) { document.body.classList.toggle('playing', !on); }
// ---------- 시점: 3인칭 ↔ 1인칭 (C 키 또는 버튼) ----------
export const view = { first: localStorage.getItem('jk27.view') === '1' };
function setViewLabel() { document.getElementById('view').textContent = view.first ? '3인칭 (C)' : '1인칭 (C)'; }
function toggleView() { view.first = !view.first; localStorage.setItem('jk27.view', view.first ? '1' : '0'); setViewLabel(); }

export function onExit(fn) { document.getElementById('exit').addEventListener('click', fn); }

// ---------- 안내 글, 잠깐 뜨는 글, 결과 창 ----------
let lastMission = '';
export function setMission(html) {
  if (html === lastMission) return;
  lastMission = html;
  document.getElementById('mission').innerHTML = html;
}
let toastTimer = 0;
export function toast(text, sec = 2.2) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), sec * 1000);
}
export function showResult(title, rows, onAgain, onHome) {
  document.getElementById('res-title').textContent = title;
  document.getElementById('res-rows').innerHTML = rows.map(r => `<div>${r}</div>`).join('');
  const box = document.getElementById('result');
  box.classList.add('on');
  document.getElementById('again').onclick = () => { box.classList.remove('on'); onAgain(); };
  document.getElementById('home').onclick = () => { box.classList.remove('on'); onHome(); };
}
export function hideResult() { document.getElementById('result').classList.remove('on'); }

// ---------- 미니맵: 지도를 한 번 그려 두고, 차 방향이 위가 되게 돌려서 보여 준다 ----------
const MM = { cv: null, ctx: null, map: null, S: 0.5, x0: 0, z0: 0, size: 176, timer: 0 };
export function initMinimap(data) {
  MM.cv = document.getElementById('minimap');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  MM.cv.width = MM.cv.height = MM.size * dpr;
  MM.ctx = MM.cv.getContext('2d');
  MM.ctx.scale(dpr, dpr);
  const [xmin, zmin, xmax, zmax] = data.rect;
  MM.x0 = xmin; MM.z0 = zmin;
  const S = MM.S, c = document.createElement('canvas');
  c.width = Math.ceil((xmax - xmin) * S); c.height = Math.ceil((zmax - zmin) * S);
  const g = c.getContext('2d');
  g.fillStyle = '#e4e0d2'; g.fillRect(0, 0, c.width, c.height);
  const poly = (list, color) => {
    g.fillStyle = color;
    for (const a of list) {
      g.beginPath();
      for (let i = 0; i < a.p.length; i += 2) g.lineTo((a.p[i] - xmin) * S, (a.p[i + 1] - zmin) * S);
      g.closePath(); g.fill();
    }
  };
  poly(data.parks, '#b5d6a0');
  poly(data.water, '#8fbde0');
  poly(data.buildings, '#cfc9ba');
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const pass of [0, 1]) for (const r of data.roads) {
    g.strokeStyle = pass ? (r.c === 0 ? '#fff4c2' : '#ffffff') : '#a8a8a8';
    g.lineWidth = Math.max(1.5, r.w * S) + (pass ? 0 : 1.5);
    g.beginPath();
    for (let i = 0; i < r.p.length; i += 2) g.lineTo((r.p[i] - xmin) * S, (r.p[i + 1] - zmin) * S);
    g.stroke();
  }
  MM.map = c;
}
// route: [x,z,...] 길 안내 선, goal: {x,z} 목표
export function drawMinimap(car, route, goal, dt) {
  MM.timer += dt;
  if (MM.timer < 1 / 15) return; // 초당 15번만 다시 그린다
  MM.timer = 0;
  const g = MM.ctx, R = MM.size / 2, k = 0.6; // 1px = 1/0.6 m → 반지름 약 150m
  g.save();
  g.clearRect(0, 0, MM.size, MM.size);
  g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#d8d4c6'; g.fillRect(0, 0, MM.size, MM.size);
  g.translate(R, R);
  g.rotate(car.h - Math.PI);               // 차가 바라보는 쪽이 위
  const s = k / MM.S;
  g.drawImage(MM.map, -(car.x - MM.x0) * k, -(car.z - MM.z0) * k, MM.map.width * s, MM.map.height * s);
  if (route && route.length >= 4) {
    g.strokeStyle = 'rgba(20,140,255,0.9)'; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < route.length; i += 2) g.lineTo((route[i] - car.x) * k, (route[i + 1] - car.z) * k);
    g.stroke();
  }
  let gx = 0, gz = 0, far = false;
  if (goal) {
    gx = (goal.x - car.x) * k; gz = (goal.z - car.z) * k;
    far = Math.hypot(gx, gz) > R - 12;
    if (!far) { g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(gx, gz, 6, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  }
  g.restore();
  // 목표가 미니맵 밖이면 가장자리에 화살표
  if (goal && far) {
    const a = Math.atan2(gz, gx) + (car.h - Math.PI);
    const ax = R + Math.cos(a) * (R - 14), az = R + Math.sin(a) * (R - 14);
    g.save(); g.translate(ax, az); g.rotate(a);
    g.fillStyle = '#ff3b30'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, -8); g.lineTo(-3, 0); g.lineTo(-7, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  // 내 차 (가운데, 위를 향한 삼각형)
  g.fillStyle = '#ffd84d'; g.strokeStyle = '#222'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(R, R - 9); g.lineTo(R - 6, R + 6); g.lineTo(R + 6, R + 6); g.closePath(); g.fill(); g.stroke();
}
