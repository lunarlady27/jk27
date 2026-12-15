// 만들기: '버스 만들기'(3D 미리 보기)와 '계기판 만들기'(움직이는 미리 보기). 이 브라우저에 저장된다
import * as THREE from 'three';
import { makeBusMesh, ENGINES, DEFAULT_BUS, loadBuses, saveBuses } from './bus.js';
import { STYLES, THEMES, drawCluster, loadCluster, saveCluster } from './cluster.js';

const BODY = ['#2f9a56', '#1e6bff', '#e8402f', '#f2b705', '#7b4bd6', '#ff7eb6', '#12a5a5', '#f4f4f4', '#33373d'];
const STRIPE = ['#ffffff', '#ffd84d', '#1d1d1d', '#ff5c93', '#4dd2ff', '#e8402f'];
const DESTS = ['잠실역', '롯데월드타워', '석촌호수', '종합운동장', '송파구청'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chips = (key, list, cur) => `<div class="chips" data-key="${key}">${list.map(([v, t]) =>
  `<button class="chip${String(v) === String(cur) ? ' on' : ''}" data-v="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
const swatches = (key, list, cur) => `<div class="sw" data-key="${key}">${list.map(c =>
  `<button class="swc${c === cur ? ' on' : ''}" data-v="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}
  <input type="color" data-key="${key}" value="${cur}"></div>`;

let panel = null;
function openPanel(html) {
  if (!panel) { panel = document.createElement('div'); panel.id = 'workshop'; document.body.appendChild(panel); }
  panel.innerHTML = html;
  panel.classList.add('on');
  return panel;
}
function closePanel() { if (panel) { panel.classList.remove('on'); panel.innerHTML = ''; } }

// ---------- 버스 만들기 ----------
let prev = null; // 미리 보기 렌더러(한 번만 만든다)
export function openBusMaker(onDone) {
  const list = loadBuses();
  let idx = 0, cfg = { ...list[0] };
  const p = openPanel(`<div class="wbox"><h2>버스 만들기</h2>
    <div class="wrow"><canvas id="bus3d"></canvas><div class="wform" id="bform"></div></div>
    <div class="wbtns"><button id="bsave" class="wmain">저장</button><button id="bnew">새 버스</button><button id="bdel">지우기</button><button id="bclose">닫기</button></div></div>`);
  if (!prev) {
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    const sc = new THREE.Scene(); sc.background = new THREE.Color(0xdde6ee);
    sc.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(-8, 12, 6); sc.add(sun);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 32).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xb9c0c7 }));
    sc.add(floor);
    prev = { r, sc, cam: new THREE.PerspectiveCamera(35, 1.6, 0.5, 200), mesh: null, raf: 0 };
  }
  const cv = p.querySelector('#bus3d');
  cv.replaceWith(prev.r.domElement); prev.r.domElement.id = 'bus3d';
  const build = () => {
    if (prev.mesh) prev.sc.remove(prev.mesh.group);
    prev.mesh = makeBusMesh(cfg, true);
    prev.mesh.doors.forEach(d => { d.t = 0; });
    prev.sc.add(prev.mesh.group);
  };
  const loop = () => {
    const el = prev.r.domElement, w = el.clientWidth || 400, h = el.clientHeight || 260;
    if (el.width !== Math.round(w * prev.r.getPixelRatio()) || el.height !== Math.round(h * prev.r.getPixelRatio())) prev.r.setSize(w, h, false);
    if (Math.abs(prev.cam.aspect - w / h) > 0.01) { prev.cam.aspect = w / h; prev.cam.updateProjectionMatrix(); }
    const a = performance.now() / 4000, d = cfg.len + 11;
    prev.cam.position.set(Math.sin(a) * d, 4.5, Math.cos(a) * d);
    prev.cam.lookAt(0, 1.4, 0);
    prev.r.render(prev.sc, prev.cam);
    prev.raf = requestAnimationFrame(loop);
  };
  const form = () => {
    const E = ENGINES[cfg.engine];
    p.querySelector('#bform').innerHTML = `
      <div class="saved">${list.map((b, i) => `<button class="chip${i === idx ? ' on' : ''}" data-i="${i}">${esc(b.name)}</button>`).join('')}</div>
      <label>버스 이름 <input data-f="name" maxlength="12" value="${esc(cfg.name)}"></label>
      <label>만든 회사 (지어낸 이름) <input data-f="brand" maxlength="10" value="${esc(cfg.brand)}"></label>
      <div class="two"><label>노선 번호 <input data-f="route" maxlength="5" value="${esc(cfg.route)}"></label>
      <label>행선지 <input data-f="dest" maxlength="8" value="${esc(cfg.dest)}" list="dests"></label></div>
      <datalist id="dests">${DESTS.map(d => `<option value="${d}">`).join('')}</datalist>
      <div class="lbl">차체 색</div>${swatches('color', BODY, cfg.color)}
      <div class="lbl">띠 색</div>${swatches('stripe', STRIPE, cfg.stripe)}
      <div class="lbl">길이</div>${chips('len', [[9, '9m 중형'], [11, '11m 대형'], [12, '12m 장대']], cfg.len)}
      <div class="lbl">엔진</div>${chips('engine', Object.entries(ENGINES).map(([k, e]) => [k, e.label]), cfg.engine)}
      <div class="stat">가속 ${'●'.repeat(Math.round(E.accel * (11 / cfg.len) ** 0.5 * 1.5))} · 최고 ${E.vmax} km/h${cfg.engine === 'electric' ? ' · 조용해요' : ''}</div>
      <div class="lbl">지붕 에어컨</div>${chips('roof', [['true', '있음'], ['false', '없음']], String(cfg.roof))}
      <div class="lbl">창문</div>${chips('glass', [['dark', '진하게'], ['light', '밝게']], cfg.glass)}`;
  };
  const set = (k, v) => {
    if (k === 'len') v = +v;
    if (k === 'roof') v = v === 'true';
    cfg[k] = v;
    if (k !== 'name' && k !== 'brand') build();
    if (k !== 'name' && k !== 'brand' && k !== 'route' && k !== 'dest') form();
  };
  p.querySelector('#bform').addEventListener('click', e => {
    const s = e.target.closest('[data-i]');
    if (s) { idx = +s.dataset.i; cfg = { ...list[idx] }; build(); form(); return; }
    const c = e.target.closest('.chip,.swc');
    if (c && c.parentElement.dataset.key) set(c.parentElement.dataset.key, c.dataset.v);
  });
  p.querySelector('#bform').addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.f) set(t.dataset.f, t.value);
    else if (t.type === 'color') set(t.dataset.key, t.value);
  });
  p.querySelector('#bsave').onclick = () => { list[idx] = { ...cfg }; saveBuses(list); form(); toastIn(p, '저장했어요'); };
  p.querySelector('#bnew').onclick = () => {
    if (list.length >= 6) { toastIn(p, '버스는 6대까지 저장돼요'); return; }
    list.push({ ...DEFAULT_BUS, name: `내 버스 ${list.length + 1}` }); idx = list.length - 1; cfg = { ...list[idx] }; build(); form();
  };
  p.querySelector('#bdel').onclick = () => {
    if (list.length <= 1) { toastIn(p, '한 대는 남겨 두어야 해요'); return; }
    list.splice(idx, 1); saveBuses(list); idx = 0; cfg = { ...list[0] }; build(); form();
  };
  p.querySelector('#bclose').onclick = () => { cancelAnimationFrame(prev.raf); closePanel(); onDone && onDone(); };
  build(); form(); loop();
}

// ---------- 계기판 만들기 ----------
export function openClusterMaker(onDone) {
  const cfg = loadCluster();
  const p = openPanel(`<div class="wbox"><h2>계기판 만들기</h2>
    <canvas id="cprev" width="720" height="300"></canvas><div class="wform" id="cform"></div>
    <div class="wbtns"><button id="csave" class="wmain">저장</button><button id="cclose">닫기</button></div></div>`);
  const cv = p.querySelector('#cprev');
  const form = () => {
    p.querySelector('#cform').innerHTML = `
      <div class="lbl">모양</div>${chips('style', Object.entries(STYLES), cfg.style)}
      <div class="lbl">색 묶음</div>${chips('theme', Object.entries(THEMES).map(([k, t]) => [k, t.label]), cfg.theme)}
      <div class="lbl">내 색으로</div><div class="colors">${[['bg', '바탕'], ['ink', '글자'], ['needle', '바늘'], ['accent', '강조']].map(([k, t]) =>
        `<label>${t} <input type="color" data-c="${k}" value="${cfg.colors[k]}"></label>`).join('')}</div>
      <div class="lbl">속도 눈금 끝</div>${chips('max', [[100, '100'], [120, '120'], [160, '160'], [200, '200']], cfg.max)}
      <div class="lbl">보일 것</div><div class="checks">${[['rpm', '회전수'], ['gear', '기어'], ['fuel', '연료'], ['air', '공기압(버스)'], ['lamps', '경고등'], ['clock', '시계']].map(([k, t]) =>
        `<label><input type="checkbox" data-s="${k}"${cfg.show[k] ? ' checked' : ''}> ${t}</label>`).join('')}</div>`;
  };
  p.querySelector('#cform').addEventListener('click', e => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const k = c.parentElement.dataset.key;
    if (k === 'theme') { cfg.theme = c.dataset.v; cfg.colors = { ...THEMES[c.dataset.v] }; }
    else cfg[k] = k === 'max' ? +c.dataset.v : c.dataset.v;
    form();
  });
  p.querySelector('#cform').addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.c) cfg.colors[t.dataset.c] = t.value;
    if (t.dataset.s) cfg.show[t.dataset.s] = t.checked;
  });
  // 미리 보기: 바늘이 오르내리고 경고등이 깜빡인다
  let raf = 0;
  const loop = () => {
    const t = performance.now() / 1000, k = (Math.sin(t * 0.7) + 1) / 2;
    drawCluster(cv, cfg, { kmh: k * cfg.max * 0.8, rpm: 700 + k * 1600, rpmMax: 2500, gear: 1 + Math.floor(k * 5), rev: false,
      fuel: 0.7, air: 4 + k * 5, engineOn: true, park: k < 0.1, doors: [k < 0.2, k < 0.15], stop: Math.sin(t * 3) > 0, elec: false });
    raf = requestAnimationFrame(loop);
  };
  p.querySelector('#csave').onclick = () => { saveCluster(cfg); toastIn(p, '저장했어요'); };
  p.querySelector('#cclose').onclick = () => { cancelAnimationFrame(raf); closePanel(); onDone && onDone(cfg); };
  form(); loop();
}

function toastIn(p, text) {
  let t = p.querySelector('.wtoast');
  if (!t) { t = document.createElement('div'); t.className = 'wtoast'; p.querySelector('.wbox').appendChild(t); }
  t.textContent = text; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 1500);
}
