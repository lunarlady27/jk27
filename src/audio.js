// 소리: 엔진(디젤·CNG·전기·승용차), 시동, 사이드브레이크 공기 소리, 문 열림·닫힘, 하차벨.
// 기본은 WebAudio로 만든 소리. public/sounds/ 에 녹음 파일(아래 이름의 .mp3)을 넣으면 그 소리를 대신 쓴다.
const FILES = ['start', 'air_set', 'air_release', 'door_open', 'door_close', 'bell', 'engine'];
let ac = null, master = null, noiseBuf = null, muted = false;
const samples = {};
let eng = null; // 지금 돌고 있는 엔진 소리

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // 녹음 파일이 있으면 불러 둔다 (없으면 조용히 넘어감)
  for (const n of FILES) {
    fetch(new URL(`sounds/${n}.mp3`, document.baseURI)).then(r => r.ok ? r.arrayBuffer() : null)
      .then(b => b && ac.decodeAudioData(b)).then(buf => { if (buf) samples[n] = buf; }).catch(() => {});
  }
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; }

const now = () => ac.currentTime;
function noise(loop = false) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = loop; return s; }
function env(g, t, a, peak, hold, rel) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
}
function playSample(name, vol = 1) {
  if (!samples[name]) return false;
  const s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = samples[name]; g.gain.value = vol; s.connect(g).connect(master); s.start();
  return true;
}
function tone(type, f, t, a, peak, hold, rel, to = master) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = f; env(g, t, a, peak, hold, rel);
  o.connect(g).connect(to); o.start(t); o.stop(t + a + hold + rel + 0.05);
  return o;
}

// 공기 빠지는 소리 (높은 쉭 소리)
function hiss(len, peak, freq = 2500) {
  const t = now(), s = noise(), f = ac.createBiquadFilter(), g = ac.createGain();
  f.type = 'highpass'; f.frequency.value = freq;
  env(g, t, 0.015, peak, len * 0.3, len * 0.7);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + len + 0.1);
}

// 시동: 스타터 모터가 '드르륵' 돌다가 엔진이 걸린다. 전기 버스는 '띠링'
export function starter(kind, type, done) {
  if (!ac) { done(); return; }
  if (type === 'electric') {
    const t = now();
    tone('sine', 880, t, 0.01, 0.25, 0.05, 0.4); tone('sine', 1320, t + 0.18, 0.01, 0.25, 0.05, 0.6);
    setTimeout(done, 450); return;
  }
  if (playSample('start')) { setTimeout(done, 1200); return; }
  const t = now(), len = kind === 'bus' ? 1.3 : 0.8;
  const o = ac.createOscillator(), lf = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain(), f = ac.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(110, t + len);
  lf.type = 'square'; lf.frequency.value = kind === 'bus' ? 7 : 11;
  lg.gain.value = 0.18; g.gain.value = 0.2;
  lf.connect(lg).connect(g.gain);
  f.type = 'lowpass'; f.frequency.value = 900;
  o.connect(f).connect(g).connect(master);
  o.start(t); lf.start(t); o.stop(t + len); lf.stop(t + len);
  setTimeout(done, len * 1000 - 100);
}

