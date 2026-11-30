/* Twinclue hero. One marble bust, scanned, appears twice: the twins are identical.
   Pollux (emerald) wears the ring of his notes and keeps it. Castor (silver) collects the hour's notes too,
   then dissolves into dust and forms again from nothing: he starts over.
   Each question of the latest graded hour arrives as a comet from the chain and splits to both;
   it lands green when the answer was right and coral when it was wrong. Gemini, the twins' constellation, sits in the sky. */
import * as THREE from 'three';

const host = document.getElementById('scene');
const Q = new URLSearchParams(location.search);
if (host && window.WebGLRenderingContext && !Q.has('noscene')) start().catch(e => console.warn('scene', e));

async function start() {
  const small = innerWidth < 700, weak = small || (navigator.hardwareConcurrency || 8) <= 4;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
  camera.position.set(0, 0.25, 6.4);
  const stage = host.closest('.stage') || host.parentElement;
  let wide = true;
  const resize = () => { const w = host.clientWidth || innerWidth, h = host.clientHeight || 420; renderer.setSize(w, h, false); camera.aspect = w / h; wide = camera.aspect > 1.15; camera.position.z = wide ? 6.4 : 8.2; camera.updateProjectionMatrix(); };
  resize(); addEventListener('resize', resize);

  /* the scanned bust: int16 position, int8 normal, baked light, fade */
  const buf = await (await fetch('/assets/twin.bin?v=3')).arrayBuffer();
  const dv = new DataView(buf), TOTAL = dv.getUint32(0, true), COUNT = Math.min(TOTAL, weak ? 36000 : 80000);
  const P = new Float32Array(COUNT * 3), NR = new Float32Array(COUNT * 3), LT = new Float32Array(COUNT), FD = new Float32Array(COUNT), SD = new Float32Array(COUNT);
  const K = 1.1 / 32767;
  for (let i = 0, o = 4; i < COUNT; i++, o += 12) {
    P[i * 3] = dv.getInt16(o, true) * K; P[i * 3 + 1] = dv.getInt16(o + 2, true) * K; P[i * 3 + 2] = dv.getInt16(o + 4, true) * K;
    NR[i * 3] = dv.getInt8(o + 6) / 127; NR[i * 3 + 1] = dv.getInt8(o + 7) / 127; NR[i * 3 + 2] = dv.getInt8(o + 8) / 127;
    LT[i] = dv.getUint8(o + 9) / 255; /* ambient occlusion */ FD[i] = dv.getUint8(o + 10) / 255; SD[i] = Math.random();
  }
  const bustGeo = new THREE.BufferGeometry();
  bustGeo.setAttribute('position', new THREE.BufferAttribute(P, 3)); bustGeo.setAttribute('normal', new THREE.BufferAttribute(NR, 3));
  bustGeo.setAttribute('aAo', new THREE.BufferAttribute(LT, 1)); bustGeo.setAttribute('aFade', new THREE.BufferAttribute(FD, 1)); bustGeo.setAttribute('seed', new THREE.BufferAttribute(SD, 1));

  const px = { value: renderer.getPixelRatio() }, time = { value: 0 };
  const BUST_V = `attribute float aAo; attribute float aFade; attribute float seed;
    uniform float uTime, uPx, uDis, uPulse, uDbg; uniform vec3 uDeep, uMid, uHi, uLight; varying vec3 vC; varying float vA;
    float h(float n){ return fract(sin(n) * 43758.5453); }
    void main(){
      vec3 p = position; float t = uTime * 0.6 + seed * 6.283;
      p.x += sin(t + p.y * 3.0) * 0.003; p.y += cos(t * 0.8 + p.x * 4.0) * 0.003;
      float lag = (1.0 - (p.y + 1.0) * 0.5) * 0.55 + h(seed * 3.1) * 0.25;
      float k = clamp(uDis * 1.8 - lag, 0.0, 1.0); k = k * k * (3.0 - 2.0 * k);
      vec3 dir = normalize(vec3(h(seed * 91.7) - 0.5, h(seed * 47.3) - 0.15, h(seed * 13.1) - 0.5));
      p += (dir * (0.45 + h(seed * 7.7) * 0.8) + vec3(0.0, 0.55, 0.0)) * k;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vec3 nv = normalize(normalMatrix * normal), nw = normalize(mat3(modelMatrix) * normal);
      float facing = mix(smoothstep(-0.25, 0.3, nv.z), 1.0, k);
      float key = pow(max(dot(nw, uLight), 0.0), 1.3);
      float fill = max(dot(nw, normalize(vec3(-sign(uLight.x) * 0.7, 0.05, 0.7))), 0.0);
      float rim = pow(clamp(1.0 - nv.z, 0.0, 1.0), 3.0) * step(-0.1, nv.z);
      float lum = (0.07 + 1.05 * key + 0.22 * fill) * (0.18 + 0.82 * pow(aAo, 1.6)) + 0.5 * rim * aAo;
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (1.5 + seed * 1.5) * uPx * (3.6 / -mv.z) * (1.0 + k * 0.6);
      vec3 c = mix(uDeep, uMid, smoothstep(0.0, 0.6, lum)); c = mix(c, uHi, smoothstep(0.72, 1.12, lum) * 0.9);
      vC = c * (1.0 + uPulse * 0.6) * 1.6;
      vA = facing * (0.35 + 0.65 * aFade) * (0.8 + 0.2 * sin(t * 1.7)) * (1.0 - k * 0.8);
          }`;
  const DOT_F = `varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; gl_FragColor = vec4(vC * vA * (1.0 - r * 3.2), 1.0); }`;
  const bustMat = pal => new THREE.ShaderMaterial({
    uniforms: { uTime: time, uPx: px, uDis: { value: 0 }, uPulse: { value: 0 }, uDbg: { value: Q.has('nz') ? 1 : 0 }, uDeep: { value: new THREE.Vector3(...pal[0]) }, uMid: { value: new THREE.Vector3(...pal[1]) }, uHi: { value: new THREE.Vector3(...pal[2]) }, uLight: { value: new THREE.Vector3(...pal[3]).normalize() } },
    vertexShader: BUST_V, fragmentShader: DOT_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const EM = [[0.02, 0.2, 0.12], [0.2, 0.8, 0.52], [0.82, 1, 0.9], [-0.38, 0.5, 0.78]], SV = [[0.11, 0.13, 0.15], [0.6, 0.64, 0.7], [0.97, 0.98, 1], [0.38, 0.5, 0.78]];
  const polluxMat = bustMat(EM), castorMat = bustMat(SV);
  const pollux = new THREE.Group(), castor = new THREE.Group();
  pollux.add(new THREE.Points(bustGeo, polluxMat)); castor.add(new THREE.Points(bustGeo, castorMat));
  scene.add(pollux, castor);

  /* simple coloured dots (rings, comets, sparks, sky) */
  const DOT_V = `attribute vec3 color; attribute float seed; uniform float uTime, uPx, uFill, uSize; varying vec3 vC; varying float vA;
    void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
      float t = uTime * 0.6 + seed * 6.283; gl_PointSize = (1.2 + fract(seed * 7.13) * 1.6) * uPx * uSize * (3.6 / -mv.z);
      vC = color; vA = (0.6 + 0.4 * sin(t * 1.9)) * step(seed, uFill); }`;
  const dotMat = (fill = 1, size = 1) => new THREE.ShaderMaterial({ uniforms: { uTime: time, uPx: px, uFill: { value: fill }, uSize: { value: size } }, vertexShader: DOT_V, fragmentShader: DOT_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const cloud = (n, fill, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = Math.random(); g.setAttribute('seed', new THREE.BufferAttribute(s, 1)); return new THREE.Points(g, dotMat(fill, size)); };

  /* the notes rings: a band of dots around each head (in bust space; the bust is 2 units tall, head centre near y 0.6) */
  function ring(n, col, tilt) {
    const pts = cloud(n, 1), p = pts.geometry.attributes.position.array, c = pts.geometry.attributes.color.array;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, clump = 0.6 + 0.4 * Math.sin(a * 5 + 1.3), r = 0.86 + (Math.random() - 0.5) * 0.1 * (1.6 - clump);
      p.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.035, Math.sin(a) * r], i * 3);
      const b = (0.35 + Math.random() * 0.65) * clump; c.set([col[0] * b, col[1] * b, col[2] * b], i * 3);
    }
    pts.rotation.set(tilt[0], 0, tilt[1]); pts.position.y = 0.58;
    const g = new THREE.Group(); g.add(pts); return { g, pts };
  }
  const pRing = ring(weak ? 1800 : 4200, [0.3, 1, 0.66], [0.38, 0.14]);
  const cRing = ring(weak ? 1200 : 2600, [0.75, 0.95, 0.85], [0.42, -0.1]);
  pollux.add(pRing.g); castor.add(cRing.g);

  /* the galaxy band behind them: a thin disc of dust seen almost edge-on */
  const BN = weak ? 4500 : 11000, band = cloud(BN, 1, 2.4);
  { const p = band.geometry.attributes.position.array, c = band.geometry.attributes.color.array;
    for (let i = 0; i < BN; i++) {
      const arm = i % 2, r = 1.2 + Math.pow(Math.random(), 0.7) * 6.5, a = arm * Math.PI + r * 0.55 + (Math.random() - 0.5) * (0.9 + r * 0.05);
      p.set([Math.cos(a) * r, (Math.random() - 0.5) * (0.04 + r * 0.025), Math.sin(a) * r], i * 3);
      const b = (0.2 + Math.random() * 0.6) * Math.max(0.25, 1.2 - r / 7.5), w = Math.random() < 0.08;
      c.set(w ? [b * 0.9, b, b * 0.95] : [b * 0.22, b * 0.9, b * 0.55], i * 3);
    } }
  band.position.set(0, 0.36, -4.2); band.rotation.set(0.05, 0, -0.04); scene.add(band);

  /* Gemini: the twins' constellation, faint, with Castor (α) and Pollux (β) brightest */
  const STARS = { castor: [7.577, 31.89, 1.6], pollux: [7.755, 28.03, 1.9], tau: [7.186, 30.24, 0.6], theta: [6.879, 33.96, 0.5], iota: [7.429, 27.8, 0.55], eps: [6.732, 25.13, 0.8], mu: [6.383, 22.51, 0.8], eta: [6.248, 22.51, 0.6], nu: [6.483, 20.21, 0.5], kappa: [7.741, 24.4, 0.6], delta: [7.335, 21.98, 0.7], zeta: [7.068, 20.57, 0.6], gamma: [6.629, 16.4, 1.0], lambda: [7.301, 16.54, 0.6], xi: [6.755, 12.9, 0.6] };
  const LINES = [['castor', 'tau'], ['tau', 'theta'], ['tau', 'eps'], ['eps', 'mu'], ['mu', 'eta'], ['eps', 'nu'], ['tau', 'iota'], ['iota', 'pollux'], ['pollux', 'kappa'], ['pollux', 'delta'], ['delta', 'zeta'], ['zeta', 'gamma'], ['delta', 'lambda'], ['lambda', 'xi'], ['castor', 'pollux']];
  const sky = new THREE.Group();
  { const cx = 7.0, cy = 23.0, ang = -1.07, sc = 0.13; const pos = {};
    for (const [k, [ra, dec]] of Object.entries(STARS)) { const x = -(ra - cx) * 15 * Math.cos(dec * Math.PI / 180) * sc, y = (dec - cy) * sc; pos[k] = [x * Math.cos(ang) - y * Math.sin(ang), x * Math.sin(ang) + y * Math.cos(ang)]; }
    const lp = []; for (const [a, b] of LINES) lp.push(pos[a][0], pos[a][1], 0, pos[b][0], pos[b][1], 0);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lp), 3));
    sky.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x3bdc92, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false })));
    const keys = Object.keys(STARS), st = cloud(keys.length * 9, 1, 2.2), sp = st.geometry.attributes.position.array, sc2 = st.geometry.attributes.color.array;
    keys.forEach((k, i) => { const m = STARS[k][2]; for (let j = 0; j < 9; j++) { sp.set([pos[k][0] + (Math.random() - 0.5) * 0.02 * m, pos[k][1] + (Math.random() - 0.5) * 0.02 * m, 0], (i * 9 + j) * 3); const b = 0.25 + 0.3 * m; const green = k === 'pollux'; sc2.set(green ? [b * 0.4, b, b * 0.7] : [b, b, b], (i * 9 + j) * 3); } });
    sky.add(st); }
  sky.position.set(0, 1.55, -6); scene.add(sky);
  const FN = weak ? 500 : 1300, field = cloud(FN, 1, 2.6);
  { const p = field.geometry.attributes.position.array, c = field.geometry.attributes.color.array;
    for (let i = 0; i < FN; i++) { p.set([(Math.random() - 0.5) * 30, (Math.random() - 0.2) * 12, -9 - Math.random() * 6], i * 3); const b = 0.05 + Math.random() * 0.22; c.set([b * 0.8, b, b * 0.9], i * 3); } }
  scene.add(field);

  /* comets and sparks share one pool of dots */
  const CN = 2600, fx = cloud(CN, 1), fp = fx.geometry.attributes.position.array, fc = fx.geometry.attributes.color.array;
  fx.frustumCulled = false; scene.add(fx);
  for (let i = 0; i < CN; i++) fp[i * 3 + 1] = -99;
  const comets = [], sparks = Array.from({ length: CN - 400 }, () => ({ life: 0 }));
  const head = (g, mirror) => new THREE.Vector3(0, 0.62, 0.15).applyMatrix4(g.matrixWorld);
  function launch(target, ok, who) { comets.push({ u: 0, who, ok, from: new THREE.Vector3(who === 'p' ? -0.25 : 0.25, 2.3, -1.2), via: new THREE.Vector3(who === 'p' ? -0.9 : 0.9, 2.1, 0.2), target }); }
  let si = 0;
  function burst(at, ok, who) {
    for (let k = 0; k < 90; k++) {
      const s = sparks[si = (si + 1) % sparks.length];
      s.life = 1; s.x = at.x + (Math.random() - 0.5) * 0.18; s.y = at.y + (Math.random() - 0.5) * 0.18; s.z = at.z + 0.1;
      const a = Math.random() * Math.PI * 2, v = 0.4 + Math.random() * 1.1; s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v * 0.8 + 0.2; s.vz = (Math.random() - 0.5) * 0.6;
      s.who = who; s.ok = ok; s.col = !ok ? [0.95, 0.5, 0.42] : who === 'p' ? [0.35, 1, 0.68] : [0.92, 0.95, 1];
    }
  }

  /* replay of the latest graded hour, driven by app.js */
  let last = window.__twinLast || null, ex = -1, exT = 1.2, cycle = 0, dis = 0, disT = -1;
  addEventListener('twin:hour', e => { last = e.detail; ex = -1; exT = 1.2; });
  const rows = () => [...document.querySelectorAll('.ticket .t-rows li[data-ex]')];
  const label = () => document.querySelector('[data-replay]');

  let mx = 0, my = 0; addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
  let drag = 0, dragV = 0, down = null;
  host.addEventListener('pointerdown', e => { down = e.clientX; host.setPointerCapture?.(e.pointerId); });
  host.addEventListener('pointermove', e => { if (down !== null) { dragV = (e.clientX - down) * 0.006; down = e.clientX; drag += dragV; } });
  const up = () => { down = null; }; host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);

  const hero = host.closest('.hero');
  const clock = new THREE.Clock(); let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
  const snap = Q.has('snap');
  let X = 1.48, Y = 0.36, S = 0.9, plateT = 0;
  const v = new THREE.Vector3();
  function place(t) {
    const wantX = wide ? 1.5 : 1.12, wantS = wide ? 0.9 : 0.92; X += (wantX - X) * 0.2; S += (wantS - S) * 0.2;
    Y = wide ? 0.34 : 0.5;
    pollux.position.set(-X, Y + Math.sin(t * 0.6) * 0.02, 0); castor.position.set(X, Y + Math.sin(t * 0.6 + 2) * 0.02, 0);
    pollux.scale.set(S, S, S); castor.scale.set(-S, S, S);
    pollux.rotation.y = 0.34 + Math.sin(t * 0.25) * 0.06 + mx * 0.22 + drag; castor.rotation.y = -0.34 - Math.sin(t * 0.25 + 1) * 0.06 + mx * 0.22 + drag;
    pRing.g.rotation.y = t * 0.2; cRing.g.rotation.y = -t * 0.16;
    band.rotation.y = t * 0.012; sky.position.x = -mx * 0.25;
  }
  function plates() {
    if (!stage) return; const r = host.getBoundingClientRect(); if (!r.width) return;
    const f = g => { v.set(0, 1.0, 0).applyMatrix4(g.matrixWorld).project(camera); return ((v.x + 1) / 2 * 100).toFixed(2) + '%'; };
    stage.style.setProperty('--hx', f(pollux)); stage.style.setProperty('--mx', f(castor));
  }
  function frame() {
    if (snap) { place(2); scene.updateMatrixWorld(); time.value = 2; camera.lookAt(0, 0.12, 0); plates(); castorMat.uniforms.uDis.value = +(Q.get('dis') || 0); cRing.pts.material.uniforms.uFill.value = 0.7; renderer.render(scene, camera); document.title = 'scene-ok'; return; }
    requestAnimationFrame(frame);
    if (hero) { const p = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight || 1))); hero.style.setProperty('--p', p.toFixed(3)); }
    if (!visible || document.hidden) return;
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    time.value = t;
    if (down === null) { drag *= 0.94; }
    place(t);
    camera.position.x += (mx * 0.4 - camera.position.x) * 0.04; camera.position.y += (0.25 - my * 0.25 - camera.position.y) * 0.04; camera.lookAt(0, 0.12, 0);
    scene.updateMatrixWorld();
    if ((plateT -= dt) <= 0) { plates(); plateT = 0.25; }

    /* replay: a comet per question, then Castor starts over */
    const n = last && last.kinds ? last.kinds.length : 6;
    if (!still) {
      exT -= dt;
      if (exT <= 0 && disT < 0) {
        ex += 1; exT = 2.6;
        rows().forEach((li, i) => li.classList.toggle('on', i === ex));
        const lb = label();
        if (ex < n) {
          const k = last && last.kinds ? last.kinds[ex] : { A: Math.random() < 0.5, B: Math.random() < 0.4 };
          launch(pollux, !!k.A, 'p'); launch(castor, !!k.B, 'c');
          if (lb) lb.textContent = `Replaying question ${ex + 1} of ${n}`;
        } else { disT = 0; if (lb) lb.textContent = 'Castor starts over'; }
      }
      if (disT >= 0) {
        disT += dt; dis = disT < 2.2 ? disT / 2.2 : disT < 3.2 ? 1 : Math.max(0, 1 - (disT - 3.2) / 2.4);
        if (disT > 5.8) { disT = -1; dis = 0; ex = -1; exT = 0.8; cycle++; }
      }
      castorMat.uniforms.uDis.value = dis;
      const fill = disT >= 0 ? Math.max(0, 1 - disT / 1.6) * Math.min(1, (n + 0.5) / n) : Math.min(1, (Math.max(0, ex) + 0.5) / n);
      cRing.pts.material.uniforms.uFill.value += (fill - cRing.pts.material.uniforms.uFill.value) * 0.08;
    }
    polluxMat.uniforms.uPulse.value *= 0.93; castorMat.uniforms.uPulse.value *= 0.93;

    /* draw comets and sparks into the pool */
    let w = 0;
    for (let ci = comets.length - 1; ci >= 0; ci--) {
      const c = comets[ci]; c.u += dt / 1.15;
      const to = head(c.target);
      const pt = u => { const a = 1 - u; return new THREE.Vector3(a * a * c.from.x + 2 * a * u * c.via.x + u * u * to.x, a * a * c.from.y + 2 * a * u * c.via.y + u * u * to.y, a * a * c.from.z + 2 * a * u * c.via.z + u * u * to.z); };
      if (c.u >= 1) { burst(to, c.ok, c.who); (c.who === 'p' ? polluxMat : castorMat).uniforms.uPulse.value = c.ok ? 1 : 0.35; comets.splice(ci, 1); continue; }
      for (let j = 0; j < 90 && w < 400; j++, w++) {
        const u = c.u - j * 0.0042; if (u < 0) { fp[w * 3 + 1] = -99; continue; }
        const q = pt(u); fp.set([q.x + (Math.random() - 0.5) * 0.006 * j * 0.2, q.y + (Math.random() - 0.5) * 0.006 * j * 0.2, q.z], w * 3);
        const b = j === 0 ? 2.2 : Math.pow(1 - j / 90, 1.6) * 1.1; const col = c.who === 'p' ? [0.55 * b, 1 * b, 0.75 * b] : [b, b, b];
        fc.set(col, w * 3);
      }
    }
    for (; w < 400; w++) fp[w * 3 + 1] = -99;
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i], o = (400 + i) * 3;
      if (s.life <= 0) { fp[o + 1] = -99; continue; }
      s.life -= dt * 0.5;
      if (s.who === 'p' && s.ok) { const a = t * 0.2 + i, tx = pollux.position.x + Math.cos(a) * 0.8 * S, ty = pollux.position.y + 0.58 * S; s.vx += (tx - s.x) * dt * 2.6; s.vy += (ty - s.y) * dt * 2.6; s.vx *= 0.95; s.vy *= 0.95; }
      else if (s.ok) { s.vy += dt * 0.5; s.vx *= 0.97; }
      else { s.vy -= dt * 0.9; s.vx *= 0.96; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      fp[o] = s.x; fp[o + 1] = s.y; fp[o + 2] = s.z; const a = Math.max(0, s.life); fc[o] = s.col[0] * a; fc[o + 1] = s.col[1] * a; fc[o + 2] = s.col[2] * a;
    }
    fx.geometry.attributes.position.needsUpdate = true; fx.geometry.attributes.color.needsUpdate = true;
    renderer.render(scene, camera);
  }
  frame();
}
