// 버스 미션: 정류장 4곳. 하차벨이 울리면 뒷문으로 내려 주고, 앞문으로 태우고(카드 삑), 문 닫고 출발
import * as A from './audio.js';

const STEP_T = 0.6;      // 한 사람 타고 내리는 시간(초)

export function createBusMission({ stops, list, ui, toast, finish, auto }) {
  const b = {
    list, i: 0, waiting: list.map(s => s.board), riders: 0, carried: 0, missed: 0,
    alight: 0, bell: false, near: false, served: false, wasClose: false, stepT: 0, stopT: 0,
  };
  stops.setWaiting(b.waiting);
  stops.highlight(0);

  // 정류장마다 내릴 사람 수 (마지막은 모두)
  const plan = i => i === list.length - 1 ? b.riders : Math.min(b.riders, 1 + (i % 3));

  function next(passed) {
    if (passed) {
      const left = b.waiting[b.i] + b.alight;
      b.missed += left;
      b.waiting[b.i] = 0; stops.setWaiting(b.waiting);
      if (left) toast(`정류장을 지나쳤어요 (못 태우거나 못 내린 승객 ${left}명)`);
    }
    b.i++; b.bell = false; b.near = false; b.served = false; b.wasClose = false; b.alight = 0; b.stopT = 0;
    if (b.i >= list.length) return true;
    stops.highlight(b.i);
    toast(`출발! 다음: ${list[b.i].name}`);
    return false;
  }

  // car: 내 버스, doors: [앞문, 뒷문] 열림 여부. 끝나면 true
  function update(dt, car, doors, fmtTime, t, dist) {
    const z = stops.zones[b.i], s = list[b.i];
    const d = Math.hypot(car.x - z.zx, car.z - z.zz);
    // 다가가면 내릴 승객이 하차벨을 누른다
    if (!b.near && d < 160) {
      b.near = true;
      b.alight = plan(b.i);
      if (b.alight > 0) { b.bell = true; A.bell(); toast('띵동! 다음 정류장에서 내려요'); }
    }
    const inZone = d < 12, stopped = car.kmh < 1;
    if (inZone) b.wasClose = true;
    let hint = '';
    if (inZone && stopped) {
      b.stopT += dt;
      b.stepT += dt;
      if (b.stepT > STEP_T) {
        b.stepT = 0;
        if (doors[1] && b.alight > 0) { b.alight--; b.riders--; b.carried++; if (!b.alight) b.bell = false; }
        else if (doors[0] && b.waiting[b.i] > 0 && (b.alight === 0 || doors[1])) { b.waiting[b.i]--; b.riders++; stops.setWaiting(b.waiting); A.beep(); }
      }
      const work = b.alight > 0 || b.waiting[b.i] > 0;
      if (!work) b.served = true;
      if (b.alight > 0 && !doors[1]) hint = '뒷문(F)을 열어 내려 주세요';
      else if (b.waiting[b.i] > 0 && !doors[0]) hint = '앞문(Q)을 열어 태워 주세요';
      else if (work) hint = '승하차 중…';
      else if (doors[0] || doors[1]) hint = '문을 닫고 출발하세요';
      else hint = '출발하세요';
      if (auto) auto.doors(b.alight > 0 || b.waiting[b.i] > 0, b.alight > 0);
    } else b.stepT = 0;
    if (inZone && !stopped && !b.served) hint = '노란 칸에 멈추세요';
    // 마지막 정류장: 다 내리고 문을 닫으면 끝
    if (b.served && !doors[0] && !doors[1] && b.i === list.length - 1) {
      next(false);
      result(fmtTime, t, dist);
      return true;
    }
    if (b.served && !doors[0] && !doors[1] && d > 15) next(false);
    else if (!b.served && b.wasClose && d > 40) { if (next(true)) { result(fmtTime, t, dist); return true; } }
    const cur = list[Math.min(b.i, list.length - 1)];
    ui(`버스 미션 · 다음 정류장 <b>${cur.name}</b> (${Math.min(b.i + 1, list.length)}/${list.length})<br>` +
      (hint ? `<span style="color:#7dffa0">${hint}</span>` : `남은 거리 ${Math.round(d)} m`) + ` · 승객 ${b.riders}명 · ${fmtTime(t)}`);
    return false;
  }

  function result(fmtTime, t, dist) {
    const km = dist / 1000, expect = km / 25 * 3600; // 평균 25km/h 기준
    let stars = t < expect ? 3 : t < expect * 1.5 ? 2 : 1;
    if (b.missed > 0) stars = Math.max(1, stars - 1);
    finish('운행 완료!', [`걸린 시간 ${fmtTime(t)}`, `태워 드린 승객 ${b.carried}명`, `놓친 승객 ${b.missed}명`, `달린 거리 ${km.toFixed(2)} km`, '★'.repeat(stars) + '☆'.repeat(3 - stars)]);
  }

  return {
    update, state: b,
    get goal() { const z = stops.zones[Math.min(b.i, list.length - 1)]; return { x: z.zx, z: z.zz, name: list[Math.min(b.i, list.length - 1)].name }; },
    get index() { return b.i; },
  };
}
