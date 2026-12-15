// =============================================================
//  월드 생성: 지면, 도로, 호수/한강, 건물, 롯데월드타워, 랜드마크, 나무, 신호등
// =============================================================
'use strict';
const COL = { cell: 40, grid: new Map(), boxes: [] };
function colKey(i, j) { return i * 10007 + j; }
function addCollider(x0, z0, x1, z1, tag) {
  const b = { x0, z0, x1, z1, tag };
  COL.boxes.push(b);
  for (let i = Math.floor(x0 / COL.cell); i <= Math.floor(x1 / COL.cell); i++)
    for (let j = Math.floor(z0 / COL.cell); j <= Math.floor(z1 / COL.cell); j++) {
      const k = colKey(i, j); let a = COL.grid.get(k); if (!a) COL.grid.set(k, a = []); a.push(b);
    }
  return b;
}
const _qset = new Set();
function queryColliders(x, z, r) {
  _qset.clear(); const out = [];
  for (let i = Math.floor((x - r) / COL.cell); i <= Math.floor((x + r) / COL.cell); i++)
    for (let j = Math.floor((z - r) / COL.cell); j <= Math.floor((z + r) / COL.cell); j++) {
      const a = COL.grid.get(colKey(i, j)); if (!a) continue;
      for (const b of a) if (!_qset.has(b)) { _qset.add(b); out.push(b); }
    }
  return out;
}
function boxFree(x0, z0, x1, z1, gap) {
  for (const b of queryColliders((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + gap + 2))
    if (x0 - gap < b.x1 && x1 + gap > b.x0 && z0 - gap < b.z1 && z1 + gap > b.z0) return false;
  return true;
}
function roadClear(x0, z0, x1, z1) {
  for (const e of MAP.edges) {
    const a = MAP.nodes[e.a], b = MAP.nodes[e.b];
    const m = e.half + (e.alley ? 2.6 : e.hw ? 6 : 4.2);
    const ex0 = Math.min(a.x, b.x) - m, ex1 = Math.max(a.x, b.x) + m, ez0 = Math.min(a.z, b.z) - m, ez1 = Math.max(a.z, b.z) + m;
    if (x0 < ex1 && x1 > ex0 && z0 < ez1 && z1 > ez0) return false;
  }
  return true;
}
function waterClear(x0, z0, x1, z1) {
  const pts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]];
  for (const [x, z] of pts) if (inWater(x, z)) return false;
  for (const L of LAKES) { // 호수 산책로 여유
    const u = ((x0 + x1) / 2 - L.cx) / (L.rx + 18), v = ((z0 + z1) / 2 - L.cz) / (L.rz + 18);
    if (u * u + v * v < 1) return false;
  }
  if (z1 > RIVER.z0 - 6 && z0 < -632) return false;
  return true;
}
function inZone(x0, z0, x1, z1) {
  for (const Z of ZONES) if (x0 < Z.x1 && x1 > Z.x0 && z0 < Z.z1 && z1 > Z.z0) return Z;
  return null;
}

const WORLD = {
  signals: [], streetLampMat: null, winMat: null, towerMat: null, towerBlink: null,
  markers: [], labels: [], trees: null, interact: [],
};

