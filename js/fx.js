import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const hexRGB = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ---------- animated nebula background (one per scene, shared clock) ---------- */
export const shared = {
  time: { value: 0 },
  res: { value: new THREE.Vector2(1, 1) },
  ptr: { value: new THREE.Vector2() },
};
const nebVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}`;
const nebFrag = /* glsl */ `
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uPtr;
uniform vec3 uBase;
uniform vec3 uA;
uniform vec3 uB;
uniform float uSeed;
uniform float uLinear;
varying vec2 vUv;
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 2.4 + uPtr * 0.08 + uSeed;
  float t = uTime * 0.05;
  float n1 = fbm(p + vec2(t, -t * 0.6));
  float n2 = fbm(p * 1.7 - vec2(t * 1.3, t * 0.5) + n1 * 1.6);
  float n3 = fbm(p * 3.5 + n2 * 2.0 + t);
  vec3 col = uBase;
  col += uA * smoothstep(0.32, 0.88, n1) * 0.6;
  col += uB * smoothstep(0.42, 0.95, n2) * 0.5;
  col += mix(uA, uB, n3) * smoothstep(0.55, 0.9, n3) * 0.18;
  col += uA * smoothstep(0.75, 0.0, length(vUv - vec2(0.5, 0.45))) * 0.07;
  col *= 1.0 - 0.5 * pow(length(vUv - 0.5) * 1.3, 2.0);
  col += (hash(vUv * uRes + fract(uTime)) - 0.5) * 0.015;
  if (uLinear > 0.5) col = pow(max(col, 0.0), vec3(2.2)); // scene goes through post-processing
  gl_FragColor = vec4(col, 1.0);
}`;
export function nebula([base, a, b], { linear = false } = {}) {
  const v3 = (hex) => new THREE.Vector3(...hexRGB(hex));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.time, uRes: shared.res, uPtr: shared.ptr,
      uBase: { value: v3(base) }, uA: { value: v3(a) }, uB: { value: v3(b) }, uSeed: { value: rand(0, 8) },
      uLinear: { value: linear ? 1 : 0 },
    },
    vertexShader: nebVert,
    fragmentShader: nebFrag,
    depthTest: false,
    depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  m.renderOrder = -1000;
  return m;
}

let dot;
export function dotTexture() {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.22, 'rgba(255,255,255,0.75)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  dot = new THREE.CanvasTexture(c);
  dot.colorSpace = THREE.SRGBColorSpace;
  return dot;
}

export function stars({ count = 1100, radius = 70, size = 0.28 } = {}) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = radius * rand(0.4, 1);
    const u = rand(-1, 1);
    const th = rand(0, TAU);
    const s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(th), r * u, r * s * Math.sin(th)], i * 3);
    c.setHSL(rand(0.55, 0.95), 0.7, rand(0.7, 0.95));
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size, map: dotTexture(), vertexColors: true, transparent: true, opacity: 0.85,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

// Slowly rising glowing particles. Call pts.userData.update(t, dt) each frame.
export function fireflies({ count = 300, w = 18, h = 12, d = 12, z = -3, color = 0xffc27a, size = 0.14, speed = 0.35 } = {}) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([rand(-w / 2, w / 2), rand(-h / 2, h / 2), z + rand(-d / 2, d / 2)], i * 3);
    seed[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(pos, 3);
  geo.setAttribute('position', attr);
  const mat = new THREE.PointsMaterial({
    size, map: dotTexture(), color, transparent: true, opacity: 0.9,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.update = (t, dt) => {
    for (let i = 0; i < count; i++) {
      const s = seed[i];
      pos[i * 3] += Math.sin(t * 0.7 + s) * dt * 0.25;
      pos[i * 3 + 1] += speed * dt * (0.4 + (s % 1));
      if (pos[i * 3 + 1] > h / 2) pos[i * 3 + 1] = -h / 2;
    }
    attr.needsUpdate = true;
    mat.opacity = 0.7 + 0.3 * Math.sin(t * 1.7);
  };
  return pts;
}

export function textSprite(text, { color = '#ffffff', glow = 'rgba(255,95,162,0.9)', height = 0.8, weight = 700 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `${weight} 72px Poppins, sans-serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 80;
  c.width = w;
  c.height = 128;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = glow;
  g.shadowBlur = 26;
  g.fillStyle = color;
  g.fillText(text, w / 2, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.set((height * w) / 128, height, 1);
  return s;
}

