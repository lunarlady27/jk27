// 계기판: 캔버스에 그린다(화면 아래 가운데 + 1인칭 운전석 화면). '계기판 만들기'에서 모양·색·항목을 고른다
const KEY = 'jk27.cluster';
export const THEMES = {
  night: { label: '밤하늘', bg: '#0e1420', ink: '#e8f0ff', needle: '#ff4d4d', accent: '#4dd2ff' },
  pink: { label: '딸기우유', bg: '#fff0f6', ink: '#5a2340', needle: '#ff5c93', accent: '#ffb000' },
  retro: { label: '옛날 버스', bg: '#f3e6c8', ink: '#2b2116', needle: '#e0601a', accent: '#2f6f4f' },
  neon: { label: '형광', bg: '#050805', ink: '#b6ffb0', needle: '#39ff14', accent: '#ffe600' },
  white: { label: '하얀 고급', bg: '#f4f6f8', ink: '#1d2430', needle: '#1e6bff', accent: '#ff7a1a' },
};
export const STYLES = { analog: '바늘 두 개', retro: '반달 하나', digital: '숫자', bar: '막대' };
export const DEFAULT_CLUSTER = {
  style: 'analog', theme: 'night', colors: { ...THEMES.night }, max: 120,
  show: { rpm: true, fuel: true, air: true, gear: true, clock: true, lamps: true },
};

export function loadCluster() {
  try { const c = JSON.parse(localStorage.getItem(KEY)); if (c && c.style) return { ...DEFAULT_CLUSTER, ...c, show: { ...DEFAULT_CLUSTER.show, ...c.show }, colors: { ...DEFAULT_CLUSTER.colors, ...c.colors } }; } catch { /* 없음 */ }
  return structuredClone(DEFAULT_CLUSTER);
}
export function saveCluster(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* 저장 안 됨 */ } }