function buildWorld(scene, quality) {
  const hiQ = quality === 'high';
  // ---------------- 지면 ----------------
  const G = new GeoBuilder();
  G.flat(-1500, -1150, 1200, 1100, 0, 0xa3a39a);
  // 공원/녹지
  G.flat(-985, -590, -620, -320, 0.012, 0x7fae5f); // 아시아공원
  G.flat(-1350, -600, -1015, 690, 0.012, 0x8fb56b); // 종합운동장
  G.flat(-1400, -705, 1100, -632, 0.012, 0x86b763); // 한강공원
  G.flat(-1500, -1150, 1200, -900, 0.013, 0x8f9a7f); // 강북
  for (const L of LAKES) { // 호수 주변 산책로
    const sh = new THREE.Shape(); sh.absellipse(0, 0, L.rx + 14, L.rz + 14, 0, Math.PI * 2);
    const g = new THREE.ShapeGeometry(sh, 48); g.rotateX(-Math.PI / 2); g.translate(L.cx, 0.02, L.cz);
    scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xd8cdb4 })));
    const sh2 = new THREE.Shape(); sh2.absellipse(0, 0, L.rx + 6, L.rz + 6, 0, Math.PI * 2);
    const g2 = new THREE.ShapeGeometry(sh2, 48); g2.rotateX(-Math.PI / 2); g2.translate(L.cx, 0.025, L.cz);
    scene.add(new THREE.Mesh(g2, new THREE.MeshLambertMaterial({ color: 0x8cbf6a })));
  }
  const ground = new THREE.Mesh(G.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true; scene.add(ground);

  // ---------------- 물 ----------------
  const waterMat = new THREE.MeshPhongMaterial({ color: 0x3f86b8, shininess: 80, specular: 0x88aacc, transparent: true, opacity: 0.94 });
  WORLD.waterMat = waterMat;
  const river = new THREE.Mesh(new THREE.PlaneGeometry(2800, RIVER.z1 - RIVER.z0), waterMat);
  river.rotation.x = -Math.PI / 2; river.position.set(-150, 0.035, (RIVER.z0 + RIVER.z1) / 2); scene.add(river);
  for (const L of LAKES) {
    const sh = new THREE.Shape(); sh.absellipse(0, 0, L.rx, L.rz, 0, Math.PI * 2);
    const g = new THREE.ShapeGeometry(sh, 64); g.rotateX(-Math.PI / 2); g.translate(L.cx, 0.04, L.cz);
    scene.add(new THREE.Mesh(g, waterMat));
  }
  const isl = new THREE.Mesh(new THREE.CircleGeometry(ISLAND.r, 32), new THREE.MeshLambertMaterial({ color: 0x8cbf6a }));
  isl.rotation.x = -Math.PI / 2; isl.position.set(ISLAND.cx, 0.06, ISLAND.cz); scene.add(isl);

  // ---------------- 도로 ----------------
  const SW = new GeoBuilder(), RD = new GeoBuilder(), MK = new GeoBuilder();
  for (const e of MAP.edges) {
    const a = MAP.nodes[e.a], b = MAP.nodes[e.b];
    if (!e.hw && !e.bridge) SW.strip(a.x, a.z, b.x, b.z, (e.half + 3.6) * 2, e.alley ? 0.045 : 0.05, e.alley ? 0xb9b0a2 : 0xc9c3b8);
    if (e.hw) SW.strip(a.x, a.z, b.x, b.z, (e.half + 5) * 2, 0.045, 0x7aa55a);
    RD.strip(a.x, a.z, b.x, b.z, e.half * 2, e.alley ? 0.075 : 0.08, ROAD_TYPES[e.type].color);
    // 차선 표시
    const s0 = e.s0 + 0.5, s1 = e.s1 - 0.5;
    const P = (s, off) => [a.x + e.dx * s - e.dz * off, a.z + e.dz * s + e.dx * off];
    if (!e.alley) {
      // 중앙선 (노란 이중선)
      for (const o of [-0.22, 0.22]) { const p = P(s0, o), q = P(s1, o); MK.strip(p[0], p[1], q[0], q[1], 0.16, 0.11, 0xf2c230); }
      // 차선 점선
      for (const side of [-1, 1]) for (let k = 1; k < e.lanes; k++) {
        const off = side * (e.med + k * e.lw);
        for (let s = s0 + 2; s < s1 - 3; s += 9) { const p = P(s, off), q = P(s + 4, off); MK.strip(p[0], p[1], q[0], q[1], 0.15, 0.11, 0xf4f4f0); }
      }
      // 가장자리선
      for (const side of [-1, 1]) { const p = P(s0, side * (e.half - 0.3)), q = P(s1, side * (e.half - 0.3)); MK.strip(p[0], p[1], q[0], q[1], 0.15, 0.11, 0xe8e8e0); }
      if (e.hw) { // 중앙분리대
        const p = P(e.s0, 0), q = P(e.s1, 0);
        const cx = (p[0] + q[0]) / 2, cz = (p[1] + q[1]) / 2;
        const sx = Math.abs(q[0] - p[0]) || 0.8, sz = Math.abs(q[1] - p[1]) || 0.8;
        MK.box(cx, 0.08, cz, sx, 0.9, sz, 0xb8b8b0);
      }
    } else {
      // 골목: 가장자리 흰 실선 + 중앙 점선
      for (let s = s0 + 2; s < s1 - 2; s += 7) { const p = P(s, 0), q = P(s + 3, 0); MK.strip(p[0], p[1], q[0], q[1], 0.12, 0.1, 0xe8e2d0); }
    }
  }
  // 노드 보도 & 횡단보도
  for (const id in MAP.nodes) {
    const n = MAP.nodes[id];
    if (n.edges.length < 2) continue;
    const allHw = n.edges.every(e => e.hw || e.bridge);
    if (!allHw) SW.flat(n.x - n.r - 3.6, n.z - n.r - 3.6, n.x + n.r + 3.6, n.z + n.r + 3.6, 0.048, 0xc9c3b8);
    if (!n.signal) continue;
    for (const e of n.edges) {
      if (e.hw) continue;
      const out = e.a === id ? 1 : -1;
      const dx = e.dx * out, dz = e.dz * out, rx = -dz, rz = dx;
      // 횡단보도 줄무늬
      for (let o = -e.half + 0.6; o < e.half - 0.4; o += 1.2) {
        const cx = n.x + dx * (n.r - 2) + rx * o, cz = n.z + dz * (n.r - 2) + rz * o;
        MK.strip(cx - dx * 1.6, cz - dz * 1.6, cx + dx * 1.6, cz + dz * 1.6, 0.6, 0.115, 0xf6f6f2);
      }
      // 정지선 (들어오는 방향 = 오른쪽은 -r 방향)
      const sx = n.x + dx * (n.r + 0.6), sz = n.z + dz * (n.r + 0.6);
      MK.strip(sx - rx * e.med, sz - rz * e.med, sx - rx * e.half, sz - rz * e.half, 0.5, 0.115, 0xf6f6f2);
    }
  }
  const swMesh = new THREE.Mesh(SW.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); swMesh.receiveShadow = true; scene.add(swMesh);
  const rdMesh = new THREE.Mesh(RD.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); rdMesh.receiveShadow = true; scene.add(rdMesh);
  const mkMesh = new THREE.Mesh(MK.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); mkMesh.receiveShadow = true; scene.add(mkMesh);

  // 잠실대교 (난간 + 교각)
  {
    const B = new GeoBuilder();
    const e = edgeBetween('NB', 'D1');
    for (const sd of [-1, 1]) B.box(sd * (e.half + 0.4), 0.08, -805, 0.6, 1.1, 210, 0x9aa3ad);
    for (let z = -890; z <= -715; z += 35) B.box(0, -6, z, e.half * 2 - 2, 6.1, 4, 0x8a9199);
    B.box(0, -0.6, -805, e.half * 2 + 1.4, 0.7, 210, 0x7c848c);
    const m = new THREE.Mesh(B.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); m.castShadow = hiQ; scene.add(m);
  }

  // ---------------- 건물 ----------------
  const wt = makeWindowTextures();
  const winMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: wt.day, emissive: 0xffffff, emissiveMap: wt.night, emissiveIntensity: 0 });
  WORLD.winMat = winMat;
  const W = new GeoBuilder(), R = new GeoBuilder();
  const APT = [0xf2efe6, 0xeae4d6, 0xf5f2ea, 0xe3e6ea, 0xefe8dc];
  const OFF = [0x8fa8c4, 0x9db3c9, 0x7d95b0, 0xb3c0cc, 0x6f8aa8, 0xa6b6a8];
  const VIL = [0xb7735a, 0xc58b6a, 0xd8c3a5, 0xa86450, 0xcdb79a, 0xe0d6c2, 0x9c7b66];
  const SHOP = [0xf4a259, 0xe76f51, 0x86bbd8, 0xf6d55c, 0xc3e88d, 0xf7b2bd, 0xffffff, 0x9bc1bc];

  function district(x, z) {
    if (z < -900) return 'north';
    if (x > -130 && x < 130 && z > -200 && z < 0) return 'office';
    if (x > -130 && x < 130 && z > 345 && z < 470) return 'office';
    if (z < -20) return 'apt';
    if (x > -500 && x < -345 && z < 345) return 'apt';
    if (x > 650 && z < 360) return 'apt';
    if (x > 380 && x < 650 && z < 360) return 'shop';
    return 'villa';
  }
  function nearAlley(x, z) {
    const p = nearestEdgePoint(x, z, e => e.alley);
    return p && p.d < 26;
  }
  function addBuilding(x0, z0, x1, z1, h, hex, tile, roofHex) {
    W.box((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, h, z1 - z0, hex, tile, { noTop: true });
    R.flat(x0, z0, x1, z1, h, roofHex || 0x8d8a84);
    addCollider(x0, z0, x1, z1, 'b');
  }
  function tryPlace(cx, cz, sx, sz, h, hex, tile, gap, roof) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    if (x0 < WORLD_BOUNDS.x0 - 100 || x1 > WORLD_BOUNDS.x1 + 100) return false;
    if (!roadClear(x0, z0, x1, z1) || !waterClear(x0, z0, x1, z1) || inZone(x0, z0, x1, z1)) return false;
    if (!boxFree(x0, z0, x1, z1, gap)) return false;
    addBuilding(x0, z0, x1, z1, h, hex, tile, roof);
    return true;
  }
  // 1) 업무용 고층
  for (let i = 0; i < 400; i++) {
    const x = rr(-1000, 1050), z = rr(-600, 940);
    const d = district(x, z);
    const nearMain = Math.abs(x) < 140 || Math.abs(z) < 90 || (Math.abs(z - 360) < 40 && Math.abs(x) < 300);
    if (d !== 'office' && !(nearMain && rnd() < 0.5 && d !== 'apt')) continue;
    tryPlace(x, z, rr(22, 42), rr(22, 40), rr(45, 130), pick(OFF), [4, 3.6], 8, 0x5f6670);
  }
  // 2) 아파트 단지 (남향 판상형)
  for (let i = 0; i < 3500; i++) {
    const x = rr(-1000, 1050), z = rr(-600, 600);
    if (district(x, z) !== 'apt') continue;
    const along = rnd() < 0.82;
    const L = rr(38, 72), D = rr(12, 15);
    tryPlace(x, z, along ? L : D, along ? D : L, rr(42, 84), pick(APT), [3.2, 2.9], 16, 0x8a8f96);
  }
  // 3) 빌라/상가 (촘촘)
  for (let gx = -1000; gx < 1050; gx += 13) for (let gz = -600; gz < 940; gz += 13) {
    const x = gx + rr(-3, 3), z = gz + rr(-3, 3);
    const d = district(x, z);
    if (d === 'apt' || d === 'office' || d === 'north') continue;
    const alley = nearAlley(x, z);
    if (d === 'shop' || alley) tryPlace(x, z, rr(8, 13), rr(8, 13), rr(6, 14), pick(SHOP), [3, 3.2], 2.2, 0x7d7a76);
    else tryPlace(x, z, rr(10, 17), rr(10, 17), rr(9, 17), pick(VIL), [3, 2.9], 3, 0x6e6a66);
  }
  // 4) 강북 (광진구)
  for (let i = 0; i < 260; i++) {
    const x = rr(-1400, 1100), z = rr(-1140, -920);
    if (Math.abs(x) < 30) continue;
    tryPlace(x, z, rr(15, 45), rr(12, 30), rr(15, 70), pick(rnd() < 0.5 ? APT : OFF), [3.2, 2.9], 6, 0x8a8f96);
  }
  const wallMesh = new THREE.Mesh(W.build(), winMat); wallMesh.castShadow = hiQ; wallMesh.receiveShadow = hiQ; scene.add(wallMesh);
  const roofMesh = new THREE.Mesh(R.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); scene.add(roofMesh);

  // ---------------- 롯데월드타워 ----------------
  buildLotte(scene, hiQ);
  buildLandmarks(scene, hiQ);
  buildTrees(scene, hiQ);
  buildSignals(scene);
  buildStopsAndMarkers(scene);

  // 아파트 단지 이름표
  const APTN = [['잠실엘스', -270, -175], ['잠실리센츠', -760, -90], ['트리지움', -760, -420], ['레이크팰리스', -420, 200], ['잠실주공5단지', 190, -170], ['장미아파트', 520, -470], ['파크리오', 860, -330], ['잠실새내 먹자골목', -620, -150], ['방이동 먹자골목', 520, -105], ['송리단길', 590, 560], ['삼전동', -330, 560]];
  for (const [t, x, z] of APTN) {
    const s = makeLabel(t, { size: 34, bg: 'rgba(255,255,255,0.82)', color: '#1d2433', fixed: 0.036 });
    s.position.set(x, 70, z); scene.add(s); WORLD.labels.push(s); s.userData.far = 650;
  }
}

