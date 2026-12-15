// 화면: 입력(키보드·터치), 속도계, fps·draw call 표시와 설정
const KEY = 'jamsil-show-stats';
const MAX_WHEEL = 450;               // 터치 핸들: 끝에서 끝까지 2바퀴 반(±450도)

export const input = { steer: 0, gas: 0, brake: 0 };
const keys = new Set();
const touch = { wheel: 0, wheelId: null, wheelLast: 0, gas: false, brake: false };

let statsEl, statsBox, speedEl, gearEl, wheelEl;
let shown = true, frames = 0, time = 0, lastKmh = -1, lastGear = '';

export function initUI(tablet) {
  statsEl = document.getElementById('stats');
  statsBox = document.getElementById('opt-stats');
  speedEl = document.getElementById('speed');
  gearEl = document.getElementById('gear');
  shown = localStorage.getItem(KEY) !== '0';
  statsBox.checked = shown;
  statsEl.style.display = shown ? '' : 'none';
  statsBox.addEventListener('change', () => {
    shown = statsBox.checked;
    localStorage.setItem(KEY, shown ? '1' : '0');
    statsEl.style.display = shown ? '' : 'none';
  });

  addEventListener('keydown', e => { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); });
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
  const keySteer = (left ? 1 : 0) - (right ? 1 : 0);
  input.steer = keySteer !== 0 ? keySteer : -touch.wheel / MAX_WHEEL;
  input.gas = up || touch.gas ? 1 : 0;
  input.brake = down || touch.brake ? 1 : 0;
}

// 속도계: 값이 바뀔 때만 글자를 고친다
export function updateSpeed(car) {
  const kmh = Math.round(car.kmh);
  if (kmh !== lastKmh) { speedEl.textContent = kmh; lastKmh = kmh; }
  const gear = car.v < -0.1 || car.reverse ? 'R' : car.kmh < 0.5 ? 'N' : 'D';
  if (gear !== lastGear) { gearEl.textContent = gear; gearEl.className = gear === 'R' ? 'rev' : ''; lastGear = gear; }
}

// 0.5초마다 한 번만 fps 글자를 바꾼다
export function updateStats(dt, info) {
  if (!shown) return;
  frames++;
  time += dt;
  if (time < 0.5) return;
  const fps = Math.round(frames / time);
  statsEl.textContent = `${fps} fps\ndraw ${info.render.calls}\ntri ${info.render.triangles}`;
  frames = 0;
  time = 0;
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
