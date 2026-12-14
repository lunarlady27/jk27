// =============================================================
//  UI: HUD, 미니맵, 전체지도, 메뉴(노선/자동차/버스공장/설정), 결과창, 터치 조작
// =============================================================
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hexCss = h => '#' + h.toString(16).padStart(6, '0');

const UI = {
  mapCanvas: null, shakeT: 0, shakeA: 0, previewOn: false, tab: {},
  init() {
    this.buildMapImage();
    this.mini = $('#minimap'); this.miniCtx = this.mini.getContext('2d');
    this.bindButtons();
    this.setupTouch();
  },
  // ---------------- 알림 ----------------
  toast(msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'info'); el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3200);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  },
  money(n, why) {
    this.toast(`${why ? why + '  ' : ''}${n >= 0 ? '+' : ''}${fmt(n)}원`, n >= 0 ? 'good' : 'bad');
    const m = $('#money'); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop');
  },
  floatText(t, color) {
    const el = document.createElement('div'); el.className = 'float'; el.textContent = t; el.style.color = color || '#fff';
    el.style.left = (45 + Math.random() * 10) + '%';
    document.body.appendChild(el); setTimeout(() => el.remove(), 1400);
  },
  shake(a) { this.shakeT = 0.35; this.shakeA = a; },
  // ---------------- HUD ----------------
  updateHUD(dt) {
    const P = GAME.player;
    $('#money').textContent = fmt(S.money) + '원';
    const lv = level(), x0 = xpForLevel(lv), x1 = xpForLevel(lv + 1);
    $('#lvl').textContent = 'Lv.' + lv;
    $('#xpbar i').style.width = clamp((S.xp - x0) / (x1 - x0) * 100, 0, 100) + '%';
    const hh = Math.floor(S.clock), mm = Math.floor((S.clock % 1) * 60);
    $('#clock').textContent = `${hh < 12 ? '오전' : '오후'} ${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')}`;
    if (GAME.walking) {
      $('#speed').textContent = Math.round(Math.abs(GAME.walker.v) * 3.6);
      $('#vname').textContent = '도보';
      $('#gear').textContent = 'W';
    } else {
      $('#speed').textContent = Math.round(P.kmh());
      $('#gear').textContent = P.v < -0.3 ? 'R' : Math.abs(P.v) < 0.3 ? 'N' : 'D';
      $('#vname').textContent = P.kind === 'bus' ? `${GAME.mission ? GAME.mission.route.num + '번 ' : ''}${P.def.name}` : P.def.name;
    }
    const me = GAME.walking ? GAME.walker : P;
    const rn = roadNameAt(me.x, me.z);
    $('#road').textContent = rn || this.areaName(me.x, me.z);
    // 프롬프트
    const pt = promptText();
    const pe = $('#prompt');
    if (pt) { pe.textContent = pt; pe.style.display = 'block'; } else pe.style.display = 'none';
    $('#btn-e').classList.toggle('hot', !!pt && pt.startsWith('[E]'));
    // 미션 패널
    const m = GAME.mission, mp = $('#mission');
    if (m) {
      mp.style.display = 'block';
      const r = m.route, st = curStop();
      const left = r.time - m.elapsed;
      const mb = $('#mission-body');
      const html = `<div class="mh"><b class="badge" style="background:${hexCss(r.color)}">${esc(r.num)}</b><span>${esc(r.kind)}버스</span><span class="tm ${left < 0 ? 'late' : ''}">${left < 0 ? '지연 ' : ''}${Math.floor(Math.abs(left) / 60)}:${String(Math.floor(Math.abs(left) % 60)).padStart(2, '0')}</span></div>
        <div class="next">다음 정류장<br><b>${esc(st ? st.name : '')}</b> <small>${GAME.gps ? Math.round(GAME.gps.dist) + 'm' : ''}</small></div>
        <div class="row"><span>승객 <b>${m.onboard.length}</b>/${m.cap}</span><span>요금 <b>${fmt(m.fares)}</b>원</span></div>
        <div class="row"><span>만족도</span><span class="bar"><i style="width:${m.comfort}%;background:${m.comfort > 60 ? '#3ddc84' : m.comfort > 30 ? '#f2b705' : '#e5484d'}"></i></span></div>
        <div class="stops">${r.stops.map((sid, i) => `<i class="${i < m.stopIdx ? 'done' : i === m.stopIdx ? 'cur' : ''}" title="${esc(MAP.stops[sid].name)}"></i>`).join('')}</div>`;
      if (mb._h !== html) { mb.innerHTML = html; mb._h = html; }
    } else mp.style.display = 'none';
    // 택시 패널
    const T = GAME.taxi, tp = $('#taxi');
    if (T) {
      tp.style.display = 'block';
      const tb = $('#taxi-body');
      const html = `<div class="mh"><b class="badge" style="background:#f08a24">TAXI</b><span>${T.state === 'ride' ? '주행 중' : '빈차'}</span></div>
        ${T.state === 'ride' ? `<div class="next">목적지<br><b>${esc(T.dest.name)}</b> <small>${Math.round(GAME.gps ? GAME.gps.dist : 0)}m</small></div><div class="row"><span>미터기</span><b>${fmt(taxiFare())}원</b></div>` : `<div class="next">손님을 찾는 중...<br><small>지도에 주황색 점</small></div>`}
        <div class="row"><span>오늘 ${T.count}회</span><b>${fmt(T.earn)}원</b></div>`;
      if (tb._h !== html) { tb.innerHTML = html; tb._h = html; }
    } else tp.style.display = 'none';
    $('#btn-taxi').classList.toggle('on', !!T);
  },
  areaName(x, z) {
    if (Math.hypot(x - 170, z - 62) < 120) return '롯데월드타워';
    for (const L of LAKES) if (Math.hypot((x - L.cx) / L.rx, (z - L.cz) / L.rz) < 1.3) return L.name;
    if (z < -900) return '광진구';
    if (z < -632) return '한강공원';
    if (x < -1015) return '잠실종합운동장';
    return '잠실';
  },
  // ---------------- 지도 이미지 ----------------
  buildMapImage() {
    const K = 0.5, X0 = -1400, Z0 = -1150, W = 2550 * K, H = 2150 * K;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const tx = x => (x - X0) * K, tz = z => (z - Z0) * K;
    c.fillStyle = '#e8e4da'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#b9d79a';
    c.fillRect(tx(-985), tz(-590), 365 * K, 270 * K); c.fillRect(tx(-1350), tz(-600), 335 * K, 1290 * K); c.fillRect(tx(-1400), tz(-705), 2500 * K, 73 * K);
    c.fillStyle = '#9fc6e6'; c.fillRect(0, tz(RIVER.z0), W, (RIVER.z1 - RIVER.z0) * K);
    for (const L of LAKES) { c.beginPath(); c.ellipse(tx(L.cx), tz(L.cz), L.rx * K, L.rz * K, 0, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = '#b9d79a'; c.beginPath(); c.arc(tx(ISLAND.cx), tz(ISLAND.cz), ISLAND.r * K, 0, 7); c.fill();
    c.fillStyle = '#cfcac0';
    for (const b of COL.boxes) c.fillRect(tx(b.x0), tz(b.z0), (b.x1 - b.x0) * K, (b.z1 - b.z0) * K);
    c.lineCap = 'round';
    for (const pass of [0, 1]) for (const e of MAP.edges) {
      const a = MAP.nodes[e.a], b = MAP.nodes[e.b];
      c.strokeStyle = pass === 0 ? '#8a8f98' : (e.hw ? '#f5c451' : e.alley ? '#ffffff' : '#fdfdfb');
      c.lineWidth = e.half * 2 * K + (pass === 0 ? 2 : 0);
      c.beginPath(); c.moveTo(tx(a.x), tz(a.z)); c.lineTo(tx(b.x), tz(b.z)); c.stroke();
    }
    c.fillStyle = '#5a6b8c'; c.beginPath(); c.arc(tx(170), tz(62), 14 * K, 0, 7); c.fill();
    this.mapCanvas = cv; this.mapK = K; this.mapX0 = X0; this.mapZ0 = Z0;
  },
  drawMinimap() {
    const c = this.miniCtx, cv = this.mini, W = cv.width, H = cv.height;
    const me = GAME.walking ? GAME.walker : GAME.player;
    const zoom = GAME.walking ? 2.6 : 1.3 + clamp(1 - Math.abs(GAME.player.v) / 30, 0, 1) * 0.9;
    c.save();
    c.clearRect(0, 0, W, H);
    c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 2, 0, 7); c.clip();
    c.fillStyle = '#e8e4da'; c.fillRect(0, 0, W, H);
    c.translate(W / 2, H / 2 + 18); c.rotate(-me.h); c.scale(zoom, zoom);
    const K = this.mapK;
    c.drawImage(this.mapCanvas, -(me.x - this.mapX0) * K, -(me.z - this.mapZ0) * K);
    const P = (x, z) => [(x - me.x) * K, (z - me.z) * K];
    // GPS 경로
    if (GAME.gps && GAME.gps.path) {
      c.strokeStyle = '#1a9cff'; c.lineWidth = 3 / zoom * 1.6; c.lineJoin = 'round';
      c.beginPath(); GAME.gps.path.forEach((p, i) => { const q = P(p.x, p.z); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }); c.stroke();
      const q = P(GAME.gps.x, GAME.gps.z);
      c.fillStyle = '#ff3b5c'; c.beginPath(); c.arc(q[0], q[1], 5 / zoom * 1.4, 0, 7); c.fill();
    }
    // 미션 정류장
    if (GAME.mission) {
      const m = GAME.mission;
      m.route.stops.forEach((sid, i) => { if (i < m.stopIdx) return; const st = MAP.stops[sid]; const q = P(st.info.x, st.info.z); c.fillStyle = i === m.stopIdx ? '#ff3b5c' : '#1f5fc6'; c.beginPath(); c.arc(q[0], q[1], 3.2 / zoom * 1.4, 0, 7); c.fill(); });
    }
    if (GAME.taxi && GAME.taxi.ped && GAME.taxi.state === 'search') { const q = P(GAME.taxi.ped.x, GAME.taxi.ped.z); c.fillStyle = '#f08a24'; c.beginPath(); c.arc(q[0], q[1], 5 / zoom * 1.4, 0, 7); c.fill(); }
    for (const ip of WORLD.interact) { const q = P(ip.x, ip.z); c.fillStyle = hexCss(ip.color); c.beginPath(); c.arc(q[0], q[1], 4 / zoom * 1.4, 0, 7); c.fill(); }
    if (GAME.walking) { const q = P(GAME.player.x, GAME.player.z); c.fillStyle = '#f2b705'; c.fillRect(q[0] - 3, q[1] - 3, 6, 6); }
    // 주변 차량
    c.fillStyle = 'rgba(60,60,70,0.6)';
    for (const car of TRAFFIC.cars) { if (Math.abs(car.x - me.x) > 200 || Math.abs(car.z - me.z) > 200) continue; const q = P(car.x, car.z); c.fillRect(q[0] - 1, q[1] - 1, 2, 2); }
    c.restore();
    // 플레이어 화살표
    c.save(); c.translate(W / 2, H / 2 + 18);
    c.fillStyle = '#ff3b5c'; c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -9); c.lineTo(7, 7); c.lineTo(0, 3); c.lineTo(-7, 7); c.closePath(); c.fill(); c.stroke();
    c.restore();
    // 북쪽 표시
    c.save(); c.translate(W / 2, H / 2); c.rotate(-me.h);
    c.fillStyle = '#e5484d'; c.font = '700 13px sans-serif'; c.textAlign = 'center'; c.fillText('N', 0, -H / 2 + 16); c.restore();
    c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 2, 0, 7); c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.stroke();
  },
  // ---------------- 모달 공통 ----------------
  open(html, cls) {
    GAME.menu = true;
    const m = $('#modal'); m.className = 'modal show ' + (cls || '');
    m.innerHTML = `<div class="panel">${html}<button class="close" aria-label="닫기">✕</button></div>`;
    m.querySelector('.close').onclick = () => this.closeAll();
    AUDIO.ui();
  },
  closeAll() {
    GAME.menu = null; this.previewOn = false;
    const m = $('#modal'); m.className = 'modal'; m.innerHTML = '';
    if (this.previewHost) this.previewHost = null;
  },
  // ---------------- 노선 선택 ----------------
  openRoutes() {
    const own = S.factory.inv;
    const rows = ROUTES.map((r, i) => {
      const un = routeUnlocked(i), best = S.routeStars[r.id] || 0;
      return `<div class="route ${un ? '' : 'locked'}">
        <div class="rnum" style="background:${hexCss(r.color)}">${esc(r.num)}<small>${esc(r.kind)}</small></div>
        <div class="rinfo"><b>${esc(r.title)}</b><p>${esc(r.desc)}</p>
          <div class="meta"><span>난이도 ${'★'.repeat(r.diff)}${'☆'.repeat(5 - r.diff)}</span><span>정류장 ${r.stops.length}개</span><span>제한 ${Math.floor(r.time / 60)}분</span><span>기본급 ${fmt(r.pay)}원</span>${best ? `<span class="best">최고 ${'★'.repeat(best)}</span>` : ''}</div>
          <div class="stoplist">${r.stops.map(s => esc(MAP.stops[s].name)).join(' → ')}</div>
        </div>
        <div class="ract">${un ? `<button class="go" data-r="${i}">운행 시작</button>` : `<span class="lock">이전 노선을<br>완주하면 열려요</span>`}</div>
      </div>`;
    }).join('');
    const busSel = `<label class="bussel">운행할 버스 <select id="bussel"><option value="">노선 기본 버스 (회사 차량)</option>${own.map(b => `<option value="${b.id}">내 버스 #${b.id} · ${esc(BUS_BODIES.find(x => x.id === b.spec.body).name)} · ${esc(BUS_COLORS.find(c => c.id === b.spec.color).name)} (정원 ${BUS_BODIES.find(x => x.id === b.spec.body).cap})</option>`).join('')}</select></label>`;
    this.open(`<h2>버스 노선 선택</h2><p class="sub">처음엔 쉬운 <b>송파05 마을버스</b>부터! 정류장에 멈추고 <kbd>E</kbd>로 문을 열면 승객이 타고 내려요.</p>${own.length ? busSel : '<p class="sub">버스 제작소에서 만든 버스로도 운행할 수 있어요 (좌석 등급에 따라 보너스).</p>'}<div class="routes">${rows}</div>`, 'wide');
    document.querySelectorAll('.go').forEach(b => b.onclick = () => { const sel = $('#bussel'); startMission(+b.dataset.r, sel && sel.value ? +sel.value : null); });
  },
  // ---------------- 자동차 매장 ----------------
  openShop(tab) {
    this.tab.shop = tab || this.tab.shop || 'shop';
    this.shopSel = this.shopSel || 'hatch';
    const t = this.tab.shop;
    const tabs = `<div class="tabs">${[['shop', '자동차 매장'], ['garage', '내 차고'], ['paint', '도색소']].map(([k, n]) => `<button class="tab ${t === k ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}</div>`;
    let body = '';
    const stat = (n, v, max) => `<div class="stat"><span>${n}</span><span class="bar"><i style="width:${clamp(v / max * 100, 4, 100)}%"></i></span></div>`;
    if (t === 'shop' || t === 'garage') {
      const list = t === 'shop' ? CARS.slice(1) : CARS.filter(c => S.cars.includes(c.id));
      body = `<div class="cars">${list.map(c => {
        const own = S.cars.includes(c.id), cur = S.car === c.id;
        return `<div class="car ${this.shopSel === c.id ? 'sel' : ''}" data-c="${c.id}">
          <div class="sw" style="background:${hexCss(carColor(c.id))}"></div>
          <b>${esc(c.name)}</b><p>${esc(c.desc)}</p>
          ${stat('최고속도', c.vmax, 84)}${stat('가속', c.acc, 14.5)}${stat('핸들링', c.grip, 1.55)}
          <div class="price">${c.price ? fmt(c.price) + '원' : '기본 지급'}</div>
          ${own ? (cur ? '<button disabled>운전 중</button>' : `<button class="use" data-c="${c.id}">이 차 타기</button>`) : `<button class="buy" data-c="${c.id}" ${S.money < c.price ? 'disabled' : ''}>구매하기</button>`}
        </div>`;
      }).join('')}</div>`;
    } else {
      const owned = CARS.filter(c => S.cars.includes(c.id));
      if (!S.cars.includes(this.shopSel)) this.shopSel = S.car;
      body = `<p class="sub">색상 변경 1회 ${fmt(PAINT_COST)}원</p><div class="pick">${owned.map(c => `<button class="pc ${this.shopSel === c.id ? 'on' : ''}" data-c="${c.id}">${esc(c.name)}</button>`).join('')}</div>
        <div class="swatches">${PAINTS.map(p => `<button class="swatch" data-p="${p}" style="background:${hexCss(p)}" aria-label="색상"></button>`).join('')}</div>`;
    }
    this.open(`<h2>잠실 오토몰</h2>${tabs}<div class="preview" id="pv"></div><div class="money-line">보유 금액 <b>${fmt(S.money)}원</b></div>${body}`, 'wide');
    document.querySelectorAll('.tab').forEach(b => b.onclick = () => this.openShop(b.dataset.t));
    document.querySelectorAll('.car').forEach(b => b.onclick = (ev) => { if (ev.target.tagName === 'BUTTON') return; this.shopSel = b.dataset.c; this.openShop(); });
    document.querySelectorAll('.buy').forEach(b => b.onclick = () => { buyCar(b.dataset.c); this.openShop(); });
    document.querySelectorAll('.use').forEach(b => b.onclick = () => { selectCar(b.dataset.c); this.openShop(); });
    document.querySelectorAll('.pc').forEach(b => b.onclick = () => { this.shopSel = b.dataset.c; this.openShop(); });
    document.querySelectorAll('.swatch').forEach(b => b.onclick = () => { paintCar(this.shopSel, +b.dataset.p); this.openShop(); });
    const d = CARS.find(c => c.id === this.shopSel) || CARS[1];
    this.showPreview(makeCarMesh(d.style, d.L, d.W, d.H, carColor(d.id)), d.L);
  },
  openGarage() { this.openShop('garage'); },
  // ---------------- 버스 제작소 ----------------
  openFactory(tab) {
    tickFactory();
    this.tab.fac = tab || this.tab.fac || 'design';
    const t = this.tab.fac, F = S.factory, lv = level();
    if (!this.design) this.design = { body: 'maeul', engine: 'diesel', interior: 'basic', color: 'green', options: [] };
    const D = this.design;
    const tabs = `<div class="tabs">${[['design', '버스 설계'], ['line', `생산 현황 (${F.queue.length})`], ['inv', `보유 버스 (${F.inv.length})`], ['market', `시장·주문 (${S.orders.length})`], ['plant', '공장 관리']].map(([k, n]) => `<button class="tab ${t === k ? 'on' : ''}" data-t="${k}">${n}</button>`).join('')}</div>`;
    let body = '';
    if (t === 'design') {
      const opt = (arr, key, extra) => arr.map(x => {
        const locked = x.lv && x.lv > lv;
        return `<button class="opt ${D[key] === x.id ? 'on' : ''}" data-k="${key}" data-v="${x.id}" ${locked ? 'disabled' : ''}>${esc(x.name)}${locked ? `<small>Lv.${x.lv}</small>` : x.cost ? `<small>+${fmt(x.cost)}</small>` : extra ? extra(x) : ''}</button>`;
      }).join('');
      const cost = specCost(D), val = specValue(D), est = Math.round(val * (S.market.demand[D.body] || 1) * (1 + F.quality * 0.05) * (1 + F.rep / 250) / 1000) * 1000;
      body = `<div class="designer">
        <div class="dcol"><div class="preview" id="pv"></div>
          <div class="sum"><div><span>제작비</span><b>${fmt(cost)}원</b></div><div><span>예상 판매가</span><b class="g">${fmt(est)}원</b></div><div><span>예상 이익</span><b class="${est - cost > 0 ? 'g' : 'r'}">${fmt(est - cost)}원</b></div><div><span>제작 시간</span><b>${specTime(D)}초</b></div><div><span>정원</span><b>${BUS_BODIES.find(b => b.id === D.body).cap}명</b></div></div>
          <button class="go big" id="build" ${S.money < cost ? 'disabled' : ''}>제작 시작 (${fmt(cost)}원)</button>
        </div>
        <div class="dcol">
          <h4>차체</h4><div class="opts">${opt(BUS_BODIES, 'body', x => `<small>${fmt(x.cost)}</small>`)}</div>
          <h4>엔진</h4><div class="opts">${opt(BUS_ENGINES, 'engine')}</div>
          <h4>좌석</h4><div class="opts">${opt(BUS_INTERIORS, 'interior')}</div>
          <h4>노선 색상</h4><div class="opts">${BUS_COLORS.map(c => `<button class="opt col ${D.color === c.id ? 'on' : ''}" data-k="color" data-v="${c.id}"><i style="background:${hexCss(c.hex)}"></i>${esc(c.name)}</button>`).join('')}</div>
          <h4>편의 옵션</h4><div class="opts">${BUS_OPTIONS.map(o => `<button class="opt ${D.options.includes(o.id) ? 'on' : ''}" data-o="${o.id}">${esc(o.name)}<small>+${fmt(o.cost)}</small></button>`).join('')}</div>
        </div></div>`;
    } else if (t === 'line') {
      const now = Date.now();
      body = `<p class="sub">생산 라인 ${F.lines}개 · 자동화 Lv.${F.auto} (제작 시간 -${Math.round((1 - Math.pow(0.85, F.auto)) * 100)}%)</p>` + (F.queue.length ? F.queue.map(q => {
        const p = q.start ? clamp((now - q.start) / (q.dur * 1000), 0, 1) : 0;
        const b = BUS_BODIES.find(x => x.id === q.spec.body);
        return `<div class="qrow"><b>#${q.id} ${esc(b.name)}</b><span>${esc(BUS_COLORS.find(c => c.id === q.spec.color).name)}</span><span class="bar big"><i style="width:${p * 100}%"></i></span><span class="qt" data-q="${q.id}">${q.start ? Math.ceil((q.start + q.dur * 1000 - now) / 1000) + '초' : '대기 중'}</span></div>`;
      }).join('') : '<p class="empty">제작 중인 버스가 없어요. "버스 설계"에서 버스를 만들어 보세요!</p>');
    } else if (t === 'inv') {
      body = F.inv.length ? `<div class="invs">${F.inv.map(b => {
        const bb = BUS_BODIES.find(x => x.id === b.spec.body), p = salePrice(b);
        return `<div class="inv"><div class="sw" style="background:${hexCss(BUS_COLORS.find(c => c.id === b.spec.color).hex)}"></div>
          <div><b>#${b.id} ${esc(bb.name)}</b> <span class="grade g${b.grade}">${b.grade}</span><p>${esc(BUS_ENGINES.find(e => e.id === b.spec.engine).name)} · ${esc(BUS_INTERIORS.find(i => i.id === b.spec.interior).name)} · ${b.spec.options.map(o => esc(BUS_OPTIONS.find(x => x.id === o).name)).join(', ') || '옵션 없음'}</p>
          <p>제작비 ${fmt(b.cost)}원 → 시세 <b class="${p > b.cost ? 'g' : 'r'}">${fmt(p)}원</b> (이익 ${fmt(p - b.cost)}원)</p></div>
          <button class="sell" data-b="${b.id}">시장에 판매</button></div>`;
      }).join('')}</div><p class="sub">보유 버스는 버스 차고지(노선 선택)에서 직접 운행할 수도 있어요.</p>` : '<p class="empty">보유한 버스가 없어요.</p>';
    } else if (t === 'market') {
      const spark = (h) => { const w = 90, hh = 26; return `<svg width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}"><polyline fill="none" stroke="#1f5fc6" stroke-width="2" points="${h.map((v, i) => `${(i / Math.max(1, h.length - 1) * w).toFixed(1)},${(hh - (v - 0.6) / 0.95 * hh).toFixed(1)}`).join(' ')}"/></svg>`; };
      body = `<h4>버스 시세 (20초마다 변동)</h4><div class="mkt">${BUS_BODIES.map(b => {
        const d = S.market.demand[b.id], h = S.market.hist[b.id], prev = h[h.length - 2] || d;
        return `<div class="mrow"><b>${esc(b.name)}</b>${spark(h)}<span class="${d >= 1 ? 'g' : 'r'}">${Math.round(d * 100)}% ${d > prev ? '▲' : d < prev ? '▼' : '–'}</span></div>`;
      }).join('')}</div>
      <h4>버스 회사 주문</h4>${S.orders.length ? S.orders.map(o => {
        const b = BUS_BODIES.find(x => x.id === o.body), c = BUS_COLORS.find(x => x.id === o.color);
        const have = S.factory.inv.filter(x => busMatches(x, o)).length;
        const left = Math.max(0, Math.floor((o.until - Date.now()) / 1000));
        return `<div class="order"><div><b>${esc(o.company)}</b> · ${esc(b.name)} ${o.qty}대<p>색상 ${esc(c.name)}${o.engine ? ' · 엔진 ' + esc(BUS_ENGINES.find(e => e.id === o.engine).name) : ''}${o.options.length ? ' · 필수 ' + o.options.map(x => esc(BUS_OPTIONS.find(y => y.id === x).name)).join(', ') : ''}</p><p>대당 <b class="g">${fmt(o.unit)}원</b> · 남은 시간 ${Math.floor(left / 60)}분 ${left % 60}초 · 보유 ${have}/${o.qty}</p></div>
          <div class="oact"><button class="ful" data-o="${o.id}" ${have < o.qty ? 'disabled' : ''}>납품하기</button><button class="small cp" data-o="${o.id}">설계에 적용</button></div></div>`;
      }).join('') : '<p class="empty">주문을 기다리는 중... (1~2분마다 들어와요)</p>'}`;
    } else {
      const up = (kind, name, cur, desc) => {
        const arr = FACTORY_UPGRADES[kind]; const c = arr[cur];
        return `<div class="up"><div><b>${name}</b><p>${desc}</p></div>${c !== undefined ? `<button class="upb" data-u="${kind}" ${S.money < c ? 'disabled' : ''}>${fmt(c)}원</button>` : '<span class="max">최고 단계</span>'}</div>`;
      };
      const profit = F.revenue - F.spent;
      body = `<div class="kpis"><div><span>총 매출</span><b>${fmt(F.revenue)}원</b></div><div><span>총 지출</span><b>${fmt(F.spent)}원</b></div><div><span>순이익</span><b class="${profit >= 0 ? 'g' : 'r'}">${fmt(profit)}원</b></div><div><span>평판</span><b>${Math.round(F.rep)}/100</b></div><div><span>제작/판매</span><b>${F.built}/${F.sold}대</b></div></div>
        ${up('lines', `생산 라인 (현재 ${F.lines}개)`, F.lines, '동시에 여러 대를 만들 수 있어요')}
        ${up('auto', `자동화 Lv.${F.auto}`, F.auto, '제작 시간 15% 단축')}
        ${up('quality', `품질 관리 Lv.${F.quality}`, F.quality, '판매가 +5%, 높은 품질 등급 확률 증가')}
        <h4>판매 기록</h4>${F.history.length ? `<div class="hist">${F.history.slice(0, 10).map(h => `<div><span>${esc(h.name)}</span><span>${esc(h.buyer)}</span><b class="${h.price - h.cost >= 0 ? 'g' : 'r'}">${fmt(h.price)}원 (${h.price - h.cost >= 0 ? '+' : ''}${fmt(h.price - h.cost)})</b></div>`).join('')}</div>` : '<p class="empty">아직 판매 기록이 없어요.</p>'}`;
    }
    this.open(`<h2>송파 버스 제작소</h2>${tabs}<div class="money-line">보유 금액 <b>${fmt(S.money)}원</b> · 평판 ${Math.round(F.rep)}</div>${body}`, 'wide');
    document.querySelectorAll('.tab').forEach(b => b.onclick = () => this.openFactory(b.dataset.t));
    document.querySelectorAll('.opt[data-k]').forEach(b => b.onclick = () => { D[b.dataset.k] = b.dataset.v; this.openFactory(); });
    document.querySelectorAll('.opt[data-o]').forEach(b => b.onclick = () => { const o = b.dataset.o; const i = D.options.indexOf(o); if (i >= 0) D.options.splice(i, 1); else D.options.push(o); this.openFactory(); });
    const bb = $('#build'); if (bb) bb.onclick = () => { if (startBuild(D)) this.openFactory('line'); };
    document.querySelectorAll('.sell').forEach(b => b.onclick = () => { sellBus(+b.dataset.b); this.openFactory(); });
    document.querySelectorAll('.ful').forEach(b => b.onclick = () => { fulfillOrder(+b.dataset.o); this.openFactory(); });
    document.querySelectorAll('.cp').forEach(b => b.onclick = () => {
      const o = S.orders.find(x => x.id === +b.dataset.o); if (!o) return;
      this.design = { body: o.body, engine: o.engine || 'diesel', interior: 'basic', color: o.color, options: o.options.slice() };
      this.openFactory('design');
    });
    document.querySelectorAll('.upb').forEach(b => b.onclick = () => { buyUpgrade(b.dataset.u); this.openFactory(); });
    if (t === 'design') { const bd = BUS_BODIES.find(b => b.id === D.body); this.showPreview(makeBusMesh(Object.assign({ num: '000', sub: '송파' }, D)), bd.L); }
  },
  // ---------------- 3D 미리보기 ----------------
  showPreview(mesh, L) {
    const host = $('#pv'); if (!host) return;
    if (!this.pv) {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      r.setPixelRatio(Math.min(2, window.devicePixelRatio));
      const sc = new THREE.Scene();
      sc.add(new THREE.HemisphereLight(0xffffff, 0x667788, 0.9));
      const dl = new THREE.DirectionalLight(0xffffff, 0.7); dl.position.set(5, 10, 6); sc.add(dl);
      const fl = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshLambertMaterial({ color: 0xd9dde3 })); fl.rotation.x = -Math.PI / 2; sc.add(fl);
      const cam = new THREE.PerspectiveCamera(35, 2, 0.1, 200);
      this.pv = { r, sc, cam, obj: null, a: 0 };
    }
    const pv = this.pv;
    if (pv.obj) pv.sc.remove(pv.obj);
    pv.obj = mesh; pv.sc.add(mesh); pv.L = L;
    host.appendChild(pv.r.domElement);
    this.previewOn = true;
    const w = host.clientWidth || 360, h = host.clientHeight || 180;
    pv.r.setSize(w, h); pv.cam.aspect = w / h; pv.cam.updateProjectionMatrix();
  },
  renderPreview(dt) {
    if (!this.previewOn || !this.pv) return;
    const pv = this.pv; pv.a += dt * 0.5;
    const d = pv.L * 1.25 + 3;
    pv.cam.position.set(Math.cos(pv.a) * d, pv.L * 0.35 + 1.5, Math.sin(pv.a) * d);
    pv.cam.lookAt(0, 1, 0);
    pv.r.render(pv.sc, pv.cam);
    if (GAME.menu && this.tab.fac === 'line' && $('.qrow')) { // 진행바 갱신
      this._lt = (this._lt || 0) + dt;
    }
  },
  // ---------------- 전체 지도 ----------------
  openMap() {
    this.open(`<h2>잠실 지도</h2><p class="sub">지도를 누르면 그곳으로 GPS 길안내를 시작해요.</p><div class="bigmap"><canvas id="bigmap"></canvas></div>
      <div class="legend"><span><i style="background:#d23a32"></i>자동차 매장</span><span><i style="background:#1f5fc6"></i>버스 제작소</span><span><i style="background:#2e9e4f"></i>버스 차고지</span><span><i style="background:#9b59ff"></i>서울스카이</span><span><i style="background:#ff3b5c"></i>현재 위치</span></div>`, 'wide');
    const cv = $('#bigmap'), host = cv.parentElement;
    const W = host.clientWidth, H = Math.round(W * this.mapCanvas.height / this.mapCanvas.width);
    cv.width = W * 2; cv.height = H * 2; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const c = cv.getContext('2d'); const s = cv.width / this.mapCanvas.width;
    c.drawImage(this.mapCanvas, 0, 0, cv.width, cv.height);
    const T = (x, z) => [(x - this.mapX0) * this.mapK * s, (z - this.mapZ0) * this.mapK * s];
    const px = cv.width / W;
    c.font = `700 ${Math.round(13 * px)}px 'Noto Sans KR', sans-serif`; c.textAlign = 'center';
    const lab = (t, x, z, col) => { const p = T(x, z); c.lineWidth = 3 * px; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.strokeText(t, p[0], p[1]); c.fillStyle = col || '#1d2433'; c.fillText(t, p[0], p[1]); };
    for (const L of LANDMARKS) if (!L.shop) lab(L.name, L.x, L.z + (L.big ? -40 : 0), L.big ? '#5a2ca0' : '#1d2433');
    c.font = `500 ${Math.round(10 * px)}px 'Noto Sans KR', sans-serif`;
    const named = {};
    for (const e of MAP.edges) { if (named[e.name]) continue; named[e.name] = 1; const a = MAP.nodes[e.a], b = MAP.nodes[e.b]; lab(e.name, (a.x + b.x) / 2 + (e.dx ? 0 : 14), (a.z + b.z) / 2 + (e.dx ? -12 : 0), '#555'); }
    for (const ip of WORLD.interact) { const p = T(ip.x, ip.z); c.fillStyle = hexCss(ip.color); c.beginPath(); c.arc(p[0], p[1], 6 * px, 0, 7); c.fill(); c.lineWidth = 2 * px; c.strokeStyle = '#fff'; c.stroke(); }
    const me = GAME.walking ? GAME.walker : GAME.player; const p = T(me.x, me.z);
    c.fillStyle = '#ff3b5c'; c.beginPath(); c.arc(p[0], p[1], 7 * px, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2 * px; c.stroke();
    if (GAME.gps) { const q = T(GAME.gps.x, GAME.gps.z); c.fillStyle = '#1a9cff'; c.beginPath(); c.arc(q[0], q[1], 6 * px, 0, 7); c.fill(); }
    cv.onclick = (ev) => {
      const r = cv.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width * this.mapCanvas.width / this.mapK + this.mapX0;
      const z = (ev.clientY - r.top) / r.height * this.mapCanvas.height / this.mapK + this.mapZ0;
      if (GAME.mission) { this.toast('버스 운행 중에는 길안내를 바꿀 수 없어요', 'bad'); return; }
      const pe = nearestEdgePoint(x, z);
      setGPS(pe.x, pe.z, '목적지'); this.closeAll(); this.toast('길안내를 시작합니다', 'info');
    };
  },
  // ---------------- 설정/도움말 ----------------
  openSettings() {
    const achs = ACH.map(a => `<div class="ach ${S.ach[a.id] ? 'on' : ''}"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div>`).join('');
    this.open(`<h2>설정 · 도움말</h2>
      <div class="help">
        <div><kbd>W A S D</kbd>/<kbd>방향키</kbd> 운전·걷기</div><div><kbd>Space</kbd> 핸드브레이크 (드리프트)</div>
        <div><kbd>E</kbd> 문 열기/닫기 · 상호작용</div><div><kbd>F</kbd> 차에서 내리기/타기</div>
        <div><kbd>H</kbd> 경적</div><div><kbd>C</kbd> 카메라 전환</div>
        <div><kbd>M</kbd> 지도</div><div><kbd>T</kbd> 택시 영업</div><div><kbd>B</kbd> 버스 노선</div><div><kbd>Esc</kbd> 메뉴 닫기</div>
        <div>마우스 드래그: 카메라 회전</div>
      </div>
      <h4>그래픽</h4><div class="opts"><button class="opt ${S.settings.quality === 'high' ? 'on' : ''}" data-q="high">고화질</button><button class="opt ${S.settings.quality === 'low' ? 'on' : ''}" data-q="low">저사양 (모바일)</button></div>
      <h4>소리 크기</h4><input type="range" id="vol" min="0" max="1" step="0.05" value="${S.settings.vol}">
      <h4>시간</h4><div class="opts"><button class="opt" data-h="9">아침</button><button class="opt" data-h="13">낮</button><button class="opt" data-h="18.2">노을</button><button class="opt" data-h="22">밤</button></div>
      <h4>업적</h4><div class="achs">${achs}</div>
      <h4>기록</h4><p class="sub">운행 ${S.stats.missions}회 · 승객 ${fmt(S.stats.passengers)}명 · 택시 ${S.stats.taxi}회 · 주행 ${(S.stats.dist / 1000).toFixed(1)}km · 벌금 ${fmt(S.stats.finesSum)}원</p>
      <button class="danger" id="reset">처음부터 다시 하기</button>`);
    document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { S.settings.quality = b.dataset.q; saveGame(); this.toast('화질 설정은 새로고침 후 적용돼요', 'info'); this.openSettings(); });
    document.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { S.clock = +b.dataset.h; });
    $('#vol').oninput = (e) => { S.settings.vol = +e.target.value; AUDIO.setVolume(S.settings.vol); saveGame(); };
    $('#reset').onclick = () => {
      const r = $('#reset');
      if (r.dataset.c) resetGame(); else { r.dataset.c = 1; r.textContent = '정말 초기화할까요? 한 번 더 누르세요'; }
    };
  },
  // ---------------- 결과 ----------------
  showResult(r) {
    const line = (n, v) => `<div><span>${n}</span><b>${v}</b></div>`;
    this.open(`<div class="result"><div class="rnum" style="background:${hexCss(r.route.color)}">${esc(r.route.num)}</div>
      <h2>운행 완료!</h2><div class="stars">${'★'.repeat(r.stars)}<span>${'★'.repeat(3 - r.stars)}</span></div>
      <div class="rl">${line('운행 시간', `${Math.floor(r.time / 60)}분 ${Math.floor(r.time % 60)}초${r.late ? ' (지연)' : ''}`)}${line('태운 승객', r.pax + '명')}${line('승객 만족도', r.comfort + '%')}${line('충돌 / 신호위반 / 무정차', `${r.crashes} / ${r.violations} / ${r.skipped}`)}</div>
      <div class="rl pay">${line('기본급', fmt(r.base) + '원')}${line('승객 요금', fmt(r.fares) + '원')}${line('시간 보너스', fmt(r.timeBonus) + '원')}${line('만족도 보너스', fmt(r.comfortBonus) + '원')}${line('합계', `<span class="g">${fmt(r.total)}원</span>`)}${line('경험치', '+' + r.xp)}</div>
      <div class="ra"><button class="go" id="again">노선 선택</button><button id="ok">계속 돌아다니기</button></div></div>`);
    $('#again').onclick = () => this.openRoutes();
    $('#ok').onclick = () => this.closeAll();
  },
  skyOverlay(on) {
    $('#sky').style.display = on ? 'flex' : 'none';
  },
  // ---------------- 버튼 & 입력 ----------------
  bindButtons() {
    $('#btn-route').onclick = () => this.openRoutes();
    $('#btn-shop').onclick = () => this.openShop('shop');
    $('#btn-fac').onclick = () => this.openFactory();
    $('#btn-taxi').onclick = () => GAME.taxi ? endTaxi() : startTaxi();
    $('#btn-map').onclick = () => this.openMap();
    $('#btn-set').onclick = () => this.openSettings();
    $('#btn-cam').onclick = () => cycleCam();
    $('#skyexit').onclick = () => exitSky();
    $('#btn-e').onclick = () => onKeyAction('KeyE');
    $('#abort').onclick = () => abortMission();
    $('#taxiend').onclick = () => endTaxi();
    $('#btn-f').onclick = () => onKeyAction('KeyF');
    $('#btn-h').onclick = () => onKeyAction('KeyH');
  },
  setupTouch() {
    const touch = ('ontouchstart' in window) || matchMedia('(pointer: coarse)').matches;
    document.body.classList.toggle('touch', touch);
    const bind = (id, key) => {
      const el = $(id); if (!el) return;
      const on = (e) => { e.preventDefault(); INPUT.touch[key] = 1; el.classList.add('down'); AUDIO.init(); };
      const off = (e) => { e.preventDefault(); INPUT.touch[key] = 0; el.classList.remove('down'); };
      el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
    };
    bind('#t-l', 'l'); bind('#t-r', 'r'); bind('#t-g', 'thr'); bind('#t-b', 'brk'); bind('#t-hb', 'hand');
  },
};
