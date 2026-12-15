// 자동 검사: 태블릿 화면(1280×800)에서 자율 주행으로 2분 달리며
// 오류 수, 평균 fps, 메모리, draw call, 끊긴 도로 수를 표로 보여 준다.
// 실행: npm run check            (처음 한 번: npx playwright install chromium)
//       npm run check -- --seconds=60       (시간 바꾸기)
//       npm run check -- --software         (그래픽 카드 없는 환경: 소프트웨어 렌더링)
import fs from 'node:fs';
import { build, preview } from 'vite';
import { chromium } from 'playwright';

const arg = (k, d) => { const a = process.argv.find(s => s.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const SECONDS = +arg('seconds', 120);
const SOFTWARE = process.argv.includes('--software');

console.log('빌드 중…');
await build({ logLevel: 'warn' });
const server = await preview({ preview: { port: 4179 }, logLevel: 'warn' });
const url = server.resolvedUrls.local[0];

const browser = await chromium.launch({
  args: SOFTWARE ? ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] : ['--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(url + '?tablet=1&autotest=1');
await page.waitForFunction(() => window.__test, null, { timeout: 60000 });
// 화면이 실제로 그려진 횟수를 센다
await page.evaluate(() => { window.__frames = 0; const f = () => { window.__frames++; requestAnimationFrame(f); }; requestAnimationFrame(f); });

console.log(`${SECONDS}초 동안 자율 주행 중…`);
const samples = [];
let lastFrames = 0;
for (let s = 1; s <= SECONDS; s++) {
  await page.waitForTimeout(1000);
  const v = await page.evaluate(() => {
    const T = window.__test, info = T.renderer.info.render;
    return {
      frames: window.__frames, draw: info.calls, tri: info.triangles, cars: T.traffic.count,
      mem: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
      quality: T.quality() + 1, dist: T.G.dist,
    };
  });
  samples.push({ ...v, fps: v.frames - lastFrames });
  lastFrames = v.frames;
  if (s % 10 === 0) process.stdout.write(`  ${s}초: ${samples[samples.length - 1].fps} fps, 차 ${v.cars}대, 품질 ${v.quality}\n`);
}
const info = await page.evaluate(() => ({ stats: window.__test.data.stats, source: window.__test.data.source }));
await browser.close();
await new Promise(r => server.httpServer.close(r));

const body = samples.slice(3); // 처음 3초(불러오기 직후)는 뺀다
const avg = k => body.reduce((a, s) => a + (s[k] || 0), 0) / body.length;
const max = k => Math.max(...body.map(s => s[k] || 0));
const min = k => Math.min(...body.map(s => s[k]));
const fpsAvg = avg('fps'), mem = body[0].mem !== null;
const ok = b => (b ? '✅' : '❌');
const rows = [
  ['오류', `${errors.length}개`, '0개', ok(errors.length === 0)],
  ['평균 fps', `${fpsAvg.toFixed(1)} (가장 낮을 때 ${min('fps')})`, '30 이상', ok(fpsAvg >= 30)],
  ['메모리 (JS)', mem ? `평균 ${avg('mem').toFixed(0)} MB · 최대 ${max('mem').toFixed(0)} MB` : '측정 안 됨', '-', ''],
  ['draw call', `평균 ${avg('draw').toFixed(0)} · 최대 ${max('draw')}`, '300 이하', ok(max('draw') <= 300)],
  ['삼각형', `최대 ${max('tri').toLocaleString()}`, '50만 이하', ok(max('tri') <= 500000)],
  ['다른 차', `평균 ${avg('cars').toFixed(1)}대 · 최대 ${max('cars')}대`, '최대 40대', ok(max('cars') <= 40)],
  ['끊긴 도로 끝', `${info.stats.deadEnds}개 (합치기 전 ${info.stats.deadEndsBefore}개)`, '-', ''],
  ['품질 단계 (마지막)', `${body[body.length - 1].quality} / 7`, '1이 가장 좋음', ''],
  ['달린 거리', `${(body[body.length - 1].dist / 1000).toFixed(2)} km`, '-', ''],
];
const table = [
  `## 자동 검사 결과 (${SECONDS}초, 1280×800 태블릿 모드${SOFTWARE ? ', 소프트웨어 렌더링' : ''}, 지도: ${info.source === 'osm' ? 'OpenStreetMap' : '손으로 만든 지도'})`,
  '',
  '| 항목 | 결과 | 기준 | 판정 |',
  '|---|---|---|---|',
  ...rows.map(r => `| ${r.join(' | ')} |`),
];
if (errors.length) table.push('', '### 오류', ...errors.slice(0, 10).map(e => `- ${e}`));
const text = table.join('\n');
console.log('\n' + text);
fs.mkdirSync('scripts/.cache', { recursive: true });
fs.writeFileSync('scripts/.cache/check-report.md', text + '\n');
console.log('\n(표는 scripts/.cache/check-report.md 에도 저장했습니다)');
