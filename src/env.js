// 시간(낮/저녁/밤)과 날씨(맑음/비)
import * as THREE from 'three';

const PRESET = {
  day:     { sky: 0xb4cde0, hemi: 1.5, hemiSky: 0xe6f0ff, hemiGround: 0x7a776a, sun: 1.5, sunCol: 0xffffff, sunOff: [-30, 50, 20], fog: [400, 1700] },
  evening: { sky: 0xe3a27c, hemi: 0.95, hemiSky: 0xffc9a0, hemiGround: 0x5a4a44, sun: 1.1, sunCol: 0xffa060, sunOff: [-60, 14, 30], fog: [300, 1400] },
  night:   { sky: 0x0b1526, hemi: 0.42, hemiSky: 0x5a6f9a, hemiGround: 0x1a1a22, sun: 0.18, sunCol: 0x9fb4ff, sunOff: [30, 50, -20], fog: [150, 1000] },
};

export function createEnv(scene, hemi, sun, sunOff, tablet) {
  // 비: 카메라 주변 상자 안에서 떨어지는 짧은 선들 (배열은 한 번만 만들고 다시 쓴다)
  const N = tablet ? 500 : 1200, BOX = 30;
  const pos = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const x = (Math.random() * 2 - 1) * BOX, y = Math.random() * 30, z = (Math.random() * 2 - 1) * BOX;
    pos.set([x, y, z, x + 0.15, y + 0.9, z], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xb8c4d0, transparent: true, opacity: 0.45 }));
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);

  const state = { time: 'day', rain: false };

  function apply(time, isRain) {
    state.time = time; state.rain = isRain;
    const P = PRESET[time] || PRESET.day;
    const sky = new THREE.Color(P.sky);
    if (isRain) sky.lerp(new THREE.Color(time === 'night' ? 0x10161e : 0x7d8792), 0.6);
    scene.background = sky;
    scene.fog.color.copy(sky);
    scene.fog.near = P.fog[0] * (isRain ? 0.5 : 1);
    scene.fog.far = P.fog[1] * (isRain ? 0.6 : 1);
    hemi.intensity = P.hemi * (isRain ? 0.8 : 1);
    hemi.color.setHex(P.hemiSky); hemi.groundColor.setHex(P.hemiGround);
    sun.intensity = P.sun * (isRain ? 0.45 : 1);
    sun.color.setHex(P.sunCol);
    sunOff.set(...P.sunOff);
    rain.visible = isRain;
  }

  function update(dt, camera) {
    if (!rain.visible) return;
    const fall = 24 * dt, cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    // 상자 원점을 카메라에 맞추고, 아래로 빠진 방울은 위로 되돌린다
    rain.position.set(Math.round(cx), Math.round(cy) - 12, Math.round(cz));
    for (let i = 0; i < N; i++) {
      const k = i * 6;
      pos[k + 1] -= fall; pos[k + 4] -= fall;
      if (pos[k + 1] < 0) { pos[k + 1] += 30; pos[k + 4] += 30; }
    }
    geo.attributes.position.needsUpdate = true;
  }

  return {
    apply, update, state,
    get night() { return state.time === 'night'; },
    get lights() { return state.time !== 'day' || state.rain; },
  };
}
