// =============================================================
//  공용 도구: 시드 난수, 지오메트리 병합 빌더, 캔버스 텍스처
// =============================================================
'use strict';
let _seed = 20261214;
function rnd() { _seed = (_seed * 1664525 + 1013904223) >>> 0; return _seed / 4294967296; }
function rr(a, b) { return a + (b - a) * rnd(); }
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
function rpick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

// 여러 박스/사각형을 하나의 BufferGeometry로 합치는 빌더 (성능용)
class GeoBuilder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.ix = []; this.v = 0; }
  _col(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }
  quad(a, b, c, d, nrm, hex, uvs) {
    const col = Array.isArray(hex) ? hex : this._col(hex);
    const pts = [a, b, c, d];
    uvs = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let i = 0; i < 4; i++) {
      this.p.push(pts[i][0], pts[i][1], pts[i][2]); this.n.push(nrm[0], nrm[1], nrm[2]);
      this.uv.push(uvs[i][0], uvs[i][1]); this.c.push(col[0], col[1], col[2]);
    }
    const v = this.v; this.ix.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
  }
  // 수평 사각형 (y 높이), 축 정렬
  flat(x0, z0, x1, z1, y, hex) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], hex);
  }
  // 임의 방향 띠 (중심선 p→q, 폭 w)
  strip(px, pz, qx, qz, w, y, hex) {
    const dx = qx - px, dz = qz - pz, l = Math.hypot(dx, dz) || 1;
    const rx = -dz / l * w / 2, rz = dx / l * w / 2;
    this.quad([px - rx, y, pz - rz], [px + rx, y, pz + rz], [qx + rx, y, qz + rz], [qx - rx, y, qz - rz], [0, 1, 0], hex);
  }
  // 박스 (측면 UV는 실제 크기 / 타일크기)
  box(cx, y0, cz, sx, sy, sz, hex, tile, opts) {
    opts = opts || {};
    const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2, y1 = y0 + sy;
    const tu = tile ? tile[0] : 1e9, tv = tile ? tile[1] : 1e9;
    const col = this._col(hex);
    const U = (w, h) => [[0, 0], [w / tu, 0], [w / tu, h / tv], [0, h / tv]];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, U(sx, sy));
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, U(sx, sy));
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, U(sz, sy));
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, U(sz, sy));
    if (!opts.noTop) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], opts.topHex !== undefined ? this._col(opts.topHex) : col, [[0, 0], [0, 0], [0, 0], [0, 0]]);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.ix);
    g.computeBoundingSphere();
    return g;
  }
}

function canvasTex(w, h, draw, repeat) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'); draw(ctx, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

// 건물 창문 텍스처 (8x8 칸) - 낮/밤 발광
function makeWindowTextures() {
  const N = 8, S = 32;
  const day = canvasTex(N * S, N * S, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, N * S, N * S);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const g = 70 + Math.floor(Math.random() * 40);
      c.fillStyle = `rgb(${g},${g + 12},${g + 30})`;
      c.fillRect(i * S + 5, j * S + 7, S - 10, S - 12);
      c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(i * S + 5, j * S + 7, S - 10, 3);
    }
  }, true);
  const night = canvasTex(N * S, N * S, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, N * S, N * S);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (Math.random() < 0.45) {
        const warm = Math.random() < 0.7;
        c.fillStyle = warm ? `rgb(255,${200 + Math.floor(Math.random() * 40)},${120 + Math.floor(Math.random() * 60)})` : 'rgb(190,220,255)';
        c.fillRect(i * S + 5, j * S + 7, S - 10, S - 12);
      }
    }
  }, true);
  return { day, night };
}

// 롯데타워 외벽
function makeTowerTexture() {
  return canvasTex(128, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#c9d6e3'); g.addColorStop(0.5, '#eef3f8'); g.addColorStop(1, '#b6c4d4');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(80,100,130,0.35)'; c.lineWidth = 1;
    for (let y = 0; y < h; y += 6) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    for (let x = 0; x < w; x += 16) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
  }, true);
}
function makeTowerNight() {
  return canvasTex(128, 512, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 16) {
      if (Math.random() < 0.35) { c.fillStyle = 'rgba(255,240,210,0.9)'; c.fillRect(x + 2, y + 1, 12, 3); }
    }
    c.fillStyle = 'rgba(200,230,255,0.9)'; c.fillRect(62, 0, 4, h);
  }, true);
}

// 글자 스프라이트 (랜드마크 라벨)
function makeLabel(text, opts) {
  opts = opts || {};
  const fs = opts.size || 44;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  ctx.font = `700 ${fs}px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + fs * 0.9;
  const h = Math.ceil(fs * 1.6);
  cv.width = w; cv.height = h;
  ctx.font = `700 ${fs}px 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif`;
  ctx.fillStyle = opts.bg || 'rgba(15,20,35,0.78)';
  const r = h / 2.4;
  ctx.beginPath(); ctx.moveTo(r, 0); ctx.arcTo(w, 0, w, h, r); ctx.arcTo(w, h, 0, h, r); ctx.arcTo(0, h, 0, 0, r); ctx.arcTo(0, 0, w, 0, r); ctx.fill();
  ctx.fillStyle = opts.color || '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: opts.depthTest !== false, transparent: true, sizeAttenuation: !opts.fixed });
  const sp = new THREE.Sprite(mat);
  if (opts.fixed) { const k = opts.fixed / h; sp.scale.set(w * k, h * k, 1); }
  else { const sc = opts.scale || 0.12; sp.scale.set(w * sc, h * sc, 1); }
  return sp;
}

// 버스 행선지 LED 텍스처
function makeRouteSign(num, sub) {
  return canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = '#111'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffa31a'; c.font = "700 40px 'Noto Sans KR', sans-serif"; c.textBaseline = 'middle';
    c.fillText(num, 10, h / 2 + 2);
    const nw = c.measureText(num).width;
    c.font = "500 20px 'Noto Sans KR', sans-serif"; c.fillStyle = '#ffd27a';
    c.fillText(sub || '', 22 + nw, h / 2 + 2);
  });
}
