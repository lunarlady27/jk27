// =============================================================
//  잠실 드라이브 - 지도/노선/카탈로그 데이터
//  좌표: x = 동(+)/서(-), z = 남(+)/북(-)  (1 유닛 ≈ 1m, 실제 거리는 약 1/2로 축소)
//  기준점(0,0) = 잠실역 사거리 (송파대로 × 올림픽로)
// =============================================================
'use strict';
const LW = 3.4; // 차선 폭

// ---- 노드(교차로) ----
const NODE_LIST = [
  // 올림픽대로 (한강변)
  ['W1', -1350, -620], ['A1', -1000, -620], ['D1', 0, -620], ['G1', 650, -620], ['X1', 1050, -620],
  // 잠실대교 북단
  ['NB', 0, -1010],
  // 삼학사로 z=-300
  ['A2', -1000, -300], ['B2', -500, -300], ['C2', -250, -300], ['D2', 0, -300], ['E2', 380, -300], ['F2', 520, -300], ['G2', 650, -300],
  // 골목 z=-150
  ['A3', -1000, -150], ['B3', -500, -150], ['C3', -250, -150], ['E3', 380, -150], ['F3', 520, -150], ['G3', 650, -150],
  // 올림픽로 z=0
  ['W4', -1350, 0], ['A4', -1000, 0], ['B4', -500, 0], ['C4', -250, 0], ['D4', 0, 0], ['E4', 380, 0], ['F4', 520, 0], ['G4', 650, 0], ['X4', 1050, 0],
  // 잠실로 z=360
  ['A5', -1000, 360], ['B5', -500, 360], ['C5', -250, 360], ['D5', 0, 360], ['E5', 380, 360], ['F5', 520, 360], ['G5', 650, 360],
  // 골목 z=520
  ['B6', -500, 520], ['C6', -250, 520], ['D6', 0, 520], ['E6', 380, 520], ['F6', 520, 520], ['G6', 650, 520],
  // 가락로 z=700
  ['A7', -1000, 700], ['B7', -500, 700], ['C7', -250, 700], ['D7', 0, 700], ['E7', 380, 700], ['F7', 520, 700], ['G7', 650, 700],
  ['D8', 0, 950],
];

// 도로 종류: hw=고속도로, main=대로, mid=중로, alley=골목
const ROAD_TYPES = {
  hw:    { lanes: 3, med: 1.6, speed: 26, color: 0x3a3d42 },
  big:   { lanes: 4, med: 1.4, speed: 17, color: 0x3d4045 },
  main:  { lanes: 3, med: 1.0, speed: 16, color: 0x3f4247 },
  mid:   { lanes: 2, med: 0.5, speed: 14, color: 0x43464b },
  alley: { lanes: 1, med: 0.0, speed: 8,  color: 0x5b5752, lw: 4.4 },
};

