// =============================================================
//  사운드 (WebAudio 합성: 엔진, 경적, 문, 동전, 충돌, 교통카드)
// =============================================================
'use strict';
const AUDIO = {
  ctx: null, master: null, eng: null, engGain: null, engFilter: null, on: true, vol: 0.6,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      this.ctx = new C();
      this.master = this.ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ctx.destination);
      this.eng = this.ctx.createOscillator(); this.eng.type = 'sawtooth'; this.eng.frequency.value = 40;
      this.eng2 = this.ctx.createOscillator(); this.eng2.type = 'square'; this.eng2.frequency.value = 20;
      this.engFilter = this.ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 400;
      this.engGain = this.ctx.createGain(); this.engGain.gain.value = 0;
      const g2 = this.ctx.createGain(); g2.gain.value = 0.4;
      this.eng.connect(this.engFilter); this.eng2.connect(g2); g2.connect(this.engFilter);
      this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
      this.eng.start(); this.eng2.start();
    } catch (e) { this.ctx = null; }
  },
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; },
  engine(speed, thr, kind, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = kind === 'bus' ? 32 : kind === 'ev' ? 0 : 45;
    const f = base + Math.abs(speed) * (kind === 'bus' ? 2.2 : 3.4) % 70 + Math.abs(speed) * 0.9;
    this.eng.frequency.setTargetAtTime(Math.max(25, f), t, 0.08);
    this.eng2.frequency.setTargetAtTime(Math.max(12, f / 2), t, 0.08);
    this.engFilter.frequency.setTargetAtTime(250 + thr * 700 + Math.abs(speed) * 12, t, 0.1);
    this.engGain.gain.setTargetAtTime(active && this.on ? (0.05 + thr * 0.06) : 0, t, 0.15);
  },
  tone(freq, dur, type, vol, when, slide) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + (when || 0);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol, freq, when) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + (when || 0);
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1000; f.Q.value = 0.7;
    const g = this.ctx.createGain(); g.gain.value = vol || 0.3;
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t);
  },
  horn(bus) { this.tone(bus ? 330 : 440, 0.45, 'square', 0.12); this.tone(bus ? 262 : 554, 0.45, 'square', 0.1); },
  honkAI(dist) { const v = Math.max(0.02, 0.12 - dist * 0.003); this.tone(415, 0.3, 'square', v); this.tone(523, 0.3, 'square', v * 0.8); },
  door() { this.noise(0.7, 0.35, 2500); this.tone(880, 0.15, 'sine', 0.08, 0.05); this.tone(660, 0.2, 'sine', 0.08, 0.2); },
  card() { this.tone(1760, 0.09, 'square', 0.08); this.tone(2093, 0.12, 'square', 0.06, 0.08); },
  coin() { this.tone(988, 0.1, 'square', 0.1); this.tone(1319, 0.25, 'square', 0.1, 0.08); },
  crash(v) { this.noise(0.4, Math.min(0.6, 0.15 + v * 0.03), 400); this.tone(90, 0.3, 'sawtooth', 0.15, 0, 40); },
  ui() { this.tone(660, 0.06, 'triangle', 0.08); },
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.14, i * 0.12)); },
  bad() { this.tone(220, 0.25, 'sawtooth', 0.12); this.tone(160, 0.35, 'sawtooth', 0.12, 0.15); },
  splash() { this.noise(1.2, 0.5, 600); },
  bell() { this.tone(1200, 0.15, 'sine', 0.12); this.tone(1200, 0.15, 'sine', 0.12, 0.2); },
};