function buildLotte(scene, hiQ) {
  const H = 300, R0 = 33;
  const geo = new THREE.CylinderGeometry(1, 1, H, 8, 40, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), t = (y + H / 2) / H;
    const r = R0 * (1 - 0.8 * Math.pow(t, 1.55));
    pos.setX(i, pos.getX(i) * r); pos.setZ(i, pos.getZ(i) * r); pos.setY(i, y + H / 2);
  }
  geo.computeVertexNormals();
  const tex = makeTowerTexture(); tex.repeat.set(8, 1);
  const ntex = makeTowerNight(); ntex.repeat.set(8, 1);
  const mat = new THREE.MeshPhongMaterial({ map: tex, shininess: 90, specular: 0x9fb4cc, emissive: 0xffffff, emissiveMap: ntex, emissiveIntensity: 0 });
  WORLD.towerMat = mat;
  const tower = new THREE.Mesh(geo, mat);
  tower.rotation.y = Math.PI / 8;
  tower.position.set(170, 0, 62); tower.castShadow = hiQ; scene.add(tower);
  // 왕관 (꼭대기 다이아그리드)
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 6.6, 26, 8, 4, true), new THREE.MeshPhongMaterial({ color: 0xdfe8f2, wireframe: true }));
  crown.position.set(170, H + 13, 62); crown.rotation.y = Math.PI / 8; scene.add(crown);
  const blink = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
  blink.position.set(170, H + 27, 62); scene.add(blink); WORLD.towerBlink = blink;
  // 전망대 링 (서울스카이)
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 6, 8, 1, true), new THREE.MeshPhongMaterial({ color: 0x9ad0ff, emissive: 0x335577, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  sky.position.set(170, 262, 62); sky.rotation.y = Math.PI / 8; scene.add(sky);
  addCollider(170 - R0 + 4, 62 - R0 + 4, 170 + R0 - 4, 62 + R0 - 4, 'tower');
  // 롯데월드몰 & 에비뉴엘
  const B = new GeoBuilder();
  const glass = 0xbfd3e6;
  B.box(277, 0, 72, 136, 28, 92, glass, [4, 4]);
  B.box(277, 28, 72, 110, 8, 70, 0xe8edf2, [4, 4]);
  B.box(95, 0, 66, 70, 20, 64, 0xd9cfc0, [4, 4]);
  // 롯데호텔 & 백화점
  B.box(-72, 0, 72, 84, 34, 84, 0xd9d2c6, [4, 3.4]);
  B.box(-78, 34, 70, 46, 64, 36, 0xcfc4b0, [3.2, 3]);
  // 롯데월드 어드벤처 본관
  B.box(-237, 0, 73, 206, 26, 90, 0xe6d9c3, [4, 4]);
  const m = new THREE.Mesh(B.build(), WORLD.winMat); m.castShadow = hiQ; scene.add(m);
  addCollider(209, 26, 345, 118, 'b'); addCollider(60, 34, 130, 98, 'b');
  addCollider(-114, 30, -30, 114, 'b'); addCollider(-340, 28, -134, 118, 'b');
  // 유리 돔
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 196, 24, 1, false, 0, Math.PI), new THREE.MeshPhongMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.55, shininess: 100, side: THREE.DoubleSide }));
  dome.rotation.z = Math.PI / 2; dome.rotation.y = 0; dome.position.set(-237, 26, 73);
  scene.add(dome);
  // 매직아일랜드 성
  const castle = new THREE.Group();
  const wMat = new THREE.MeshLambertMaterial({ color: 0xf7f1f4 }), rMat = new THREE.MeshLambertMaterial({ color: 0x3f6fd1 }), pMat = new THREE.MeshLambertMaterial({ color: 0xf2a7c3 });
  const T = (x, z, r, h, roof) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, h, 12), wMat); c.position.set(x, h / 2, z); castle.add(c);
    const k = new THREE.Mesh(new THREE.ConeGeometry(r * 1.35, r * 3, 12), roof); k.position.set(x, h + r * 1.5, z); castle.add(k);
  };
  T(0, 0, 5, 30, rMat); T(-10, -7, 2.6, 18, pMat); T(10, -7, 2.6, 18, pMat); T(-10, 8, 2.6, 16, rMat); T(10, 8, 2.6, 16, rMat); T(0, 12, 2.2, 22, pMat);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(24, 9, 20), wMat); wall.position.y = 4.5; castle.add(wall);
  castle.position.set(ISLAND.cx, 0, ISLAND.cz); castle.traverse(o => { if (o.isMesh) o.castShadow = hiQ; }); scene.add(castle);
  // 놀이기구 (자이로드롭 느낌의 탑 + 관람차 모양 링)
  const drop = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 70, 8), new THREE.MeshLambertMaterial({ color: 0xd8312f }));
  drop.position.set(-215, 35, 170); scene.add(drop);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(14, 0.8, 6, 32), new THREE.MeshLambertMaterial({ color: 0xf2b705 }));
  ring.position.set(-130, 30, 165); scene.add(ring); WORLD.ride = ring;
}