// [이름, 종류, 노드들...]
const ROAD_LIST = [
  ['올림픽대로', 'hw', 'W1', 'A1', 'D1', 'G1', 'X1'],
  ['잠실대교', 'main', 'NB', 'D1'],
  ['송파대로', 'big', 'D1', 'D2', 'D4', 'D5', 'D6', 'D7', 'D8'],
  ['올림픽로', 'big', 'W4', 'A4', 'B4', 'C4', 'D4', 'E4', 'F4', 'G4', 'X4'],
  ['삼학사로', 'mid', 'A2', 'B2', 'C2', 'D2', 'E2', 'F2', 'G2'],
  ['잠실로', 'mid', 'A5', 'B5', 'C5', 'D5', 'E5', 'F5', 'G5'],
  ['가락로', 'mid', 'A7', 'B7', 'C7', 'D7', 'E7', 'F7', 'G7'],
  ['탄천동로', 'mid', 'A1', 'A2', 'A3', 'A4', 'A5', 'A7'],
  ['백제고분로', 'main', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'],
  ['석촌호수로', 'mid', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'],
  ['성내천로', 'mid', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'],
  ['새내 먹자골목', 'alley', 'A3', 'B3', 'C3'],
  ['잠실동 골목', 'alley', 'C2', 'C3', 'C4'],
  ['방이동 먹자골목', 'alley', 'E3', 'F3', 'G3'],
  ['방이동 골목', 'alley', 'F2', 'F3', 'F4'],
  ['삼전동 골목', 'alley', 'B6', 'C6', 'D6'],
  ['삼전동 주택가', 'alley', 'C5', 'C6', 'C7'],
  ['송리단길', 'alley', 'E6', 'F6', 'G6'],
  ['송리단길 안골목', 'alley', 'F5', 'F6', 'F7'],
];

// ---- 물 ----
const LAKES = [
  { name: '석촌호수 서호', cx: -185, cz: 228, rx: 148, rz: 92 },
  { name: '석촌호수 동호', cx: 190, cz: 228, rx: 150, rz: 92 },
];
const RIVER = { z0: -900, z1: -705 }; // 한강
const ISLAND = { cx: -175, cz: 232, r: 30 }; // 매직아일랜드

// ---- 특수 구역 (건물 자동생성 제외) ----
const ZONES = [
  { name: 'lotte', x0: 20, x1: 365, z0: 18, z1: 135 },
  { name: 'lotteworld', x0: -365, x1: -20, z0: 18, z1: 135 },
  { name: 'lakeW', x0: -345, x1: -25, z0: 125, z1: 345 },
  { name: 'lakeE', x0: 25, x1: 365, z0: 125, z1: 345 },
  { name: 'sports', x0: -1350, x1: -1015, z0: -600, z1: 690 },
  { name: 'asiapark', x0: -985, x1: -620, z0: -590, z1: -320 },
  { name: 'dealer', x0: -985, x1: -840, z0: 20, z1: 140 },
  { name: 'factory', x0: 665, x1: 900, z0: -290, z1: -160 },
  { name: 'depot', x0: 665, x1: 900, z0: 540, z1: 690 },
  { name: 'riverbank', x0: -1400, x1: 1100, z0: -705, z1: -632 },
];

// ---- 랜드마크 이름 (지도/라벨) ----
const LANDMARKS = [
  { name: '롯데월드타워', x: 170, z: 62, h: 330, big: true },
  { name: '롯데월드몰', x: 285, z: 70, h: 45 },
  { name: '롯데월드 어드벤처', x: -240, z: 72, h: 52 },
  { name: '매직아일랜드', x: -175, z: 232, h: 48 },
  { name: '석촌호수', x: 190, z: 230, h: 14 },
  { name: '잠실야구장', x: -1170, z: -250, h: 45 },
  { name: '잠실올림픽주경기장', x: -1170, z: 300, h: 60 },
  { name: '아시아공원', x: -800, z: -455, h: 16 },
  { name: '한강', x: -400, z: -800, h: 10 },
  { name: '잠실대교', x: 30, z: -800, h: 18 },
  { name: '잠실 오토몰 (자동차 매장)', x: -912, z: 80, h: 26, shop: 'car' },
  { name: '송파 버스 제작소', x: 780, z: -225, h: 28, shop: 'factory' },
  { name: '송파 버스 차고지', x: 780, z: 615, h: 20, shop: 'depot' },
];

// 지하철역 출입구
const STATIONS = [
  { name: '잠실역', lines: [2, 8], x: -26, z: -26 },
  { name: '잠실역', lines: [2, 8], x: 26, z: 26 },
  { name: '잠실새내역', lines: [2], x: -526, z: -24 },
  { name: '종합운동장역', lines: [2, 9], x: -1026, z: -24 },
  { name: '잠실나루역', lines: [2], x: 676, z: -24 },
  { name: '석촌역', lines: [8, 9], x: -26, z: 726 },
  { name: '송파나루역', lines: [9], x: 406, z: 726 },
];

// ---- 버스 정류장 ----  [id, 이름, from, to, t]
const STOP_LIST = [
  ['S01', '잠실역.롯데월드타워', 'D4', 'E4', 0.42],
  ['S02', '석촌호수 동호', 'E4', 'E5', 0.55],
  ['S03', '송리단길 입구', 'F5', 'F6', 0.5],
  ['S04', '송리단길 카페거리', 'F6', 'E6', 0.5],
  ['S05', '석촌호수 남문', 'E5', 'D5', 0.5],
  ['S06', '잠실역 8호선', 'D5', 'D4', 0.62],
  ['S07', '잠실새내역', 'B4', 'B5', 0.25],
  ['S08', '삼전동 주민센터', 'C5', 'C6', 0.5],
  ['S09', '삼전동 골목시장', 'C6', 'D6', 0.5],
  ['S10', '석촌호수 서호', 'D6', 'D5', 0.5],
  ['S11', '방이동 먹자골목', 'E4', 'F4', 0.6],
  ['S12', '잠실나루역', 'F4', 'G4', 0.7],
  ['S13', '종합운동장역', 'A4', 'B4', 0.15],
  ['S14', '잠실새내역 (올림픽로)', 'B4', 'C4', 0.2],
  ['S15', '잠실역 2호선', 'C4', 'D4', 0.6],
  ['S16', '석촌호수 (송파대로)', 'D4', 'D5', 0.55],
  ['S17', '삼전동.석촌고분', 'D5', 'D6', 0.6],
  ['S18', '석촌역', 'D6', 'D7', 0.75],
  ['S19', '송파나루역', 'D7', 'E7', 0.75],
  ['S20', '송파동 주민센터', 'F7', 'G7', 0.5],
  ['S21', '성내천', 'G7', 'G6', 0.5],
  ['S22', '방이동 주택가', 'G6', 'G5', 0.5],
  ['S23', '잠실대교 북단 (광진)', 'NB', 'D1', 0.18],
  ['S24', '잠실야구장', 'A3', 'A4', 0.45],
  ['S25', '잠실역 광역환승센터', 'C4', 'D4', 0.35],
  ['S26', '롯데월드몰', 'D4', 'E4', 0.72],
  ['S27', '새내 먹자골목', 'B3', 'A3', 0.5],
  ['S28', '잠실 엘스', 'C3', 'B3', 0.5],
  ['S29', '잠실동 골목', 'C4', 'C3', 0.5],
  ['S30', '가락시장 방면', 'B7', 'B6', 0.4],
  ['S31', '삼전동 골목 (서)', 'B6', 'C6', 0.5],
  ['S32', '삼전동 주택가', 'C6', 'C7', 0.5],
  ['S33', '석촌역 (가락로)', 'C7', 'D7', 0.7],
  ['S34', '송리단길', 'G6', 'F6', 0.5],
  ['S35', '송리단길 안골목', 'F6', 'F5', 0.45],
  ['S36', '방이동 먹자골목 (안쪽)', 'F4', 'F3', 0.5],
  ['S37', '방이동 골목', 'F3', 'E3', 0.5],
  ['S38', '석촌호수로', 'E3', 'E4', 0.5],
  ['S39', '아시아선수촌', 'A2', 'A3', 0.5],
  ['S40', '송리단길 (동쪽)', 'F6', 'G6', 0.5],
];

// ---- 버스 노선 ----
const ROUTES = [
  {
    id: 'r1', num: '송파05', kind: '마을', color: 0x2e9e4f, diff: 1, bus: 'maeul',
    title: '롯데타워 ↔ 송리단길 (마을버스)',
    desc: '짧고 쉬운 순환 노선. 골목 정류장에서 승객을 내려주세요.',
    path: ['D4', 'E4', 'E5', 'F5', 'F6', 'E6', 'E5', 'D5', 'D4'],
    stops: ['S01', 'S02', 'S03', 'S04', 'S05', 'S06'],
    time: 420, pay: 80000, demand: 1.0,
  },
  {
    id: 'r2', num: '3217', kind: '지선', color: 0x2e9e4f, diff: 2, bus: 'city',
    title: '잠실새내 → 삼전동 골목 → 잠실나루',
    desc: '좁은 삼전동 골목을 지나는 지선버스. 골목 승객이 많아요.',
    path: ['B4', 'B5', 'C5', 'C6', 'D6', 'D5', 'D4', 'E4', 'F4', 'G4'],
    stops: ['S07', 'S08', 'S09', 'S10', 'S06', 'S01', 'S11', 'S12'],
    time: 480, pay: 150000, demand: 1.2,
  },
  {
    id: 'r3', num: '341', kind: '간선', color: 0x1f5fc6, diff: 3, bus: 'low',
    title: '종합운동장 → 잠실역 → 석촌역 → 잠실나루',
    desc: '대로를 달리는 간선버스. 신호와 차량이 많아요.',
    path: ['A4', 'B4', 'C4', 'D4', 'D5', 'D6', 'D7', 'E7', 'F7', 'G7', 'G6', 'G5', 'G4'],
    stops: ['S13', 'S14', 'S15', 'S16', 'S17', 'S18', 'S19', 'S20', 'S21', 'S22'],
    time: 540, pay: 220000, demand: 1.4,
  },
  {
    id: 'r4', num: '1100', kind: '광역', color: 0xd8312f, diff: 4, bus: 'city',
    title: '광진 → 올림픽대로 → 잠실야구장 → 롯데타워',
    desc: '잠실대교를 건너 올림픽대로를 고속 주행하는 광역버스. 시간이 빠듯해요!',
    path: ['NB', 'D1', 'A1', 'A2', 'A3', 'A4', 'B4', 'C4', 'D4', 'E4'],
    stops: ['S23', 'S39', 'S24', 'S13', 'S14', 'S25', 'S26'],
    time: 330, pay: 350000, demand: 1.5,
  },
  {
    id: 'r5', num: '순환08', kind: '순환', color: 0xf2b705, diff: 5, bus: 'artic',
    title: '잠실 골목 대순환 (굴절버스)',
    desc: '긴 굴절버스로 골목과 대로를 모두 도는 전문가 노선. 승객이 아주 많아요!',
    path: ['D4', 'C4', 'C3', 'B3', 'A3', 'A4', 'A5', 'A7', 'B7', 'B6', 'C6', 'C7', 'D7', 'E7', 'F7', 'F6', 'G6', 'G5', 'G4', 'F4', 'F3', 'E3', 'E4', 'D4'],
    stops: ['S29', 'S28', 'S27', 'S30', 'S31', 'S32', 'S33', 'S40', 'S22', 'S36', 'S37', 'S38'],
    time: 900, pay: 520000, demand: 1.6,
  },
];

// ---- 택시 목적지 (골목 위주) ----
const TAXI_DEST = [
  { name: '송리단길 카페', edge: ['E6', 'F6'], t: 0.5 },
  { name: '송리단길 안골목 빵집', edge: ['F6', 'F7'], t: 0.5 },
  { name: '새내 먹자골목 고깃집', edge: ['A3', 'B3'], t: 0.6 },
  { name: '잠실 엘스 아파트 후문', edge: ['B3', 'C3'], t: 0.5 },
  { name: '잠실동 골목 편의점', edge: ['C2', 'C3'], t: 0.5 },
  { name: '방이동 먹자골목 치킨집', edge: ['E3', 'F3'], t: 0.5 },
  { name: '방이동 골목 PC방', edge: ['F2', 'F3'], t: 0.5 },
  { name: '삼전동 주택가', edge: ['C5', 'C6'], t: 0.4 },
  { name: '삼전동 골목 시장', edge: ['B6', 'C6'], t: 0.5 },
  { name: '롯데월드몰 정문', edge: ['D4', 'E4'], t: 0.55 },
  { name: '롯데월드 어드벤처', edge: ['C4', 'D4'], t: 0.5 },
  { name: '잠실야구장', edge: ['A2', 'A3'], t: 0.4 },
  { name: '석촌호수 동호 산책로', edge: ['E4', 'E5'], t: 0.5 },
  { name: '석촌역', edge: ['D6', 'D7'], t: 0.6 },
  { name: '잠실나루역', edge: ['F4', 'G4'], t: 0.5 },
  { name: '송파 버스 차고지', edge: ['G5', 'G6'], t: 0.6 },
];

// ---- 자동차 ----
// vmax: m/s, acc: m/s², grip: 핸들링
const CARS = [
  { id: 'starter', name: '중고 경차', price: 0, vmax: 36, acc: 4.6, grip: 1.0, L: 3.6, W: 1.6, H: 1.5, style: 'mini', color: 0xe8e2d0, desc: '처음 받은 작은 차. 골목길에 좋아요.' },
  { id: 'hatch', name: '시티 해치백', price: 2500000, vmax: 42, acc: 6.0, grip: 1.1, L: 4.1, W: 1.75, H: 1.45, style: 'hatch', color: 0xd23a32, desc: '가볍고 경쾌한 도심형 해치백.' },
  { id: 'sedan', name: '패밀리 세단', price: 6000000, vmax: 47, acc: 6.8, grip: 1.1, L: 4.8, W: 1.85, H: 1.45, style: 'sedan', color: 0x2c3e5c, desc: '조용하고 편안한 중형 세단.' },
  { id: 'suv', name: '어반 SUV', price: 11000000, vmax: 46, acc: 7.0, grip: 1.05, L: 4.7, W: 1.95, H: 1.75, style: 'suv', color: 0x3b3b3b, desc: '높은 시야와 넓은 실내의 SUV.' },
  { id: 'coupe', name: '스포츠 쿠페', price: 28000000, vmax: 64, acc: 10.5, grip: 1.35, L: 4.5, W: 1.9, H: 1.25, style: 'coupe', color: 0xf2b705, desc: '빠른 가속과 날카로운 코너링.' },
  { id: 'hyper', name: '하이퍼카 GT', price: 65000000, vmax: 84, acc: 14.5, grip: 1.55, L: 4.6, W: 2.0, H: 1.1, style: 'hyper', color: 0x1b7a6e, desc: '잠실 최고 속도! 꿈의 하이퍼카.' },
];
const PAINTS = [0xd23a32, 0xf2b705, 0x1f5fc6, 0x2e9e4f, 0xffffff, 0x222222, 0x8a8f98, 0xe86aa6, 0x7b4fc9, 0xff7a1a, 0x1b7a6e, 0x6b3b22];
const PAINT_COST = 300000;

// ---- 버스 제작 부품 ----
const BUS_BODIES = [
  { id: 'maeul', name: '마을버스 (소형)', cost: 1200000, value: 2000000, time: 25, cap: 24, L: 7.4, W: 2.2, H: 2.8, lv: 1 },
  { id: 'city', name: '일반 시내버스', cost: 2500000, value: 3900000, time: 40, cap: 42, L: 10.8, W: 2.5, H: 3.1, lv: 1 },
  { id: 'low', name: '저상버스', cost: 3200000, value: 5200000, time: 50, cap: 44, L: 10.8, W: 2.5, H: 2.95, lv: 2, low: true },
  { id: 'artic', name: '굴절버스', cost: 5500000, value: 8800000, time: 75, cap: 80, L: 17, W: 2.5, H: 3.0, lv: 3, artic: true },
  { id: 'double', name: '2층버스', cost: 7000000, value: 11500000, time: 90, cap: 72, L: 11.5, W: 2.5, H: 4.1, lv: 5, double: true },
];
const BUS_ENGINES = [
  { id: 'diesel', name: '디젤', cost: 0, value: 0, power: 1.0, lv: 1 },
  { id: 'cng', name: 'CNG 천연가스', cost: 300000, value: 520000, power: 0.97, lv: 1 },
  { id: 'ev', name: '전기', cost: 1500000, value: 2600000, power: 1.12, lv: 2 },
  { id: 'h2', name: '수소', cost: 2500000, value: 4300000, power: 1.18, lv: 4 },
];
const BUS_INTERIORS = [
  { id: 'basic', name: '기본 좌석', cost: 0, value: 0, comfort: 0 },
  { id: 'comfort', name: '편안한 좌석', cost: 220000, value: 420000, comfort: 1 },
  { id: 'premium', name: '프리미엄 좌석', cost: 650000, value: 1150000, comfort: 2 },
];
const BUS_COLORS = [
  { id: 'blue', name: '간선 (파랑)', hex: 0x1f5fc6 },
  { id: 'green', name: '지선 (초록)', hex: 0x2e9e4f },
  { id: 'red', name: '광역 (빨강)', hex: 0xd8312f },
  { id: 'yellow', name: '순환 (노랑)', hex: 0xf2b705 },
  { id: 'sky', name: '공항 (하늘)', hex: 0x47a8e0 },
];
const BUS_OPTIONS = [
  { id: 'ac', name: '에어컨', cost: 100000, value: 185000 },
  { id: 'wifi', name: '공공 와이파이', cost: 80000, value: 150000 },
  { id: 'usb', name: 'USB 충전', cost: 50000, value: 95000 },
  { id: 'lift', name: '휠체어 리프트', cost: 160000, value: 310000 },
  { id: 'led', name: 'LED 안내판', cost: 60000, value: 115000 },
];
const BUS_COMPANIES = ['송파운수', '잠실교통', '한강여객', '동서울운수', '석촌버스', '방이교통', '서울시 시내버스'];
const FACTORY_UPGRADES = {
  lines: [0, 5000000, 12000000],        // 생산라인 2, 3
  auto: [3000000, 6000000, 10000000],   // 자동화 Lv1~3
  quality: [2000000, 5000000, 9000000], // 품질 Lv1~3
};

// 데이터 가공 ----------------------------------------------------
const MAP = { nodes: {}, edges: [], stops: {}, routes: ROUTES };
(function buildGraph() {
  for (const [id, x, z] of NODE_LIST) MAP.nodes[id] = { id, x, z, edges: [], r: 0, signal: false };
  for (const [name, type, ...ids] of ROAD_LIST) {
    for (let i = 0; i < ids.length - 1; i++) {
      const a = MAP.nodes[ids[i]], b = MAP.nodes[ids[i + 1]];
      const T = ROAD_TYPES[type];
      const lw = T.lw || LW;
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      const e = {
        i: MAP.edges.length, name, type, a: a.id, b: b.id, lanes: T.lanes, lw,
        half: T.med + T.lanes * lw, med: T.med, speed: T.speed,
        dx: dx / len, dz: dz / len, len,
        bridge: name === '잠실대교', hw: type === 'hw', alley: type === 'alley',
      };
      MAP.edges.push(e);
      a.edges.push(e); b.edges.push(e);
    }
  }
  for (const id in MAP.nodes) {
    const n = MAP.nodes[id];
    let r = 0, nonAlley = 0;
    for (const e of n.edges) { r = Math.max(r, e.half); if (!e.alley) nonAlley++; }
    n.r = n.edges.length >= 2 ? r + (n.edges.length >= 3 ? 4 : 0) : 0;
    if (n.edges.length === 2) {
      const [e1, e2] = n.edges; // 직선 연결이면 반경 0
      if (Math.abs(e1.dx * e2.dx + e1.dz * e2.dz) > 0.99) n.r = 0;
    }
    n.signal = nonAlley >= 3 && n.edges.length >= 3;
    n.deadEnd = n.edges.length === 1;
  }
  for (const e of MAP.edges) {
    const a = MAP.nodes[e.a], b = MAP.nodes[e.b];
    e.s0 = a.r; e.s1 = e.len - b.r; e.seg = e.s1 - e.s0;
  }
  for (const [id, name, from, to, t] of STOP_LIST) MAP.stops[id] = { id, name, from, to, t };
})();

function edgeBetween(a, b) {
  const n = MAP.nodes[a];
  for (const e of n.edges) if ((e.a === a && e.b === b) || (e.b === a && e.a === b)) return e;
  return null;
}
// 방향성 있는 엣지 정보 (u→v)
function dirInfo(e, from) {
  const fwd = e.a === from;
  const dx = fwd ? e.dx : -e.dx, dz = fwd ? e.dz : -e.dz;
  const u = MAP.nodes[fwd ? e.a : e.b], v = MAP.nodes[fwd ? e.b : e.a];
  return { e, fwd, dx, dz, rx: -dz, rz: dx, u, v, s0: fwd ? e.s0 : e.len - e.s1, s1: fwd ? e.s1 : e.len - e.s0 };
}
// 차선 위의 점 (from 노드 기준 거리 s, 차선 k)
function lanePoint(di, s, k) {
  const off = di.e.med + (k + 0.5) * di.e.lw;
  return { x: di.u.x + di.dx * s + di.rx * off, z: di.u.z + di.dz * s + di.rz * off };
}
// 정류장 위치 (오른쪽 차선 끝, 보도쪽)
function stopInfo(st) {
  const e = edgeBetween(st.from, st.to);
  const di = dirInfo(e, st.from);
  const s = di.s0 + (di.s1 - di.s0) * st.t;
  const off = e.half - (e.alley ? 2.2 : 1.9);
  const sw = e.half + (e.alley ? 1.2 : 2.6);
  return {
    di, s,
    x: di.u.x + di.dx * s + di.rx * off, z: di.u.z + di.dz * s + di.rz * off,
    sx: di.u.x + di.dx * s + di.rx * sw, sz: di.u.z + di.dz * s + di.rz * sw,
    heading: Math.atan2(di.dx, -di.dz),
  };
}
function nearestEdgePoint(x, z, filter) {
  let best = null, bd = 1e9;
  for (const e of MAP.edges) {
    if (filter && !filter(e)) continue;
    const a = MAP.nodes[e.a];
    let t = ((x - a.x) * e.dx + (z - a.z) * e.dz);
    t = Math.max(0, Math.min(e.len, t));
    const px = a.x + e.dx * t, pz = a.z + e.dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bd) { bd = d; best = { e, t, x: px, z: pz, d }; }
  }
  return best;
}
// 다익스트라: 노드 → 노드
function findPath(from, to) {
  const dist = {}, prev = {}, done = {};
  for (const id in MAP.nodes) dist[id] = Infinity;
  dist[from] = 0;
  while (true) {
    let u = null, bd = Infinity;
    for (const id in dist) if (!done[id] && dist[id] < bd) { bd = dist[id]; u = id; }
    if (!u || u === to) break;
    done[u] = true;
    for (const e of MAP.nodes[u].edges) {
      const v = e.a === u ? e.b : e.a;
      const w = e.len * (e.alley ? 1.6 : e.hw ? 0.6 : 1);
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
  }
  if (dist[to] === Infinity) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return path;
}
// 노선 검증
for (const r of ROUTES) {
  for (let i = 0; i < r.path.length - 1; i++) if (!edgeBetween(r.path[i], r.path[i + 1])) console.warn('노선 오류', r.num, r.path[i], r.path[i + 1]);
  for (const sid of r.stops) {
    const st = MAP.stops[sid];
    let ok = false;
    for (let i = 0; i < r.path.length - 1; i++) if (r.path[i] === st.from && r.path[i + 1] === st.to) ok = true;
    if (!ok) console.warn('정류장 노선 불일치', r.num, sid);
  }
}
function roadNameAt(x, z) {
  const p = nearestEdgePoint(x, z);
  if (!p || p.d > p.e.half + 8) return null;
  return p.e.name;
}
function inWater(x, z) {
  if (z > RIVER.z0 && z < RIVER.z1 && Math.abs(x) > 19) return true;
  for (const L of LAKES) {
    const u = (x - L.cx) / L.rx, v = (z - L.cz) / L.rz;
    if (u * u + v * v < 1) {
      const di = Math.hypot(x - ISLAND.cx, z - ISLAND.cz);
      return di > ISLAND.r;
    }
  }
  return false;
}
const WORLD_BOUNDS = { x0: -1345, x1: 1045, z0: -1005, z1: 945 };
const fmt = n => Math.round(n).toLocaleString('ko-KR');
const won = n => fmt(n) + '원';
