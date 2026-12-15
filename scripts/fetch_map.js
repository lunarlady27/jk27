// 지도 가공: OpenStreetMap(Overpass) → data/jamsil.json
// 실행: npm run map        (인터넷이 안 되면 손으로 만든 단순 지도로 대신한다)
//       npm run map -- --cache    (지난번에 받은 원본을 다시 사용)
//       npm run map -- --offline  (손으로 만든 지도 강제)
import fs from 'node:fs';
import path from 'node:path';
import { buildMap } from './map_build.js';
import { fallbackElements } from './map_fallback.js';

// 잠실 일대. 북쪽은 한강변·잠실대교가 들어오도록 조금 넓혔다
export const BBOX = { s: 37.503, w: 127.065, n: 37.528, e: 127.112 };
const URL = 'https://overpass-api.de/api/interpreter';
const CACHE = 'scripts/.cache/osm.json';
const OUT = 'data/jamsil.json';

const b = `${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e}`;
const QUERIES = [
  `[out:json][timeout:180];way["highway"](${b});out geom;`,
  `[out:json][timeout:180];(way["natural"="water"](${b});relation["natural"="water"](${b});` +
    `way["waterway"="riverbank"](${b});relation["waterway"="riverbank"](${b});` +
    `way["leisure"="park"](${b});relation["leisure"="park"](${b}););out geom;`,
  `[out:json][timeout:180];way["building"](${b});out geom;`,
];

async function overpass(q) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'jamsil-drive-map-script' },
        body: new URLSearchParams({ data: q }),
        signal: AbortSignal.timeout(200000),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return (await res.json()).elements;
    } catch (e) {
      if (attempt === 3) throw e;
      console.warn(`  다시 시도 (${attempt}/3): ${e.message}`);
      await new Promise(r => setTimeout(r, 5000 * attempt));
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  let elements = null, source = 'osm';
  if (!args.includes('--offline')) {
    try {
      if (args.includes('--cache') && fs.existsSync(CACHE)) {
        elements = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
        console.log('저장해 둔 원본 사용:', CACHE);
      } else {
        elements = [];
        for (const [i, q] of QUERIES.entries()) {
          console.log(`OpenStreetMap 받는 중 (${i + 1}/${QUERIES.length})…`);
          elements.push(...await overpass(q));
        }
        fs.mkdirSync(path.dirname(CACHE), { recursive: true });
        fs.writeFileSync(CACHE, JSON.stringify(elements));
      }
    } catch (e) {
      console.warn('인터넷으로 지도를 받지 못했습니다:', e.message);
      elements = null;
    }
  }
  if (!elements) {
    console.warn('→ 주요 도로와 랜드마크만 있는 손으로 만든 단순 지도로 대신합니다.');
    elements = fallbackElements();
    source = 'fallback';
  }

  const map = buildMap(elements, BBOX, source);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(map));
  const s = map.stats;
  console.log(`\n완료: ${OUT} (${(fs.statSync(OUT).size / 1024 / 1024).toFixed(2)} MB, 출처: ${source === 'osm' ? 'OpenStreetMap' : '손으로 만든 지도'})`);
  console.log(`  도로 ${s.roads}개 (총 ${s.roadKm} km), 교차로 ${s.junctions}개, 신호 교차로 ${s.signals}곳, 건물 ${s.buildings}개, 물 ${s.water}개, 공원 ${s.parks}개`);
  console.log(`  끊긴 도로 끝: 합치기 전 ${s.deadEndsBefore}개 → 3m 합치기 후 ${s.deadEnds}개 (지도 가장자리에서 잘린 끝 ${s.edgeEnds}개는 제외)`);
}

main();