// 엔진 소리 켜기/끄기. 회전수에 따라 높이와 크기가 바뀐다
export function engineOn(kind, type) {
  if (!ac) return;
  engineOff();
  const out = ac.createGain(); out.gain.value = 0; out.connect(master);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.connect(out);
  const nodes = [];
  if (samples.engine) {
    const s = ac.createBufferSource(); s.buffer = samples.engine; s.loop = true; s.connect(lp); s.start();
    eng = { out, lp, kind, type, sample: s, nodes: [s] };
  } else if (type === 'electric') {
    const w = ac.createOscillator(); w.type = 'sine'; w.frequency.value = 300;
    const h = ac.createOscillator(); h.type = 'triangle'; h.frequency.value = 50;
    const hg = ac.createGain(); hg.gain.value = 0.25;
    w.connect(lp); h.connect(hg).connect(lp); w.start(); h.start();
    lp.frequency.value = 4000;
    eng = { out, lp, kind, type, whine: w, nodes: [w, h] };
  } else {
    // 디젤: 톱니파 + 낮은 사각파 + 터지는 소리(잡음을 폭발 주기로 흔든다)
    const o1 = ac.createOscillator(); o1.type = 'sawtooth';
    const o2 = ac.createOscillator(); o2.type = 'square';
    const g2 = ac.createGain(); g2.gain.value = 0.35;
    const n = noise(true), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.8;
    const am = ac.createGain(); am.gain.value = 0.3;
    const lfo = ac.createOscillator(); lfo.type = 'square';
    const depth = ac.createGain(); depth.gain.value = type === 'cng' ? 0.1 : 0.3; // 천연가스는 덜 덜컥거린다
    lfo.connect(depth).connect(am.gain);
    o1.connect(lp); o2.connect(g2).connect(lp); n.connect(bp).connect(am).connect(lp);
    for (const x of [o1, o2, n, lfo]) x.start();
    eng = { out, lp, kind, type, o1, o2, lfo, nodes: [o1, o2, n, lfo] };
    nodes.push(o1);
  }
  out.gain.setTargetAtTime(kind === 'bus' ? 0.35 : 0.22, now(), 0.3);
}
export function engineOff() {
  if (!eng) return;
  const e = eng; eng = null;
  e.out.gain.setTargetAtTime(0, now(), 0.25);
  setTimeout(() => { e.nodes.forEach(n => { try { n.stop(); } catch { /* 이미 멈춤 */ } }); e.out.disconnect(); }, 1500);
}
// 매 프레임: rpm(회전수), load(가속 페달 0~1)
export function engineUpdate(rpm, load, idle) {
  if (!eng) return;
  const t = now(), k = 0.05;
  if (eng.sample) { eng.sample.playbackRate.setTargetAtTime(Math.max(0.5, rpm / idle), t, k); eng.lp.frequency.setTargetAtTime(1500 + load * 4000, t, k); }
  else if (eng.whine) { eng.whine.frequency.setTargetAtTime(220 + rpm * 0.6, t, k); eng.out.gain.setTargetAtTime(0.05 + load * 0.08 + rpm / 2500 * 0.06, t, 0.1); return; }
  else {
    const cyl = eng.kind === 'bus' ? 3 : 4;                 // 한 바퀴에 터지는 횟수(6기통 디젤 3, 승용차 4기통×2배 높이)
    const f = rpm / 60 * cyl * (eng.kind === 'bus' ? 1 : 2);
    eng.o1.frequency.setTargetAtTime(f, t, k);
    eng.o2.frequency.setTargetAtTime(f / 2, t, k);
    eng.lfo.frequency.setTargetAtTime(f / 2, t, k);
    eng.lp.frequency.setTargetAtTime(250 + load * 900 + rpm * 0.25, t, k);
  }
  eng.out.gain.setTargetAtTime((eng.kind === 'bus' ? 0.3 : 0.18) + load * 0.15, t, 0.15);
}

// 사이드브레이크: 걸 때 '푸쉬익', 풀 때 '칙'
export function airBrake(set) {
  if (!ac) return;
  if (playSample(set ? 'air_set' : 'air_release')) return;
  if (set) hiss(1.0, 0.35, 1800); else { hiss(0.3, 0.3, 3000); tone('sine', 90, now(), 0.005, 0.2, 0.02, 0.1); }
}
// 문: 공기 소리 + '삐 삐 삐' + 끝에 '쿵'
export function door(open) {
  if (!ac) return;
  if (playSample(open ? 'door_open' : 'door_close')) return;
  const t = now();
  hiss(0.7, 0.25, 1200);
  for (let i = 0; i < 3; i++) tone('square', open ? 1050 : 820, t + i * 0.32, 0.005, 0.07, 0.15, 0.03);
  tone('sine', 70, t + 1.0, 0.005, 0.5, 0.02, 0.18);
}
// 하차벨: '띵동'
export function bell() {
  if (!ac) return;
  if (playSample('bell')) return;
  const t = now();
  tone('sine', 1318, t, 0.005, 0.3, 0.05, 0.6);
  tone('sine', 1046, t + 0.38, 0.005, 0.3, 0.05, 0.9);
}
// 경고: 짧은 '삑'
export function beep() { if (ac) tone('square', 1500, now(), 0.005, 0.08, 0.08, 0.03); }