function buildLandmarks(scene, hiQ) {
  const lam = c => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
  // 잠실야구장
  {
    const g = new THREE.Group();
    const field = new THREE.Mesh(new THREE.CircleGeometry(72, 40), lam(0x4f9a3f)); field.rotation.x = -Math.PI / 2; field.position.y = 0.05; g.add(field);
    const dia = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), lam(0xc0905a)); dia.rotation.x = -Math.PI / 2; dia.rotation.z = Math.PI / 4; dia.position.set(0, 0.07, 30); g.add(dia);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(92, 74, 24, 40, 1, true, Math.PI * 0.15, Math.PI * 1.7), lam(0x2f5aa0)); st.position.y = 12; st.rotation.y = Math.PI; g.add(st);
    const st2 = new THREE.Mesh(new THREE.CylinderGeometry(94, 94, 26, 40, 1, true, Math.PI * 0.15, Math.PI * 1.7), lam(0xd9d9d9)); st2.position.y = 13; st2.rotation.y = Math.PI; g.add(st2);
    for (const [x, z] of [[-80, -60], [80, -60], [-90, 40], [90, 40], [0, -96], [-55, 85]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1, 46, 6), lam(0x666666)); p.position.set(x, 23, z); g.add(p);
      const l = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 1), new THREE.MeshBasicMaterial({ color: 0xfffbe0 })); l.position.set(x, 46, z); l.lookAt(0, 30, 0); g.add(l);
    }
    g.position.set(-1170, 0, -250); scene.add(g);
    addCollider(-1265, -345, -1075, -155, 'stadium');
  }
  // 올림픽 주경기장
  {
    const g = new THREE.Group();
    const field = new THREE.Mesh(new THREE.CircleGeometry(70, 40), lam(0x58a04a)); field.rotation.x = -Math.PI / 2; field.position.y = 0.05; field.scale.set(1, 0.7, 1); g.add(field);
    const track = new THREE.Mesh(new THREE.RingGeometry(56, 70, 40), lam(0xb5523b)); track.rotation.x = -Math.PI / 2; track.position.y = 0.06; g.add(track);
    track.scale.set(1, 0.7, 1);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(110, 80, 34, 48, 1, true), lam(0xe9e9e4)); st.position.y = 17; st.scale.set(1, 1, 0.72); g.add(st);
    const roof = new THREE.Mesh(new THREE.TorusGeometry(108, 4, 6, 48), lam(0xffffff)); roof.rotation.x = Math.PI / 2; roof.position.y = 36; roof.scale.set(1, 0.72, 1); g.add(roof);
    g.position.set(-1170, 0, 300); scene.add(g);
    addCollider(-1282, 220, -1058, 380, 'stadium');
  }
  // 자동차 매장 (잠실 오토몰)
  {
    const B = new GeoBuilder();
    B.box(-912, 0, 100, 120, 13, 56, 0xbfd8ea, [4, 4]);
    B.box(-912, 13, 100, 124, 1.5, 60, 0x222831);
    const m = new THREE.Mesh(B.build(), WORLD.winMat); scene.add(m);
    addCollider(-972, 72, -852, 128, 'b');
    const s = makeLabel('잠실 오토몰', { size: 46, bg: 'rgba(210,58,50,0.95)', scale: 0.12 }); s.position.set(-912, 20, 72); scene.add(s);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(130, 50), lam(0x5d6168)); pad.rotation.x = -Math.PI / 2; pad.position.set(-912, 0.03, 45); scene.add(pad);
  }
  // 버스 제작소
  {
    const B = new GeoBuilder();
    B.box(790, 0, -250, 180, 16, 70, 0xd0d4d8, [6, 5]);
    for (let i = 0; i < 6; i++) B.box(712 + i * 30, 16, -250, 28, 5, 70, 0x8792a0);
    B.box(860, 0, -195, 12, 34, 12, 0xa8a8a8); // 굴뚝
    const m = new THREE.Mesh(B.build(), WORLD.winMat); m.castShadow = hiQ; scene.add(m);
    addCollider(700, -285, 880, -215, 'b'); addCollider(854, -201, 866, -189, 'b');
    const s = makeLabel('송파 버스 제작소', { size: 46, bg: 'rgba(31,95,198,0.95)', scale: 0.12 }); s.position.set(780, 30, -210); scene.add(s);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(220, 50), lam(0x5d6168)); pad.rotation.x = -Math.PI / 2; pad.position.set(775, 0.03, -188); scene.add(pad);
  }
  // 버스 차고지
  {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(230, 145), lam(0x55595f)); pad.rotation.x = -Math.PI / 2; pad.position.set(782, 0.03, 615); scene.add(pad);
    const B = new GeoBuilder();
    B.box(850, 0, 670, 90, 9, 30, 0xe1e4e8, [4, 3]);
    for (let i = 0; i < 8; i++) B.strip(720 + i * 18, 560, 720 + i * 18, 600, 0.3, 0.06, 0xf0f0f0);
    const m = new THREE.Mesh(B.build(), WORLD.winMat); scene.add(m);
    addCollider(805, 655, 895, 685, 'b');
    const s = makeLabel('송파 버스 차고지', { size: 46, bg: 'rgba(46,158,79,0.95)', scale: 0.12 }); s.position.set(780, 18, 650); scene.add(s);
  }
  // 지하철역 출입구
  for (const st of STATIONS) {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 6), new THREE.MeshLambertMaterial({ color: 0x9aa7b4 })); box.position.y = 1.5; g.add(box);
    const lineCol = { 2: '#33a23d', 8: '#e6186c', 9: '#bdb092' };
    const lab = makeLabel(st.name + ' ' + st.lines.join('·') + '호선', { size: 30, bg: lineCol[st.lines[0]], fixed: 0.03 });
    lab.position.y = 6; g.add(lab); lab.userData.far = 260; WORLD.labels.push(lab);
    g.position.set(st.x, 0, st.z); scene.add(g);
  }
  // 랜드마크 라벨
  for (const L of LANDMARKS) {
    if (L.shop) continue;
    const s = makeLabel(L.name, { size: L.big ? 54 : 40, fixed: L.big ? 0.05 : 0.04 });
    s.position.set(L.x, L.h, L.z); scene.add(s); WORLD.labels.push(s); s.userData.far = L.big ? 5000 : 900;
  }
}

