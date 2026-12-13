// Everything drawn. Reads the game state; never changes it.

import * as THREE from '../vendor/three.module.js';
import { N, ROD, leaderFrom, rodButtDir } from './line.js';
import {
  ground, depth, current, boulders, trees, bankL, bankR, Z_MIN, Z_MAX, RIFFLE_Z, EVENING_MIN,
} from './world.js';

const WILLOW = new THREE.Color('#d3e59e');
const GINGER = new THREE.Color('#c8873a');

const WX0 = -9, WX1 = 16, WZ0 = Z_MIN - 4, WZ1 = Z_MAX + 2;

const KEYS = [
  // minute, sky top, horizon, sun colour, sun intensity, ambient, fog
  [0, '#5f8fc4', '#f2d6a6', '#ffd9a0', 2.3, 0.9, '#d9cdb0'],
  [70, '#4f78ad', '#f0b98a', '#ffc489', 1.8, 0.75, '#c9b39a'],
  [115, '#38557f', '#e48f6c', '#ff9d68', 1.1, 0.55, '#a78a7c'],
  [145, '#24365a', '#a27272', '#e27a5c', 0.5, 0.48, '#66596a'],
  [EVENING_MIN, '#141e36', '#47455e', '#8f6a7a', 0.12, 0.32, '#33364a'],
];
function lightAt(min) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] < min) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = Math.max(0, Math.min(1, (min - a[0]) / (b[0] - a[0])));
  const c = (j) => new THREE.Color(a[j]).lerp(new THREE.Color(b[j]), t);
  return { top: c(1), hor: c(2), sun: c(3), sunI: a[4] + (b[4] - a[4]) * t, amb: a[5] + (b[5] - a[5]) * t, fog: c(6) };
}