const TAU = Math.PI * 2;
function dial(x, cx, cy, r, val, max, step, label, C, a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, unit = '') {
  x.lineWidth = Math.max(2, r * 0.04);
  x.strokeStyle = C.ink; x.globalAlpha = 0.25;
  x.beginPath(); x.arc(cx, cy, r, a0, a0 + sweep); x.stroke();
  x.globalAlpha = 1;
  // 빨간 영역(끝 15%)
  x.strokeStyle = C.needle; x.globalAlpha = 0.6;
  x.beginPath(); x.arc(cx, cy, r, a0 + sweep * 0.85, a0 + sweep); x.stroke();
  x.globalAlpha = 1;
  x.fillStyle = C.ink; x.strokeStyle = C.ink;
  x.font = `bold ${Math.round(r * 0.17)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let v = 0; v <= max + 0.01; v += step) {
    const a = a0 + sweep * v / max, c = Math.cos(a), s = Math.sin(a);
    x.lineWidth = 2;
    x.beginPath(); x.moveTo(cx + c * r * 0.86, cy + s * r * 0.86); x.lineTo(cx + c * r, cy + s * r); x.stroke();
    x.fillText(label(v), cx + c * r * 0.68, cy + s * r * 0.68);
  }
  const a = a0 + sweep * Math.min(val, max * 1.02) / max;
  x.strokeStyle = C.needle; x.lineWidth = Math.max(3, r * 0.05); x.lineCap = 'round';
  x.beginPath(); x.moveTo(cx - Math.cos(a) * r * 0.12, cy - Math.sin(a) * r * 0.12); x.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9); x.stroke();
  x.fillStyle = C.needle; x.beginPath(); x.arc(cx, cy, r * 0.08, 0, TAU); x.fill();
  if (unit) { x.fillStyle = C.ink; x.font = `${Math.round(r * 0.13)}px sans-serif`; x.fillText(unit, cx, cy + r * 0.45); }
}
function bar(x, bx, by, w, h, f, label, C, warn) {
  x.fillStyle = C.ink; x.globalAlpha = 0.18; x.fillRect(bx, by, w, h); x.globalAlpha = 1;
  x.fillStyle = warn ? C.needle : C.accent; x.fillRect(bx, by, w * Math.max(0, Math.min(1, f)), h);
  x.fillStyle = C.ink; x.font = `${Math.round(h * 1.1 + 4)}px sans-serif`; x.textAlign = 'left'; x.textBaseline = 'bottom';
  x.fillText(label, bx, by - 2);
}
// 경고등: 사이드브레이크(P), 문(앞·뒤), 하차벨(STOP), 시동 꺼짐, 연료 부족
function lamps(x, lx, ly, size, S, C) {
  const list = [
    [S.park, '(P)', '#ff3b30'], [!S.engineOn, '시동', '#ffcc00'], [S.doors && S.doors[0], '앞문', '#ff9500'],
    [S.doors && S.doors[1], '뒷문', '#ff9500'], [S.stop, 'STOP', '#ff3b30'], [S.fuel < 0.12, '연료', '#ffcc00'],
  ];
  x.font = `bold ${size}px sans-serif`; x.textAlign = 'left'; x.textBaseline = 'middle';
  let px = lx;
  for (const [on, t, col] of list) {
    if (S.doors === null && (t === '앞문' || t === '뒷문' || t === 'STOP')) continue;
    x.fillStyle = on ? col : C.ink; x.globalAlpha = on ? 1 : 0.15;
    x.fillText(t, px, ly);
    px += x.measureText(t).width + size * 0.6;
  }
  x.globalAlpha = 1;
}

// S: { kmh, rpm, rpmMax, gear, rev, fuel, air(버스만, 아니면 null), engineOn, park, doors([앞,뒤] 또는 null), stop, elec }
export function drawCluster(cv, cfg, S) {
  const x = cv.getContext('2d'), W = cv.width, Hh = cv.height, C = cfg.colors, sh = cfg.show;
  x.clearRect(0, 0, W, Hh);
  x.fillStyle = C.bg;
  const rr = Hh * 0.18;
  x.beginPath(); x.roundRect(2, 2, W - 4, Hh - 4, rr); x.fill();
  x.strokeStyle = C.accent; x.lineWidth = 3; x.globalAlpha = 0.5; x.stroke(); x.globalAlpha = 1;
  const max = cfg.max, step = max <= 100 ? 20 : max <= 140 ? 20 : 40;
  const rpmMax = S.rpmMax, gearTxt = S.kmh < 0.5 && (S.park || !S.engineOn) ? 'P' : S.rev ? 'R' : S.kmh < 0.5 ? 'N' : 'D' + S.gear;
  const rpmLabel = S.elec ? '출력 %' : 'x1000 rpm';
  const rpmVal = S.elec ? S.rpm / rpmMax * 100 : S.rpm / 1000;
  const rpmTop = S.elec ? 100 : Math.ceil(rpmMax / 1000);
  const small = Math.round(Hh * 0.075);
  if (cfg.style === 'analog' || cfg.style === 'retro') {
    if (cfg.style === 'analog') {
      const r = Hh * 0.38;
      dial(x, W * 0.24, Hh * 0.47, r, S.kmh, max, step, v => v, C, undefined, undefined, 'km/h');
      if (sh.rpm) dial(x, W * 0.76, Hh * 0.47, r, rpmVal, rpmTop, S.elec ? 25 : 1, v => v, C, undefined, undefined, rpmLabel);
    } else {
      const r = Hh * 0.7;
      dial(x, W * 0.5, Hh * 0.86, r, S.kmh, max, step, v => v, C, Math.PI, Math.PI, '');
      if (sh.rpm) bar(x, W * 0.06, Hh * 0.2, W * 0.18, small * 0.8, rpmVal / rpmTop, S.elec ? '출력' : 'rpm', C);
    }
    x.fillStyle = C.ink; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `bold ${Math.round(Hh * 0.2)}px sans-serif`;
    const midY = cfg.style === 'retro' ? Hh * 0.62 : Hh * 0.34;
    x.fillText(Math.round(S.kmh), W * 0.5, midY);
    if (sh.gear) { x.font = `bold ${Math.round(Hh * 0.13)}px sans-serif`; x.fillStyle = C.accent; x.fillText(gearTxt, W * 0.5, midY + Hh * 0.17); }
  } else if (cfg.style === 'digital') {
    x.fillStyle = C.ink; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `bold ${Math.round(Hh * 0.42)}px sans-serif`;
    x.fillText(Math.round(S.kmh), W * 0.5, Hh * 0.5);
    x.font = `${Math.round(Hh * 0.09)}px sans-serif`; x.fillText('km/h', W * 0.5, Hh * 0.74);
    if (sh.rpm) {   // 위쪽 칸칸 막대
      const n = 20, f = rpmVal / rpmTop;
      for (let i = 0; i < n; i++) {
        x.fillStyle = i / n < f ? (i > n * 0.8 ? C.needle : C.accent) : C.ink;
        x.globalAlpha = i / n < f ? 1 : 0.15;
        x.fillRect(W * 0.2 + i * W * 0.6 / n, Hh * 0.1, W * 0.6 / n - 3, Hh * 0.08);
      }
      x.globalAlpha = 1;
    }
    if (sh.gear) { x.font = `bold ${Math.round(Hh * 0.2)}px sans-serif`; x.fillStyle = C.accent; x.fillText(gearTxt, W * 0.82, Hh * 0.48); }
  } else {
    // 막대: 속도와 회전수를 가로 막대로
    x.fillStyle = C.ink; x.textAlign = 'left'; x.textBaseline = 'middle';
    x.font = `bold ${Math.round(Hh * 0.3)}px sans-serif`;
    x.fillText(Math.round(S.kmh), W * 0.06, Hh * 0.36);
    x.font = `${Math.round(Hh * 0.09)}px sans-serif`; x.fillText('km/h', W * 0.06, Hh * 0.58);
    bar(x, W * 0.3, Hh * 0.32, W * 0.5, Hh * 0.1, S.kmh / max, '속도', C, S.kmh > max * 0.85);
    if (sh.rpm) bar(x, W * 0.3, Hh * 0.56, W * 0.5, Hh * 0.07, rpmVal / rpmTop, S.elec ? '출력' : '회전수', C, rpmVal / rpmTop > 0.85);
    if (sh.gear) { x.font = `bold ${Math.round(Hh * 0.2)}px sans-serif`; x.fillStyle = C.accent; x.textAlign = 'center'; x.fillText(gearTxt, W * 0.9, Hh * 0.4); }
  }
  // 아래 줄: 연료·공기압 막대, 경고등, 시계
  const by = Hh * 0.86;
  let bx = W * 0.06;
  if (sh.fuel) { bar(x, bx, by, W * 0.14, small * 0.7, S.fuel, S.elec ? '배터리' : '연료', C, S.fuel < 0.12); bx += W * 0.18; }
  if (sh.air && S.air !== null) { bar(x, bx, by, W * 0.14, small * 0.7, S.air / 9, `공기압 ${S.air.toFixed(1)}`, C, S.air < 5.5); bx += W * 0.18; }
  if (sh.lamps) lamps(x, Math.max(bx, W * 0.42), by - small * 0.1, small, S, C);
  if (sh.clock) {
    const d = new Date();
    x.fillStyle = C.ink; x.font = `${small}px sans-serif`; x.textAlign = 'right'; x.textBaseline = 'middle';
    x.fillText(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, W * 0.95, Hh * 0.1);
  }
}

// 차 상태 → 계기판 값
export function stateOf(car, doors, stop) {
  const bus = car.kind === 'bus';
  return {
    kmh: car.kmh, rpm: car.rpm, rpmMax: bus ? 2500 : 7000, gear: car.gear, rev: car.v < -0.1 || car.reverse,
    fuel: car.fuel, air: bus ? car.air : null, engineOn: car.engineOn, park: car.parkBrake,
    doors: bus ? doors : null, stop: bus && stop, elec: bus && car.cfg && car.cfg.engine === 'electric',
  };
}