function buildTrees(scene, hiQ) {
  const list = [];
  // 대로 가로수
  for (const e of MAP.edges) {
    if (e.hw || e.bridge || e.alley) continue;
    const a = MAP.nodes[e.a];
    for (let s = e.s0 + 8; s < e.s1 - 6; s += 16) for (const sd of [-1, 1]) {
      const off = sd * (e.half + 3.1);
      const x = a.x + e.dx * s - e.dz * off, z = a.z + e.dz * s + e.dx * off;
      if (inWater(x, z)) continue;
      list.push([x, z, 0.9 + rnd() * 0.3, rnd() < 0.15 ? 1 : 0]);
    }
  }
  // 석촌호수 벚꽃길
  for (const L of LAKES) for (let a = 0; a < Math.PI * 2; a += 0.05) {
    for (const k of [10, 17]) {
      const x = L.cx + Math.cos(a) * (L.rx + k), z = L.cz + Math.sin(a) * (L.rz + k);
      if (Math.abs(x) < 22) continue;
      if (z < 130 && (x > 40 && x < 360 || x < -25 && x > -350)) continue;
      list.push([x, z, 0.9 + rnd() * 0.3, 2]);
    }
  }
  // 공원
  for (let i = 0; i < 520; i++) {
    let x, z;
    const r = rnd();
    if (r < 0.35) { x = rr(-980, -630); z = rr(-580, -330); }
    else if (r < 0.7) { x = rr(-1340, 1090); z = rr(-700, -640); }
    else { x = rr(-1340, -1020); z = rr(-590, 680); }
    if (queryColliders(x, z, 3).some(b => x > b.x0 - 2 && x < b.x1 + 2 && z > b.z0 - 2 && z < b.z1 + 2)) continue;
    if (nearestEdgePoint(x, z).d < 22) continue;
    list.push([x, z, 0.8 + rnd() * 0.6, rnd() < 0.3 ? 1 : 0]);
  }
  const n = list.length;
  const trunkG = new THREE.CylinderGeometry(0.22, 0.32, 3, 5); trunkG.translate(0, 1.5, 0);
  const crownG = new THREE.IcosahedronGeometry(2.4, 0); crownG.translate(0, 4.6, 0);
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x6b4a32 }), n);
  const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  const COLS = [0x4f8f3a, 0x6aa84f, 0xf6b8cf];
  list.forEach((t, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6);
    sc.set(t[2], t[2], t[2]); p.set(t[0], 0, t[1]);
    m.compose(p, q, sc); trunks.setMatrixAt(i, m); crowns.setMatrixAt(i, m);
    c.setHex(COLS[t[3]]); c.offsetHSL(0, 0, (rnd() - 0.5) * 0.08); crowns.setColorAt(i, c);
  });
  crowns.castShadow = hiQ; scene.add(trunks); scene.add(crowns);
  // 가로등
  const lamps = [];
  for (const e of MAP.edges) {
    if (e.alley) continue;
    const a = MAP.nodes[e.a];
    for (let s = e.s0 + 15; s < e.s1 - 10; s += 38) for (const sd of [-1, 1]) {
      if (e.hw && sd < 0) continue;
      const off = sd * (e.half + 0.9);
      lamps.push([a.x + e.dx * s - e.dz * off, a.z + e.dz * s + e.dx * off, Math.atan2(-e.dx * sd, -e.dz * sd)]);
    }
  }
  const poleG = new THREE.CylinderGeometry(0.12, 0.16, 8, 5); poleG.translate(0, 4, 0);
  const headG = new THREE.BoxGeometry(2.2, 0.25, 0.6); headG.translate(-1, 8, 0);
  const poles = new THREE.InstancedMesh(poleG, new THREE.MeshLambertMaterial({ color: 0x5a6068 }), lamps.length);
  const lampMat = new THREE.MeshLambertMaterial({ color: 0xdddddd, emissive: 0xffe2a0, emissiveIntensity: 0 });
  WORLD.streetLampMat = lampMat;
  const heads = new THREE.InstancedMesh(headG, lampMat, lamps.length);
  lamps.forEach((l, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l[2]);
    p.set(l[0], 0, l[1]); sc.set(1, 1, 1); m.compose(p, q, sc);
    poles.setMatrixAt(i, m); heads.setMatrixAt(i, m);
  });
  scene.add(poles); scene.add(heads);
}

