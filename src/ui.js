// 화면: fps·draw call 표시와 설정
const KEY = 'jamsil-show-stats';
let el, box;
let shown = true;
let frames = 0, time = 0;

export function initUI() {
  el = document.getElementById('stats');
  box = document.getElementById('opt-stats');
  shown = localStorage.getItem(KEY) !== '0';
  box.checked = shown;
  el.style.display = shown ? '' : 'none';
  box.addEventListener('change', () => {
    shown = box.checked;
    localStorage.setItem(KEY, shown ? '1' : '0');
    el.style.display = shown ? '' : 'none';
  });
}

// 0.5초마다 한 번만 글자를 바꾼다
export function updateStats(dt, info) {
  if (!shown) return;
  frames++;
  time += dt;
  if (time < 0.5) return;
  const fps = Math.round(frames / time);
  el.textContent = `${fps} fps\ndraw ${info.render.calls}\ntri ${info.render.triangles}`;
  frames = 0;
  time = 0;
}