export function makeScene(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9cdb0, 40, 150);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 600);

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x4a5a32, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd9a0, 2.2);
  scene.add(sun);
  scene.add(sun.target);

  // ---- sky ---------------------------------------------------------------
  const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 top, hor, sunC, sunDir; varying vec3 vD;
      void main(){ float h = clamp(vD.y, -0.1, 1.); vec3 c = mix(hor, top, pow(max(h,0.), 0.55));
      float s = max(dot(normalize(vD), normalize(sunDir)), 0.);
      c += sunC * (pow(s, 600.) * 4. + pow(s, 12.) * 0.35);
      gl_FragColor = vec4(c, 1.); }`,
  }));
  scene.add(sky);

  // ---- land --------------------------------------------------------------
  const LX0 = -70, LX1 = 90, LZ0 = -80, LZ1 = 110;
  const lg = new THREE.PlaneGeometry(LX1 - LX0, LZ1 - LZ0, 200, 220);
  lg.rotateX(-Math.PI / 2);
  const lp = lg.attributes.position;
  const lc = new Float32Array(lp.count * 3);
  const gravel = new THREE.Color('#7b6f55'), deepBed = new THREE.Color('#3f4a36'), mud = new THREE.Color('#5d5438'), grass = new THREE.Color('#5f7a35'), dry = new THREE.Color('#8c8c4a'), dark = new THREE.Color('#3d5229');
  const tmpC = new THREE.Color();
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i) + (LX0 + LX1) / 2, z = lp.getZ(i) + (LZ0 + LZ1) / 2;
    const y = ground(x, z);
    lp.setXYZ(i, x, y, z);
    const n = Math.sin(x * 1.7) * Math.cos(z * 1.3) * 0.5 + Math.sin(x * 0.37 + z * 0.51) * 0.5;
    if (y < 0) {
      tmpC.copy(gravel).lerp(deepBed, Math.min(1, -y / 1.3));
      tmpC.offsetHSL(0, 0, n * 0.03);
    } else if (y < 0.3) tmpC.copy(mud).lerp(grass, y / 0.3);
    else { tmpC.copy(grass).lerp(n > 0.2 ? dry : dark, Math.abs(n) * 0.5); }
    lc[i * 3] = tmpC.r; lc[i * 3 + 1] = tmpC.g; lc[i * 3 + 2] = tmpC.b;
  }
  lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  lg.computeVertexNormals();
  const land = new THREE.Mesh(lg, new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(land);

  // ---- water -------------------------------------------------------------
  // Flow and depth are baked into a texture so the shader moves its ripples
  // with the same current the line feels.
  const TW = 64, TH = 256;
  const tex = new Uint8Array(TW * TH * 4);
  const u = [0, 0];
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    const x = WX0 + ((i + 0.5) / TW) * (WX1 - WX0), z = WZ0 + ((j + 0.5) / TH) * (WZ1 - WZ0);
    current(x, z, u);
    const d = depth(x, z);
    const o = (j * TW + i) * 4;
    tex[o] = Math.round(128 + u[0] * 60);
    tex[o + 1] = Math.round(128 + u[1] * 60);
    tex[o + 2] = Math.round(Math.min(1, d / 1.6) * 255);
    tex[o + 3] = ground(x, z) > 0 ? 0 : 255;
  }
  const flowTex = new THREE.DataTexture(tex, TW, TH, THREE.RGBAFormat);
  flowTex.magFilter = THREE.LinearFilter; flowTex.minFilter = THREE.LinearFilter;
  flowTex.needsUpdate = true;
  const waterU = {
    flow: { value: flowTex }, time: { value: 0 }, sky: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() }, camPos: { value: new THREE.Vector3() },
    peat: { value: new THREE.Color('#1d2e27') }, shallow: { value: new THREE.Color('#7d8a5c') },
    rect: { value: new THREE.Vector4(WX0, WZ0, WX1 - WX0, WZ1 - WZ0) }, riffle: { value: RIFFLE_Z },
    fogColor: { value: new THREE.Color() }, fogNear: { value: 40 }, fogFar: { value: 150 },
  };
  const wg = new THREE.PlaneGeometry(WX1 - WX0, WZ1 - WZ0, 1, 1);
  wg.rotateX(-Math.PI / 2);
  wg.translate((WX0 + WX1) / 2, 0, (WZ0 + WZ1) / 2);
  const water = new THREE.Mesh(wg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: waterU,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform sampler2D flow; uniform float time, riffle, fogNear, fogFar; uniform vec3 sky, hor, sunDir, sunC, camPos, peat, shallow, fogColor; uniform vec4 rect;
      varying vec3 vW;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float ripples(vec2 p){ return noise(p*1.7)*0.5 + noise(p*4.1)*0.3 + noise(p*9.3)*0.2; }
      void main(){
        vec2 uv = (vW.xz - rect.xy) / rect.zw;
        vec4 F = texture2D(flow, uv);
        if (F.a < 0.5) discard;
        vec2 vel = (F.rg * 255. - 128.) / 60.;
        float d = F.b * 1.6;
        // Two-phase flow map: ripples advect with the current without smearing.
        float ph0 = fract(time * 0.25), ph1 = fract(time * 0.25 + 0.5);
        float w0 = 1. - abs(1. - 2. * ph0);
        vec2 p = vW.xz;
        float r0 = ripples(p - vel * ph0 * 4.), r1 = ripples(p + vec2(3.1, 1.7) - vel * ph1 * 4.);
        float r = mix(r1, r0, w0);
        float e = 0.08;
        float rx0 = ripples(p + vec2(e,0) - vel * ph0 * 4.), rx1 = ripples(p + vec2(3.1+e, 1.7) - vel * ph1 * 4.);
        float rz0 = ripples(p + vec2(0,e) - vel * ph0 * 4.), rz1 = ripples(p + vec2(3.1, 1.7+e) - vel * ph1 * 4.);
        float speed = length(vel);
        float fd0 = length(camPos - vW);
        float rough = (0.025 + 0.12 * smoothstep(0.4, 1.4, speed) + 0.3 * smoothstep(riffle - 3., riffle + 2., vW.z)) / (1. + fd0 * 0.06);
        vec3 n = normalize(vec3(-(mix(rx1, rx0, w0) - r) / e * rough, 1., -(mix(rz1, rz0, w0) - r) / e * rough));
        vec3 V = normalize(camPos - vW);
        float fres = 0.04 + 0.96 * pow(1. - max(dot(n, V), 0.), 5.);
        vec3 R = reflect(-V, n);
        vec3 refl = mix(hor, sky, clamp(R.y * 1.5, 0., 1.));
        float spec = pow(max(dot(R, normalize(sunDir)), 0.), 400.) * 1.6;
        float a = 1. - exp(-d * 1.4);
        vec3 body = mix(shallow, peat, smoothstep(0., 1.2, d));
        vec3 col = mix(body, refl, fres);
        col += sunC * spec;
        // Broken white water over the riffle and where it is fast and shallow.
        float foam = smoothstep(0.72, 0.95, r) * (smoothstep(riffle - 2., riffle + 3., vW.z) * 0.8 + smoothstep(0.9, 1.5, speed) * (1. - smoothstep(0.2, 0.6, d)) * 0.6);
        col = mix(col, vec3(0.86, 0.88, 0.84), foam);
        float alpha = clamp(max(a * 0.72, fres * 0.9) + foam, 0.12, 0.95);
        float fd = length(camPos - vW);
        col = mix(col, fogColor, smoothstep(fogNear, fogFar, fd));
        gl_FragColor = vec4(col, alpha);
      }`,
  }));
  water.renderOrder = 2;
  scene.add(water);

  // ---- stones, trees, reeds ---------------------------------------------
  const stoneMat = new THREE.MeshLambertMaterial({ color: '#7a7d72', flatShading: true });
  const mossMat = new THREE.MeshLambertMaterial({ color: '#4d5b34', flatShading: true });
  for (const b of boulders) {
    const g = new THREE.IcosahedronGeometry(b.r, 1);
    const pp = g.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const k = 1 + 0.18 * Math.sin(pp.getX(i) * 7 + pp.getZ(i) * 5) + 0.1 * Math.cos(pp.getY(i) * 9);
      pp.setXYZ(i, pp.getX(i) * k, pp.getY(i) * k * 0.75, pp.getZ(i) * k * 1.15);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, stoneMat);
    m.position.set(b.x, -depth(b.x, b.z) * 0.2 + b.h - b.r * 0.55, b.z);
    scene.add(m);
    const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(b.r * 0.62, 0), mossMat);
    cap.position.set(b.x - 0.05, m.position.y + b.r * 0.42, b.z + 0.05);
    cap.scale.set(1, 0.4, 1.1);
    scene.add(cap);
  }
  const trunkMat = new THREE.MeshLambertMaterial({ color: '#4a3f33' });
  const leafA = new THREE.MeshLambertMaterial({ color: '#3e5a2c', flatShading: true });
  const leafB = new THREE.MeshLambertMaterial({ color: '#516d34', flatShading: true });
  const blob = new THREE.IcosahedronGeometry(1, 1);
  for (const t of trees) {
    const gy = ground(t.x, t.z);
    const lean = t.lean || 0;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, t.trunk, 7), trunkMat);
    trunk.position.set(t.x + lean * 0.5, gy + t.trunk / 2, t.z);
    trunk.rotation.z = -lean * 0.12;
    scene.add(trunk);
    for (let k = 0; k < 6; k++) {
      const a = k * 2.1 + t.x;
      const s = t.r * (0.55 + 0.25 * Math.sin(k * 1.9 + t.z));
      const m = new THREE.Mesh(blob, k % 2 ? leafA : leafB);
      m.position.set(t.x + lean + Math.cos(a) * t.r * 0.45, t.cy + Math.sin(k * 1.3) * t.r * 0.3, t.z + Math.sin(a) * t.r * 0.45);
      m.scale.set(s, s * 0.8, s);
      scene.add(m);
    }
  }
  // A hedgerow and woods on the far fields, to close the view.
  const far = new THREE.MeshLambertMaterial({ color: '#435a33', flatShading: true });
  for (let k = 0; k < 46; k++) {
    const side = k % 2 ? 1 : -1;
    const z = -70 + (k / 46) * 175;
    const x = side > 0 ? 34 + Math.sin(k * 3.1) * 8 : -30 + Math.sin(k * 2.3) * 7;
    const s = 3 + (Math.sin(k * 7.7) * 0.5 + 0.5) * 4;
    const m = new THREE.Mesh(blob, far);
    m.position.set(x, ground(x, z) + s * 0.7, z);
    m.scale.set(s * 1.4, s, s * 1.2);
    scene.add(m);
  }
  // Reeds along both edges.
  const reedG = new THREE.ConeGeometry(0.025, 1, 3);
  reedG.translate(0, 0.5, 0);
  const reeds = new THREE.InstancedMesh(reedG, new THREE.MeshLambertMaterial({ color: '#7d8a45' }), 900);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), P3 = new THREE.Vector3(), E = new THREE.Euler();
  let ri = 0;
  for (let k = 0; k < 900; k++) {
    const z = Z_MIN + ((k * 0.618) % 1) * (Z_MAX - Z_MIN);
    const left = k % 2 === 0;
    const edge = left ? bankL(z) : bankR(z);
    const x = edge + (left ? -1 : 1) * (0.1 + ((k * 0.377) % 1) * 1.6);
    if (left && Math.abs(z + 1) < 3.5) continue;
    const h = 0.5 + ((k * 0.913) % 1) * 0.8;
    E.set(Math.sin(k) * 0.15, 0, Math.cos(k * 1.3) * 0.15);
    Q.setFromEuler(E);
    M.compose(P3.set(x, ground(x, z), z), Q, S3.set(1, h, 1));
    reeds.setMatrixAt(ri++, M);
  }
  reeds.count = ri;
  scene.add(reeds);

  // ---- angler ------------------------------------------------------------
  const angler = new THREE.Group();
  const waders = new THREE.MeshLambertMaterial({ color: '#4b5a3a' });
  const jacket = new THREE.MeshLambertMaterial({ color: '#7a6f4e' });
  const skin = new THREE.MeshLambertMaterial({ color: '#c99a7a' });
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 1.0, 10), waders); legs.position.y = 0.5; angler.add(legs);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.62, 10), jacket); body.position.y = 1.3; angler.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), skin); head.position.y = 1.74; angler.add(head);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 16), waders); hat.position.y = 1.83; angler.add(hat);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 12), waders); crown.position.y = 1.88; angler.add(crown);
  scene.add(angler);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), jacket);
  scene.add(arm);

  // ---- rod ---------------------------------------------------------------
  const rodMat = new THREE.MeshLambertMaterial({ color: '#2d3426' });
  const rodMesh = new THREE.Mesh(new THREE.BufferGeometry(), rodMat);
  scene.add(rodMesh);
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.24, 8), new THREE.MeshLambertMaterial({ color: '#b48a5a' }));
  scene.add(cork);

  // ---- line, leader, fly -------------------------------------------------
  function ribbon(color, opacity) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, fog: true }));
    m.frustumCulled = false;
    m.renderOrder = 3;
    scene.add(m);
    return m;
  }
  const lineM = ribbon(WILLOW, 1);
  const leaderM = ribbon(new THREE.Color('#e8ece0'), 0.55);
  const fly = new THREE.Group();
  const hackle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.014, 6, 12), new THREE.MeshLambertMaterial({ color: '#8a7a5a' }));
  hackle.rotation.x = Math.PI / 2;
  fly.add(hackle);
  const post = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 6), new THREE.MeshBasicMaterial({ color: '#f4f4ee' }));
  post.position.y = 0.04;
  fly.add(post);
  fly.scale.setScalar(2.6);
  scene.add(fly);
  const flyColors = { olive: '#6f7a4a', pale: '#c9c08a', sedge: '#a07a4a', spinner: '#a8573a' };

  // ---- naturals ----------------------------------------------------------
  const natKinds = { olive: '#6d7660', pale: '#d8cf98', sedge: '#8f6d45', spinner: '#a5603f' };
  const dunG = new THREE.PlaneGeometry(0.05, 0.06); dunG.translate(0, 0.03, 0);
  const sedgeG = new THREE.ConeGeometry(0.025, 0.07, 3); sedgeG.rotateX(Math.PI / 2); sedgeG.translate(0, 0.012, 0);
  const spinG = new THREE.PlaneGeometry(0.09, 0.02); spinG.rotateX(-Math.PI / 2); spinG.translate(0, 0.004, 0);
  const nat = {};
  for (const [k, c] of Object.entries(natKinds)) {
    const geo = k === 'sedge' ? sedgeG : k === 'spinner' ? spinG : dunG;
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }), 160);
    m.count = 0; m.frustumCulled = false; m.renderOrder = 3;
    scene.add(m);
    nat[k] = m;
  }

  // ---- rings, splashes, drift trace -------------------------------------
  const ringG = new THREE.RingGeometry(0.9, 1, 48); ringG.rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: '#e9eee6', transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; m.renderOrder = 4;
    scene.add(m);
    rings.push({ m, t: 0, life: 1, max: 1, x: 0, z: 0, op: 0.6 });
  }
  let ringNext = 0, swirlT = 0;
  function ring(x, z, max, life, delay = 0, op = 0.6) {
    const r = rings[ringNext++ % rings.length];
    Object.assign(r, { x, z, max, life, t: -delay, op });
  }
  const splashG = new THREE.BufferGeometry();
  const SP = 120;
  const spPos = new Float32Array(SP * 3), spVel = new Float32Array(SP * 3), spLife = new Float32Array(SP);
  splashG.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  const splash = new THREE.Points(splashG, new THREE.PointsMaterial({ color: '#eef2ea', size: 0.05, transparent: true, opacity: 0.8, depthWrite: false }));
  splash.frustumCulled = false; splash.renderOrder = 5;
  scene.add(splash);
  let spNext = 0;
  function burst(x, z, n, power) {
    for (let k = 0; k < n; k++) {
      const i = spNext++ % SP;
      const a = Math.random() * Math.PI * 2, s = Math.random() * power;
      spPos[i * 3] = x; spPos[i * 3 + 1] = 0.02; spPos[i * 3 + 2] = z;
      spVel[i * 3] = Math.cos(a) * s * 0.6; spVel[i * 3 + 1] = 0.8 + Math.random() * power; spVel[i * 3 + 2] = Math.sin(a) * s * 0.6;
      spLife[i] = 0.5 + Math.random() * 0.4;
    }
  }

  const TRACE = 500;
  const trG = new THREE.BufferGeometry();
  const trPos = new Float32Array(TRACE * 2 * 3), trCol = new Float32Array(TRACE * 2 * 3);
  trG.setAttribute('position', new THREE.BufferAttribute(trPos, 3));
  trG.setAttribute('color', new THREE.BufferAttribute(trCol, 3));
  const trIdx = [];
  for (let i = 0; i < TRACE - 1; i++) { const a = i * 2; trIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  trG.setIndex(trIdx);
  trG.setDrawRange(0, 0);
  const trace = new THREE.Mesh(trG, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  trace.frustumCulled = false; trace.renderOrder = 3;
  scene.add(trace);

  // ---- trout -------------------------------------------------------------
  const fishBody = new THREE.SphereGeometry(1, 14, 10);
  const tailG = new THREE.ConeGeometry(0.5, 0.6, 4); tailG.rotateX(-Math.PI / 2); tailG.scale(0.15, 1, 1);
  const fishMats = {
    brown: new THREE.MeshLambertMaterial({ color: '#5a4a2c', transparent: true, opacity: 0.78 }),
    rainbow: new THREE.MeshLambertMaterial({ color: '#58604a', transparent: true, opacity: 0.78 }),
    grayling: new THREE.MeshLambertMaterial({ color: '#5c6266', transparent: true, opacity: 0.78 }),
  };
  const fishMeshes = new Map();
  function fishMesh(f) {
    let g = fishMeshes.get(f.id);
    if (g) return g;
    g = new THREE.Group();
    const L = f.len / 100;
    const b = new THREE.Mesh(fishBody, fishMats[f.species]);
    b.scale.set(L * 0.11, L * 0.12, L * 0.5);
    g.add(b);
    const tail = new THREE.Mesh(tailG, fishMats[f.species]);
    tail.scale.setScalar(L * 0.55);
    tail.position.z = -L * 0.55;
    g.add(tail);
    g.userData.tail = tail;
    g.renderOrder = 1;
    scene.add(g);
    fishMeshes.set(f.id, g);
    return g;
  }

  // ---- per-frame update --------------------------------------------------
  const cam = { mode: 0, pos: new THREE.Vector3(-5, 3, -6), look: new THREE.Vector3(0, 0, 8), sway: 0 };
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
  let lastRodKey = '';
  let time = 0;

  function setRibbon(mesh, from, to, wNear, widthAt) {
    const pos = mesh.geometry.attributes.position.array;
    const p = state.g.rig.p;
    let k = 0;
    const camP = camera.position;
    for (let i = 0; i < N; i++) {
      const c = Math.max(from, Math.min(to, i));
      const o = c * 3;
      const a = Math.max(from, c - 1) * 3, b = Math.min(to, c + 1) * 3;
      tmp.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).normalize();
      tmp2.set(p[o] - camP.x, p[o + 1] - camP.y, p[o + 2] - camP.z);
      const dist = tmp2.length();
      tmp2.cross(tmp).normalize();
      const w = Math.max(wNear, dist * widthAt) * 0.5;
      const y = p[o + 1] + (p[o + 1] < 0.005 ? 0.012 : 0);
      pos[k++] = p[o] + tmp2.x * w; pos[k++] = y + tmp2.y * w; pos[k++] = p[o + 2] + tmp2.z * w;
      pos[k++] = p[o] - tmp2.x * w; pos[k++] = y - tmp2.y * w; pos[k++] = p[o + 2] - tmp2.z * w;
    }
    mesh.geometry.attributes.position.needsUpdate = true;
  }

  const state = { g: null };

  function update(g, dt, view) {
    state.g = g;
    time += dt;
    const rig = g.rig;
    const L = lightAt(g.min);
    skyU.top.value.copy(L.top); skyU.hor.value.copy(L.hor); skyU.sunC.value.copy(L.sun);
    const sunEl = (14 - (g.min / EVENING_MIN) * 20) * Math.PI / 180;
    const sunAz = -2.2;
    skyU.sunDir.value.set(Math.cos(sunEl) * Math.sin(sunAz), Math.sin(sunEl), Math.cos(sunEl) * Math.cos(sunAz));
    sun.position.copy(skyU.sunDir.value).multiplyScalar(100);
    sun.color.copy(L.sun); sun.intensity = L.sunI;
    hemi.intensity = L.amb * 1.1;
    hemi.color.copy(L.top).lerp(new THREE.Color('#ffffff'), 0.4);
    scene.fog.color.copy(L.fog);
    waterU.time.value = time;
    waterU.sky.value.copy(L.top); waterU.hor.value.copy(L.hor); waterU.sunC.value.copy(L.sun).multiplyScalar(L.sunI * 0.5);
    waterU.sunDir.value.copy(skyU.sunDir.value); waterU.fogColor.value.copy(L.fog);
    renderer.setClearColor(L.fog);

    // Angler and arm.
    angler.position.set(rig.ax, ground(rig.ax, rig.az) * 0 - 0.45, rig.az);
    angler.rotation.y = rig.yaw;
    const sh = tmp.set(rig.ax + Math.cos(rig.yaw) * 0.26, 1.5 - 0.45 + 0.45, rig.az - Math.sin(rig.yaw) * 0.26);
    const hand = tmp2.set(rig.hand[0], rig.hand[1], rig.hand[2]);
    arm.position.copy(sh).add(hand).multiplyScalar(0.5);
    arm.scale.set(1, sh.distanceTo(hand), 1);
    arm.quaternion.setFromUnitVectors(up, hand.clone().sub(sh).normalize());

    // Rod: a curve from the butt direction to wherever the tip has got to.
    const bd = rodButtDir(rig, [0, 0, 0]);
    curve.v0.set(rig.hand[0], rig.hand[1], rig.hand[2]);
    curve.v1.set(rig.hand[0] + bd[0] * ROD * 0.55, rig.hand[1] + bd[1] * ROD * 0.55, rig.hand[2] + bd[2] * ROD * 0.55);
    curve.v2.set(rig.tipPos[0], rig.tipPos[1], rig.tipPos[2]);
    const key = curve.v2.x.toFixed(3) + curve.v2.y.toFixed(3) + curve.v2.z.toFixed(3) + curve.v0.x.toFixed(3);
    if (key !== lastRodKey) {
      lastRodKey = key;
      rodMesh.geometry.dispose();
      rodMesh.geometry = taperedTube(curve, 16, 0.011, 0.0035);
    }
    cork.position.copy(curve.v0).addScaledVector(new THREE.Vector3(bd[0], bd[1], bd[2]), 0.05);
    cork.quaternion.setFromUnitVectors(up, new THREE.Vector3(bd[0], bd[1], bd[2]));

    // Camera.
    const fx = Math.sin(rig.yaw), fz = Math.cos(rig.yaw);
    const rx = Math.cos(rig.yaw), rz = -Math.sin(rig.yaw);
    let cp, cl;
    if (view.mode === 1) {
      cp = new THREE.Vector3(rig.ax - 7 * rx - 4 * fx, 9, rig.az - 7 * rz - 4 * fz);
      cl = new THREE.Vector3(rig.ax + fx * 9 + 2.5, 0, rig.az + fz * 9);
    } else {
      cp = new THREE.Vector3(rig.ax - 2.3 * rx - 4.6 * fx, 3.1, rig.az - 2.3 * rz - 4.6 * fz);
      cl = new THREE.Vector3(rig.ax + fx * 11 + rx * 1.2, 0, rig.az + fz * 11 + rz * 1.2);
    }
    if (g.hooked) { cl.lerp(new THREE.Vector3(g.hooked.pos[0], 0, g.hooked.pos[2]), 0.45); }
    if (view.free) { cp.set(...view.free.pos); cl.set(...view.free.look); }
    const k = view.snap ? 1 : Math.min(1, dt * 2.5);
    cam.pos.lerp(cp, k); cam.look.lerp(cl, k);
    camera.position.copy(cam.pos);
    if (!view.reduced && !view.free) camera.position.y += Math.sin(time * 0.6) * 0.02;
    camera.lookAt(cam.look);
    waterU.camPos.value.copy(camera.position);

    // Line.
    const lf = leaderFrom();
    setRibbon(lineM, 0, lf, 0.006, 0.0016);
    setRibbon(leaderM, lf, N - 1, 0.002, 0.0009);
    const o = (N - 1) * 3;
    fly.position.set(rig.p[o], Math.max(rig.p[o + 1], 0.005), rig.p[o + 2]);
    fly.visible = g.tying === 0 && !(g.hooked);
    hackle.material.color.set(flyColors[g.flyId] || '#8a7a5a');

    // Naturals.
    const counts = { olive: 0, pale: 0, sedge: 0, spinner: 0 };
    for (const n of g.naturals) {
      const m = nat[n.kind];
      const c = counts[n.kind]++;
      if (c >= 160) continue;
      E.set(0, n.flutter + (n.kind === 'sedge' ? Math.sin(time * 6 + n.flutter) * 0.4 : 0), 0);
      Q.setFromEuler(E);
      const s = n.kind === 'pale' ? 0.8 : 1;
      M.compose(P3.set(n.x, 0.003, n.z), Q, S3.set(s, s, s));
      m.setMatrixAt(c, M);
    }
    for (const k2 of Object.keys(nat)) { nat[k2].count = Math.min(160, counts[k2]); nat[k2].instanceMatrix.needsUpdate = true; }

    // Rings.
    for (const r of rings) {
      if (r.t >= r.life) { r.m.visible = false; continue; }
      r.t += dt;
      if (r.t < 0) { r.m.visible = false; continue; }
      const f = r.t / r.life;
      r.m.visible = true;
      const s = 0.05 + r.max * (1 - Math.pow(1 - f, 2));
      r.m.scale.set(s, 1, s);
      r.m.position.set(r.x, 0.015, r.z);
      r.m.material.opacity = r.op * (1 - f);
    }
    // Splash particles.
    for (let i = 0; i < SP; i++) {
      if (spLife[i] <= 0) { spPos[i * 3 + 1] = -10; continue; }
      spLife[i] -= dt;
      spVel[i * 3 + 1] -= 9.8 * dt;
      spPos[i * 3] += spVel[i * 3] * dt; spPos[i * 3 + 1] += spVel[i * 3 + 1] * dt; spPos[i * 3 + 2] += spVel[i * 3 + 2] * dt;
      if (spPos[i * 3 + 1] < 0) spLife[i] = 0;
    }
    splashG.attributes.position.needsUpdate = true;

    // Drift trace: the bold element. Willow while free, ginger where it dragged.
    const d = g.drift;
    const n = Math.min(TRACE, d.length);
    if (n >= 2) {
      for (let i = 0; i < n; i++) {
        const a = d[Math.max(0, i - 1)], b = d[Math.min(n - 1, i + 1)], c = d[i];
        let tx = b[0] - a[0], tz = b[1] - a[1];
        const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const k0 = Math.max(0, Math.min(1, (c[2] - 0.06) / 0.14));
        // Width says it as well as colour: a dragging fly leaves a wide wake.
        const w = 0.03 + 0.06 * k0;
        trPos[i * 6] = c[0] - tz * w; trPos[i * 6 + 1] = 0.02; trPos[i * 6 + 2] = c[1] + tx * w;
        trPos[i * 6 + 3] = c[0] + tz * w; trPos[i * 6 + 4] = 0.02; trPos[i * 6 + 5] = c[1] - tx * w;
        const k3 = Math.max(0, Math.min(1, (c[2] - 0.06) / 0.14));
        tmpC.copy(WILLOW).lerp(GINGER, k3);
        const fade = 0.55 + 0.45 * (i / n);
        for (let j = 0; j < 2; j++) { trCol[i * 6 + j * 3] = tmpC.r * fade; trCol[i * 6 + j * 3 + 1] = tmpC.g * fade; trCol[i * 6 + j * 3 + 2] = tmpC.b * fade; }
      }
      trG.attributes.position.needsUpdate = true;
      trG.attributes.color.needsUpdate = true;
      trG.setDrawRange(0, (n - 1) * 6);
    } else trG.setDrawRange(0, 0);
    trace.material.opacity = Math.max(0.25, 0.9 - Math.max(0, g.t - (g.driftEnd || g.t)) * 0.1);

    // A hooked fish shows itself in swirls as it turns.
    if (g.hooked) {
      swirlT -= dt;
      if (swirlT <= 0) { swirlT = 0.5 + Math.random() * 0.5; ring(g.hooked.pos[0], g.hooked.pos[2], 0.5 + g.hooked.stamina * 0.6, 1.2, 0, 0.35 + 0.3 * g.hooked.burst); }
    }
    // Trout.
    for (const f of g.trout) {
      const m = fishMesh(f);
      m.visible = f.state !== 'gone';
      m.position.set(f.pos[0], f.pos[1], f.pos[2]);
      m.rotation.y = f.yaw;
      m.userData.tail.rotation.y = Math.sin(time * (f.state === 'hooked' ? 14 : 5) + f.len) * 0.35;
    }

    renderer.render(scene, camera);
  }

  function onEvents(events) {
    for (const e of events) {
      if (e.type === 'rise') { const s = 0.5 + e.size / 60; ring(e.x, e.z, s, 2.2); ring(e.x, e.z, s * 0.65, 1.8, 0.35, 0.45); }
      else if (e.type === 'take') { const s = 0.6 + e.size / 50; ring(e.x, e.z, s, 2.4, 0, 0.8); ring(e.x, e.z, s * 0.6, 2, 0.3); burst(e.x, e.z, 10, 0.8); }
      else if (e.type === 'refuse') { ring(e.x, e.z, 0.7, 1.6, 0, 0.7); burst(e.x, e.z, 14, 1.4); }
      else if (e.type === 'land') { ring(e.x, e.z, 0.25 + Math.min(1.2, e.v / 8), 1.2, 0, 0.45); if (e.hard) burst(e.x, e.z, 10, 0.7); }
      else if (e.type === 'spook') { ring(e.x, e.z, 1.4, 1.4, 0, 0.35); }
      else if (e.type === 'hooked' || e.type === 'bolt') { const p = state.g?.hooked?.pos; if (p) { burst(p[0], p[2], 24, 2); ring(p[0], p[2], 1.2, 1.5); } }
      else if (e.type === 'landed') { /* netted */ }
    }
  }

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return { update, onEvents, resize, renderer, camera, cam };
}

function taperedTube(curve, segs, r0, r1) {
  const g = new THREE.BufferGeometry();
  const RAD = 5;
  const pos = new Float32Array((segs + 1) * RAD * 3);
  const idx = [];
  const frames = curve.computeFrenetFrames(segs, false);
  const pt = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, pt);
    const r = r0 + (r1 - r0) * (i / segs);
    for (let j = 0; j < RAD; j++) {
      const a = (j / RAD) * Math.PI * 2;
      const n = frames.normals[i], b = frames.binormals[i];
      const o = (i * RAD + j) * 3;
      pos[o] = pt.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r;
      pos[o + 1] = pt.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r;
      pos[o + 2] = pt.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r;
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < RAD; j++) {
    const a = i * RAD + j, b = i * RAD + ((j + 1) % RAD), c = a + RAD, d = b + RAD;
    idx.push(a, c, b, b, c, d);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