// 신호등
const SIG_MATS = {
  off: new THREE.MeshBasicMaterial({ color: 0x1a1a1a }),
  r: new THREE.MeshBasicMaterial({ color: 0xff2a2a }),
  y: new THREE.MeshBasicMaterial({ color: 0xffc21a }),
  g: new THREE.MeshBasicMaterial({ color: 0x1aff7a }),
};
function buildSignals(scene) {
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x6b7178 });
  const boxMat = new THREE.MeshLambertMaterial({ color: 0x23272d });
  let idx = 0;
  for (const id in MAP.nodes) {
    const n = MAP.nodes[id];
    if (!n.signal) continue;
    const sig = { node: n, phase: 0, t: (idx++ * 7.3) % 34, lamps: { NS: [], EW: [] } };
    n.sig = sig;
    for (const e of n.edges) {
      const out = e.a === id ? 1 : -1;
      const dx = e.dx * out, dz = e.dz * out; // 노드에서 바깥 방향
      // 들어오는 차량의 진행방향 = (-dx,-dz), 오른쪽 = (dz,-dx)
      const ix = -dx, iz = -dz, rx = -iz, rz = ix;
      const px = n.x + dx * (n.r + 1.5) + rx * (e.half + 0.8), pz = n.z + dz * (n.r + 1.5) + rz * (e.half + 0.8);
      const axis = Math.abs(dx) > Math.abs(dz) ? 'EW' : 'NS';
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 6.5, 6), poleMat); pole.position.y = 3.25; g.add(pole);
      const armL = Math.max(2, e.half - 1.5);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(armL, 0.2, 0.2), poleMat); arm.position.set(-armL / 2, 6.3, 0); g.add(arm);
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.85, 0.5), boxMat); box.position.set(-armL + 1, 6.3, 0); g.add(box);
      const lamps = [];
      ['r', 'y', 'g'].forEach((c, k) => {
        const l = new THREE.Mesh(new THREE.CircleGeometry(0.3, 10), SIG_MATS.off);
        l.position.set(-armL + 1 - 0.85 + k * 0.85, 6.3, 0.26); g.add(l); lamps.push(l);
      });
      // 그룹 로컬: -x 방향이 도로 안쪽(왼쪽), +z가 차량 쪽을 바라봄
      g.position.set(px, 0, pz);
      g.rotation.y = Math.atan2(dx, dz);
      scene.add(g);
      sig.lamps[axis].push(lamps);
    }
    WORLD.signals.push(sig);
  }
}
// 신호 주기: 0 NS녹색 1 NS황색 2 전적색 3 EW녹색 4 EW황색 5 전적색
const SIG_T = [15, 3, 1.2, 15, 3, 1.2];
function updateSignals(dt) {
  for (const s of WORLD.signals) {
    s.t += dt;
    let ph = 0, acc = 0, tt = s.t % 38.4;
    for (let i = 0; i < 6; i++) { if (tt < acc + SIG_T[i]) { ph = i; break; } acc += SIG_T[i]; }
    s.pt = tt - acc;
    if (ph !== s.phase || !s.init) {
      s.phase = ph; s.init = true;
      const st = { NS: ph === 0 ? 'g' : ph === 1 ? 'y' : 'r', EW: ph === 3 ? 'g' : ph === 4 ? 'y' : 'r' };
      for (const ax of ['NS', 'EW']) for (const L of s.lamps[ax]) {
        L[0].material = st[ax] === 'r' ? SIG_MATS.r : SIG_MATS.off;
        L[1].material = st[ax] === 'y' ? SIG_MATS.y : SIG_MATS.off;
        L[2].material = st[ax] === 'g' ? SIG_MATS.g : SIG_MATS.off;
      }
    }
  }
}
// 진행 방향축의 신호 상태 'g' | 'y' | 'r'
function signalState(node, axis) {
  const s = node.sig; if (!s) return 'g';
  const ph = s.phase;
  if (axis === 'NS') return ph === 0 ? 'g' : ph === 1 ? 'y' : 'r';
  return ph === 3 ? 'g' : ph === 4 ? 'y' : 'r';
}
function pedCanCross(node, roadAxis) { // roadAxis 도로를 건너려면 그 도로 차량이 적색이어야
  const s = node.sig; if (!s) return true;
  const other = roadAxis === 'NS' ? 'EW' : 'NS';
  return signalState(node, other) === 'g' && s.pt < 9;
}