/* ---------- 3D fireworks ---------- */
export function fireworks(scene) {
  const bursts = [];
  return {
    spawn(o, { count = 150, speed = [2.2, 4.2], size = 0.2, boost = 1 } = {}) {
      const pos = new Float32Array(count * 3);
      const vel = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const u = rand(-1, 1);
        const th = rand(0, TAU);
        const s = Math.sqrt(1 - u * u);
        const sp = rand(speed[0], speed[1]);
        pos.set(o, i * 3);
        vel.set([s * Math.cos(th) * sp, u * sp, s * Math.sin(th) * sp], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const color = new THREE.Color().setHSL(Math.random(), 0.9, 0.62).multiplyScalar(boost);
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({
        size, map: dotTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      pts.frustumCulled = false;
      scene.add(pts);
      bursts.push({ pts, vel, age: 0, life: rand(1.6, 2.4) });
    },
    update(dt) {
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.age += dt;
        const attr = b.pts.geometry.attributes.position;
        const pos = attr.array;
        const drag = 1 - 1.1 * dt;
        for (let j = 0; j < pos.length; j += 3) {
          b.vel[j + 1] -= 2.0 * dt;
          b.vel[j] *= drag;
          b.vel[j + 1] *= drag;
          b.vel[j + 2] *= drag;
          pos[j] += b.vel[j] * dt;
          pos[j + 1] += b.vel[j + 1] * dt;
          pos[j + 2] += b.vel[j + 2] * dt;
        }
        attr.needsUpdate = true;
        b.pts.material.opacity = 1 - b.age / b.life;
        if (b.age > b.life) {
          scene.remove(b.pts);
          b.pts.geometry.dispose();
          b.pts.material.dispose();
          bursts.splice(i, 1);
        }
      }
    },
  };
}

/* ---------- 2D confetti overlay ---------- */
const COLORS = ['#ff5fa2', '#ffd36e', '#6ee7ff', '#b18cff', '#7dffb0', '#ffffff', '#ff8a5b'];
let parts = [];
let running = false;
export function confetti(n = 160, { x = 0.5, y = 0.4, spread = 1, colors = COLORS } = {}) {
  const cv = document.getElementById('confetti');
  const dpr = Math.min(devicePixelRatio, 2);
  if (cv.width !== Math.round(innerWidth * dpr)) {
    cv.width = Math.round(innerWidth * dpr);
    cv.height = Math.round(innerHeight * dpr);
  }
  for (let i = 0; i < n; i++) {
    parts.push({
      x: x * innerWidth, y: y * innerHeight,
      vx: rand(-1, 1) * 13 * spread, vy: rand(-17, -4),
      r: rand(0, TAU), vr: rand(-0.3, 0.3),
      w: rand(6, 11), h: rand(9, 17), life: 0,
      color: colors[Math.floor(Math.random() * colors.length)],
    });
  }
  if (!running) {
    running = true;
    requestAnimationFrame(step);
  }
}
function step() {
  const cv = document.getElementById('confetti');
  const g = cv.getContext('2d');
  const dpr = cv.width / innerWidth;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  for (const p of parts) {
    p.vy += 0.38;
    p.vx *= 0.985;
    p.vy *= 0.985;
    p.x += p.vx;
    p.y += p.vy;
    p.r += p.vr;
    p.life++;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.r);
    g.scale(1, Math.cos(p.life * 0.18));
    g.fillStyle = p.color;
    g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    g.restore();
  }
  parts = parts.filter((p) => p.y < innerHeight + 40 && p.life < 420);
  if (parts.length) requestAnimationFrame(step);
  else {
    running = false;
    g.clearRect(0, 0, innerWidth, innerHeight);
  }
}

export function flash(color = 'black') {
  const f = document.getElementById('fade');
  f.className = '';
  void f.offsetWidth;
  f.className = color === 'white' ? 'flash-white' : 'flash';
}