function buildStopsAndMarkers(scene) {
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x2b3440 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0xa8d0e6, transparent: true, opacity: 0.5 });
  const signMat = new THREE.MeshLambertMaterial({ color: 0x1f5fc6 });
  for (const id in MAP.stops) {
    const st = MAP.stops[id];
    const inf = stopInfo(st);
    st.info = inf;
    const g = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.BoxGeometry(6, 0.25, 2.2), roofMat); roof.position.y = 2.7; g.add(roof);
    const back = new THREE.Mesh(new THREE.BoxGeometry(6, 2.3, 0.1), glassMat); back.position.set(0, 1.35, 1); g.add(back);
    for (const x of [-2.8, 2.8]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.7, 0.12), roofMat); p.position.set(x, 1.35, 0.95); g.add(p); }
    const bench = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.15, 0.6), roofMat); bench.position.set(0, 0.5, 0.6); g.add(bench);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 5), roofMat); pole.position.set(-4, 1.6, -0.6); g.add(pole);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.1), signMat); sign.position.set(-4, 3, -0.6); g.add(sign);
    // 정류장 이름표
    const lab = makeLabel(st.name, { size: 30, bg: 'rgba(31,95,198,0.9)', fixed: 0.032 });
    lab.position.set(0, 4.1, 0); g.add(lab);
    g.position.set(inf.sx, 0, inf.sz);
    g.rotation.y = -inf.heading + Math.PI / 2;
    scene.add(g);
    st.mesh = g; st.label = lab;
  }
  // 상호작용 지점
  const pts = [
    { type: 'car', x: -912, z: 42, label: '자동차 매장', color: 0xd23a32 },
    { type: 'factory', x: 760, z: -185, label: '버스 제작소', color: 0x1f5fc6 },
    { type: 'depot', x: 720, z: 615, label: '버스 차고지 (노선 선택)', color: 0x2e9e4f },
    { type: 'sky', x: 170, z: 24, label: '서울스카이 전망대', color: 0x9b59ff },
    { type: 'garage', x: -880, z: 42, label: '내 차고', color: 0xf2b705 },
  ];
  for (const p of pts) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 1.2, 32, 1, true), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.set(p.x, 0.6, p.z); scene.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5, 32), new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.25, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(p.x, 0.14, p.z); scene.add(disc);
    const lab = makeLabel(p.label, { size: 34, bg: '#' + new THREE.Color(p.color).getHexString(), fixed: 0.04 });
    lab.position.set(p.x, 7, p.z); scene.add(lab); p.lab = lab;
    p.ring = ring; p.r = 6;
    WORLD.interact.push(p);
  }
}
