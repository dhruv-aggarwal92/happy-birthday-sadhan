import * as THREE from 'three';
import { makePhoto, setOpacity, loadPhoto, unloadPhoto } from './photos.js';
import { TAU, clamp, lerp, rand, smooth, hexRGB, stars, fireflies, dotTexture, confetti, nebula, shared, flash } from './fx.js';
import { questionCard } from './lockui.js';

/* ================= shared ================= */

// [deep base, glow colour A, glow colour B] for each section's moving nebula
export const PALETTES = {
  hero: ['#0c0626', '#ff3d9a', '#4d6bff'],
  tunnel: ['#070a26', '#7a4dff', '#00b8ff'],
  carousel: ['#160722', '#ff5fa2', '#ff9f43'],
  helix: ['#04122c', '#00c8ff', '#ff4fa0'],
  orbits: ['#0c0722', '#8a5cff', '#ff6fb5'],
  chaos: ['#1e062a', '#ff1fae', '#00e5c0'],
  vault: ['#16081a', '#ff9a3c', '#b84cff'],
  letter: ['#150a1e', '#ff7eb6', '#ffb36b'],
  finale: ['#090422', '#5a3dff', '#ff3d9a'],
};

export function base(ctx, el, { height = 300, palette = PALETTES.hero, linear = false } = {}) {
  if (height) el.style.height = `${height}vh`;
  el.innerHTML = '<div class="sticky"></div>';
  const scene = new THREE.Scene();
  scene.add(nebula(palette, { linear }));
  return {
    palette,
    el,
    sticky: el.firstElementChild,
    scene,
    photos: [],
    entries: [],
    captions: [],
    progress: 0,
    load() { this.photos.forEach(loadPhoto); },
    unload() { this.photos.forEach(unloadPhoto); },
    pickables() { return this.photos.filter((p) => p.visible).map((p) => p.userData.mesh); },
    ui(p) { for (const c of this.captions) c.show(p > c.range[0] && p < c.range[1]); },
    update() {},
  };
}

export function caption(parent, title, subtitle, range = [-1, 0.2], cls = '') {
  const el = document.createElement('div');
  el.className = `caption hide ${cls}`;
  const h = document.createElement('h2');
  h.textContent = title;
  el.append(h);
  const p = document.createElement('p');
  p.textContent = subtitle || '';
  if (subtitle) el.append(p);
  parent.append(el);
  let shown = false;
  return {
    el, range,
    show(v) {
      if (v === shown) return;
      shown = v;
      el.classList.toggle('hide', !v);
    },
    set(t) { h.textContent = t; },
  };
}

function titled(ch, cfg, range) {
  if (cfg.title) ch.captions.push(caption(ch.sticky, cfg.title, cfg.subtitle, range));
}

/* ================= 1. Hero: particles that form the name ================= */

const heroVert = /* glsl */ `
attribute vec3 aStart;
attribute vec3 aTarget;
attribute float aRand;
attribute vec3 aColor;
uniform float uForm;
uniform float uExplode;
uniform float uTime;
uniform float uSize;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float f = clamp(uForm * 1.6 - aRand * 0.6, 0.0, 1.0);
  f = f * f * (3.0 - 2.0 * f);
  vec3 p = mix(aStart, aTarget, f);
  p += vec3(sin(uTime * 1.3 + aRand * 40.0), cos(uTime * 1.1 + aRand * 30.0), sin(uTime * 0.9 + aRand * 20.0)) * mix(0.3, 0.025, f);
  p += normalize(aStart) * uExplode * (6.0 + aRand * 22.0);
  p.z += uExplode * uExplode * 14.0 * aRand;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.6 + aRand * 0.9) / max(-mv.z, 0.1);
  vColor = aColor;
  vAlpha = (1.0 - uExplode * 0.75) * mix(0.6, 1.0, f);
}`;
const heroFrag = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  gl_FragColor = vec4(vColor, smoothstep(0.5, 0.05, d) * vAlpha);
}`;

// Fallback opening (used if the 3D font can't load): particles that form the name.
export function heroParticles(ctx, el) {
  const ch = base(ctx, el, { height: 260, palette: PALETTES.hero });
  ch.scene.add(stars({ count: 900 }));
  const portrait = ctx.view.portrait;
  const name = ctx.config.name.toUpperCase();

  // Draw the text on a hidden canvas and turn its pixels into particle targets.
  const W = portrait ? 600 : 1200;
  const H = portrait ? 820 : 560;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = portrait
    ? [['HAPPY', 150, 0.2], ['BIRTHDAY', 150, 0.42], [name, 190, 0.72]]
    : [['HAPPY BIRTHDAY', 122, 0.27], [name, 250, 0.68]];
  for (const [text, size, y] of lines) {
    let s = size;
    g.font = `800 ${s}px Poppins, sans-serif`;
    while (g.measureText(text).width > W * 0.92 && s > 20) {
      s -= 4;
      g.font = `800 ${s}px Poppins, sans-serif`;
    }
    g.fillText(text, W / 2, H * y);
  }
  const img = g.getImageData(0, 0, W, H).data;
  const step = portrait ? 4 : 5;
  const worldW = portrait ? 10 : 20;
  const sc = worldW / W;
  const worldH = H * sc;
  let pts = [];
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      if (img[(y * W + x) * 4 + 3] > 128) pts.push([(x - W / 2) * sc, -(y - H / 2) * sc]);
    }
  }
  if (pts.length > 9000) pts = pts.sort(() => Math.random() - 0.5).slice(0, 9000);

  const textN = pts.length;
  const N = textN + 2200;
  const aStart = new Float32Array(N * 3);
  const aTarget = new Float32Array(N * 3);
  const aRand = new Float32Array(N);
  const aColor = new Float32Array(N * 3);
  const stops = ['#ff5fa2', '#ffd36e', '#6ee7ff'].map(hexRGB);
  for (let i = 0; i < N; i++) {
    const r = rand(14, 42);
    const u = rand(-1, 1);
    const th = rand(0, TAU);
    const s = Math.sqrt(1 - u * u);
    let sz = r * s * Math.sin(th);
    if (sz > 2) sz = -sz;
    aStart.set([r * s * Math.cos(th), r * u, sz], i * 3);
    aRand[i] = Math.random();
    if (i < textN) {
      const [x, y] = pts[i];
      aTarget.set([x + rand(-0.02, 0.02), y + rand(-0.02, 0.02), rand(-0.15, 0.15)], i * 3);
      const k = clamp(x / worldW + 0.5, 0, 1) * 2;
      const seg = Math.min(1, Math.floor(k));
      const f = k - seg;
      const a = stops[seg];
      const b = stops[seg + 1];
      aColor.set([lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)], i * 3);
    } else {
      aTarget.set(aStart.subarray(i * 3, i * 3 + 3), i * 3);
      const v = rand(0.35, 0.8);
      aColor.set([0.8 * v, 0.72 * v, v], i * 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(aTarget, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  geo.setAttribute('aTarget', new THREE.BufferAttribute(aTarget, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(aRand, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uForm: { value: 0 }, uExplode: { value: 0 }, uTime: { value: 0 }, uSize: { value: 1 } },
    vertexShader: heroVert,
    fragmentShader: heroFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  ch.scene.add(points);
  const ptWorld = step * sc * 1.9;

  const hint = document.createElement('div');
  hint.className = 'scroll-hint hide';
  hint.innerHTML = '<span>Scroll</span><i></i>';
  ch.sticky.append(hint);
  ch.captions.push(caption(ch.sticky, 'Let’s rewind a little…', 'Some of the best moments, all in one place.', [0.42, 0.97]));

  const formT = () => (ctx.started == null ? 0 : (ctx.time - ctx.started) / 3.2);
  const baseUi = ch.ui;
  ch.ui = (p) => {
    baseUi.call(ch, p);
    hint.classList.toggle('hide', !(formT() > 1.1 && p < 0.04));
  };
  ch.update = (p, t) => {
    const u = mat.uniforms;
    const ex = smooth(0.15, 1, p);
    u.uTime.value = t;
    u.uForm.value = clamp(formT(), 0, 1);
    u.uExplode.value = ex;
    u.uSize.value = (ptWorld * ctx.view.h * ctx.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov / 2)));
    const dist = ctx.fit(worldW * 1.12, worldH * 1.25) * (1 - ex * 0.35);
    ctx.camera.position.set(ctx.ptr.x * 0.8, ctx.ptr.y * 0.5, dist);
    ctx.camera.lookAt(0, 0, 0);
  };
  return ch;
}

/* ================= 2. Tunnel: fly through a spiral of photos ================= */

const stem = (e) => e.src.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase();

export function tunnel(ctx, el, cfg, all) {
  const pal = PALETTES.tunnel;
  // photos named in cfg.ending go last; the very last one is the "portal" we fly into
  const tail = (cfg.ending || []).map((k) => all.find((e) => stem(e) === String(k).toLowerCase())).filter(Boolean);
  const portalEntry = tail.length ? tail[tail.length - 1] : null;
  const entries = [...all.filter((e) => !tail.includes(e)), ...tail.slice(0, -1)];
  const ch = base(ctx, el, { height: Math.max(340, all.length * 14), palette: pal });
  ch.entries = portalEntry ? [...entries, portalEntry] : entries;
  ch.scene.fog = new THREE.Fog(pal[0], 9, 32);
  ch.scene.add(stars());
  const portrait = ctx.view.portrait;
  const R = portrait ? 2.1 : 3.4;
  const H = portrait ? 1.5 : 1.9;
  const gap = 2.6;
  const group = new THREE.Group();
  ch.scene.add(group);

  let portal = null;
  let portalZ = 0;
  const lastZ = -(entries.length - 1) * gap;
  if (portalEntry) {
    portalZ = lastZ - 9;
    portal = makePhoto(portalEntry, 3.2, { hi: true, frame: 0.06 });
    portal.position.set(0, 0, portalZ);
    portal.userData.mat.fog = false;
    portal.userData.fmat.fog = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dotTexture(), color: 0xb18cff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    glow.scale.set(portal.userData.w * 3, 3.2 * 3, 1);
    glow.position.z = -0.3;
    portal.add(glow);
    portal.userData.glow = glow;
    ch.scene.add(portal);
    ch.photos.push(portal);
    ch.exitImage = portalEntry.src;
    new Image().src = portalEntry.src; // warm the cache for the zoom-through effect
  }

  entries.forEach((e, i) => {
    const p = makePhoto(e, H);
    const a = i * 2.39996;
    const r = R * rand(0.92, 1.15);
    p.position.set(Math.cos(a) * r, Math.sin(a) * r * (portrait ? 1.3 : 0.78), -i * gap);
    p.userData.tilt = rand(-0.14, 0.14);
    group.add(p);
    ch.photos.push(p);
  });
  const L = entries.length * gap;

  const dustN = 1600;
  const dust = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    const a = rand(0, TAU);
    const r = rand(1.5, 10);
    dust.set([Math.cos(a) * r, Math.sin(a) * r, rand(-L - 20, 14)], i * 3);
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  const dustPts = new THREE.Points(dg, new THREE.PointsMaterial({
    size: 0.09, map: dotTexture(), color: 0xc9b8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dustPts.frustumCulled = false;
  group.add(dustPts);

  titled(ch, cfg, [-1, 0.14]);
  const tanH = Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov / 2));
  ch.update = (p, t) => {
    const cam = ctx.camera;
    let camZ;
    let still = 0; // 1 = camera centred & level, for the final dive
    if (!portal) {
      camZ = 9 - p * (L + 6);
    } else {
      const split = 0.8;
      if (p < split) {
        camZ = lerp(9, lastZ - 1, p / split);
      } else {
        // distance where the portal photo covers the whole screen
        const u = portal.userData;
        const cover = Math.min(u.h / (2 * tanH), u.w / (2 * tanH * ctx.view.aspect)) * 0.9;
        const k = (p - split) / (1 - split);
        camZ = lerp(lastZ - 1, portalZ + cover, k * k * (3 - 2 * k) * 0.35 + k * k * 0.65);
      }
      still = smooth(split - 0.12, split + 0.08, p);
      const near = clamp((camZ - portalZ) / 12, 0, 1);
      portal.userData.glow.material.opacity = 0.7 * near;
    }
    const free = 1 - still;
    cam.position.set(ctx.ptr.x * 0.4 * free, ctx.ptr.y * 0.3 * free, camZ);
    cam.lookAt(ctx.ptr.x * 0.2 * free, 0, camZ - 10);
    cam.rotateZ(Math.sin(p * TAU) * 0.12 * free);
    group.rotation.z = t * 0.04 + p * 1.3;
    for (const ph of ch.photos) {
      if (ph === portal) continue;
      ph.rotation.z = ph.userData.tilt - group.rotation.z; // spiral turns, photos stay upright
      setOpacity(ph, clamp((camZ - ph.position.z - 0.6) / 2.5, 0, 1));
    }
  };
  return ch;
}

/* ================= 3. Carousel: a rotating ring of photos ================= */

export function carousel(ctx, el, cfg, entries) {
  const bg = PALETTES.carousel[0];
  const ch = base(ctx, el, { height: 300, palette: PALETTES.carousel });
  ch.entries = entries;
  ch.scene.add(stars());
  const portrait = ctx.view.portrait;
  const H = portrait ? 2.0 : 2.6;
  // space photos by their real width so wide (landscape) photos never overlap their neighbours
  const widths = entries.map((e) => (H * e.w) / e.h + 0.12);
  const gapW = 0.5;
  const R = Math.max(3.2, widths.reduce((s, w) => s + w + gapW, 0) / TAU);
  const D = H * (portrait ? 2.5 : 2.1);
  ch.scene.fog = new THREE.Fog(bg, D, D + 2 * R);
  const ring = new THREE.Group();
  ch.scene.add(ring);
  let arc = 0;
  entries.forEach((e, i) => {
    const p = makePhoto(e, H);
    const a = (arc + widths[i] / 2) / R;
    arc += widths[i] + gapW;
    p.position.set(Math.sin(a) * R, Math.sin(i * 1.7) * 0.45, Math.cos(a) * R);
    p.rotation.y = a;
    ring.add(p);
    ch.photos.push(p);
  });

  // glowing floor circle
  const n = 260;
  const circle = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    circle.set([Math.sin(a) * R, -H * 0.85, Math.cos(a) * R], i * 3);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(circle, 3));
  ring.add(new THREE.Points(cg, new THREE.PointsMaterial({
    size: 0.16, map: dotTexture(), color: 0xff7ac0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })));

  titled(ch, cfg);
  ch.update = (p, t) => {
    ring.rotation.y = -p * TAU * 1.15 - t * 0.04;
    const pull = smooth(0, 0.16, p); // start close, pull back out (after diving in from the tunnel)
    ctx.camera.position.set(ctx.ptr.x * 0.6, 0.8 + ctx.ptr.y * 0.4, R + D * lerp(0.45, 1, pull));
    ctx.camera.lookAt(0, -0.55, 0);
  };
  return ch;
}

/* ================= 4. Helix: two strands, Dhruv & Sadhan ================= */

const flowVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const flowFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uSpeed;
varying vec2 vUv;
void main() {
  float p = fract(vUv.x * 9.0 - uTime * uSpeed);
  float pulse = smoothstep(0.0, 0.05, p) * smoothstep(0.3, 0.05, p);
  vec3 c = uColor * 0.65 + uColor * pulse * 1.4 + vec3(pulse * 0.7);
  gl_FragColor = vec4(c, 1.0);
}`;

export function helix(ctx, el, cfg, entries, lock) {
  const pal = PALETTES.helix;
  const ch = base(ctx, el, { height: 340, palette: pal });
  ch.scene.add(stars());
  ch.scene.fog = new THREE.Fog(pal[0], 7, 18);
  const portrait = ctx.view.portrait;
  const H = portrait ? 1.7 : 2.1;
  const R = portrait ? 2.1 : 2.8;
  const L = 18; // DNA length in "levels" (fixed, so it exists before the photos are unlocked)
  const dy = 1.05;
  const angle = (i, s) => i * 0.62 + s * Math.PI;
  const yOf = (i) => (i - (L - 1) / 2) * dy;
  const strandR = R * 0.72;
  const at = (i, s, rr = strandR) => new THREE.Vector3(Math.cos(angle(i, s)) * rr, yOf(i), Math.sin(angle(i, s)) * rr);
  const dna = new THREE.Group();
  ch.scene.add(dna);

  // strands: solid core with travelling energy pulses + a soft glow sleeve
  const colors = ['#ff5fa2', '#6ee7ff'];
  for (const s of [0, 1]) {
    const pts = [];
    for (let k = 0; k <= 300; k++) pts.push(at(-1.5 + (k / 300) * (L + 2), s));
    const curve = new THREE.CatmullRomCurve3(pts);
    dna.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, 600, 0.07, 10),
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.time, uColor: { value: new THREE.Vector3(...hexRGB(colors[s])) }, uSpeed: { value: s ? 0.35 : -0.35 } },
        vertexShader: flowVert,
        fragmentShader: flowFrag,
      }),
    ));
    dna.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, 300, 0.24, 8),
      new THREE.MeshBasicMaterial({ color: colors[s], transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }),
    ));
  }

  // base pairs: half pink, half cyan, with glowing atoms on the ends
  const Y = new THREE.Vector3(0, 1, 0);
  const rungGeo = new THREE.CylinderGeometry(0.04, 0.04, 1, 10);
  const atomGeo = new THREE.SphereGeometry(0.1, 16, 12);
  const halfMats = colors.map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(0.8) }));
  const atomMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const atoms = [];
  for (let i = -1; i <= L; i += 0.5) {
    const a = at(i, 0);
    const b = at(i, 1);
    const mid = a.clone().lerp(b, 0.5);
    for (const [from, mat] of [[a, halfMats[0]], [b, halfMats[1]]]) {
      const half = new THREE.Mesh(rungGeo, mat);
      const dir = mid.clone().sub(from);
      half.scale.y = dir.length();
      half.position.copy(from).add(mid).multiplyScalar(0.5);
      half.quaternion.setFromUnitVectors(Y, dir.normalize());
      dna.add(half);
    }
    for (const p of [a, b]) {
      const atom = new THREE.Mesh(atomGeo, atomMat);
      atom.position.copy(p);
      dna.add(atom);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: dotTexture(), color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.position.copy(p);
      glow.scale.setScalar(0.6);
      dna.add(glow);
      atoms.push({ glow, ph: rand(0, TAU) });
    }
  }

  // swirling particles around the helix
  const SN = 1100;
  const sp = new Float32Array(SN * 3);
  const sc = new Float32Array(SN * 3);
  const cA = new THREE.Color(colors[0]);
  const cB = new THREE.Color(colors[1]);
  for (let i = 0; i < SN; i++) {
    const s = rand(-1.5, L + 0.5);
    const a = angle(s, 0) + rand(0, TAU);
    const rr = R * rand(1.15, 1.9);
    sp.set([Math.cos(a) * rr, yOf(s) + rand(-0.4, 0.4), Math.sin(a) * rr], i * 3);
    const c = cA.clone().lerp(cB, Math.random());
    sc.set([c.r, c.g, c.b], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const swirl = new THREE.Points(sg, new THREE.PointsMaterial({
    size: 0.08, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  swirl.frustumCulled = false;
  ch.scene.add(swirl);

  // photos ride on the outside of the strands; after an unlock they fly in and snap on
  const flying = [];
  let arrive = -1;
  function place(list, animate) {
    ch.entries = list;
    const N = list.length;
    list.forEach((e, i) => {
      const s = N > 1 ? (i * (L - 1)) / (N - 1) : (L - 1) / 2;
      const p = makePhoto(e, H);
      const to = at(s, i % 2, R);
      p.position.copy(to);
      p.rotation.y = Math.atan2(to.x, to.z);
      dna.add(p);
      ch.photos.push(p);
      if (animate) {
        const from = to.clone().multiplyScalar(rand(3, 5)).add(new THREE.Vector3(0, rand(-6, 6), 0));
        flying.push({ p, from, to, delay: i * 0.06, spin: rand(-6, 6) });
        p.position.copy(from);
      }
    });
    if (animate) arrive = ctx.time;
    ch.captions.push(caption(ch.sticky, cfg.title, cfg.subtitle, [-1, 0.2]));
    ctx.refresh();
  }

  if (lock) {
    questionCard(ctx, ch.sticky, cfg.section, lock, {
      eyebrow: `🔒 Only for ${ctx.config.name}`,
      title: cfg.title,
      wrongs: ['Bhai thoda jor laga ke soch 🤦', 'Nahi bhai… soch thoda 😤', 'Hint:-English aundi hai? 😂'],
      onOpen: (list, instant) => {
        if (!instant) {
          flash('white');
          confetti(160, { y: 0.45 });
        }
        place(list, !instant);
      },
    });
  } else {
    place(entries, false);
  }

  const top = yOf(L - 1);
  const ease = (x) => 1 - Math.pow(1 - x, 3);

  // grab and spin the DNA (mouse drag or horizontal swipe), with a little momentum
  let spin = 0;
  let spinVel = 0;
  let drag = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('.card, button, input, form')) return;
    drag = { x: e.clientX, moved: 0 };
  });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    drag.x = e.clientX;
    drag.moved += Math.abs(dx);
    spinVel = dx * 0.01;
    spin += spinVel;
  });
  const endDrag = () => {
    if (drag && drag.moved > 6) {
      ctx.suppressClick = true; // a drag is not a tap on a photo
      setTimeout(() => { ctx.suppressClick = false; }, 60);
    }
    drag = null;
  };
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);
  ch.update = (p, t) => {
    if (!drag) {
      spin += spinVel;
      spinVel *= 0.94;
    }
    dna.rotation.y = t * 0.12 + spin;
    swirl.rotation.y = -t * 0.2;
    for (const a of atoms) a.glow.material.opacity = 0.35 + 0.3 * Math.sin(t * 3 + a.ph);
    if (arrive >= 0) {
      let busy = false;
      for (const f of flying) {
        const k = clamp((t - arrive - f.delay) / 1.4, 0, 1);
        if (k < 1) busy = true;
        f.p.position.lerpVectors(f.from, f.to, ease(k));
        f.p.rotation.y = Math.atan2(f.to.x, f.to.z) + (1 - ease(k)) * f.spin;
      }
      if (!busy) arrive = -1;
    }
    const a = p * TAU * 1.1 + t * 0.05;
    const dist = R + (portrait ? 6.6 : 5.6);
    const y = lerp(-top + 0.4, top - 0.4, p);
    ctx.camera.position.set(Math.sin(a) * dist, y + 0.7 + ctx.ptr.y * 0.4, Math.cos(a) * dist);
    ctx.camera.lookAt(0, y, 0);
  };
  return ch;
}

/* ================= 5. Orbits: each friend is a planet ================= */

export function orbits(ctx, el, cfg, groups) {
  const pal = PALETTES.orbits;
  const K = groups.length;
  const ch = base(ctx, el, { height: 70 + K * 120, palette: pal });
  ch.scene.add(stars());
  const portrait = ctx.view.portrait;
  const D = 18;
  const r = portrait ? 3.2 : 5.6;
  const H = portrait ? 1.15 : 1.45;
  const tilt = 0.25;
  const hues = [0xff5fa2, 0x6ee7ff, 0xb18cff, 0xffd36e, 0x7dffb0];
  const items = [];
  const globes = [];
  groups.forEach(({ name, entries }, k) => {
    const center = new THREE.Vector3(k * D, 0, 0);
    const color = hues[k % hues.length];
    // orbit path
    const ring = [];
    for (let i = 0; i <= 200; i++) {
      const a = (i / 200) * TAU;
      ring.push(center.x + Math.cos(a) * r, -Math.sin(a) * r * Math.sin(tilt), Math.sin(a) * r * Math.cos(tilt));
    }
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
    ch.scene.add(new THREE.Line(rgeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 })));
    const own = entries.map((e, j) => {
      e._list = entries;
      const p = makePhoto(e, H);
      ch.scene.add(p);
      ch.photos.push(p);
      ch.entries.push(e);
      items.push({ p, center, a: (j / entries.length) * TAU, k });
      return p;
    });
    globes.push(photoGlobe(center, color, own));
  });

  // The friend's planet: their first photo as a glowing round face that always looks at you,
  // spinning neon gyroscope rings with light beads riding them, a crystal cage, a sparkle ring.
  function photoGlobe(center, color, own) {
    const globe = new THREE.Group();
    globe.position.copy(center);
    ch.scene.add(globe);
    const R0 = portrait ? 1.3 : 1.95;
    const col = new THREE.Color(color);

    const face = new THREE.Group();
    globe.add(face);
    const e = own[0].userData.entry;
    const asp = e.w / e.h;
    const disc = new THREE.CircleGeometry(R0, 72);
    const uv = disc.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, asp > 1 ? 0.5 + (u - 0.5) / asp : u, asp < 1 ? 0.5 + (v - 0.5) * asp : v);
    }
    face.add(new THREE.Mesh(disc, own[0].userData.mat)); // shares the photo's texture
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(R0, R0 * 1.07, 96),
      new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.3) }),
    );
    rim.position.z = 0.01;
    face.add(rim);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dotTexture(), color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    halo.scale.setScalar(R0 * 5);
    halo.position.z = -0.3;
    face.add(halo);

    const rings = [0, 1, 2].map((i) => {
      const rr = R0 * (1.32 + i * 0.16);
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(rr, 0.025, 8, 180),
        new THREE.MeshBasicMaterial({ color: i === 1 ? 0xffffff : col, transparent: true, opacity: i === 1 ? 0.55 : 0.95 }),
      );
      m.rotation.set(rand(0, TAU), rand(0, TAU), 0);
      for (const sgn of [1, -1]) {
        const bead = new THREE.Sprite(new THREE.SpriteMaterial({
          map: dotTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        bead.position.set(sgn * rr, 0, 0);
        bead.scale.setScalar(0.45);
        m.add(bead);
      }
      globe.add(m);
      return { m, sx: rand(0.2, 0.5) * (i % 2 ? -1 : 1), sy: rand(0.3, 0.7), sz: rand(0.8, 1.6) };
    });

    const cage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(R0 * 2.0, 1),
      new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.16 }),
    );
    globe.add(cage);

    const M = 900;
    const pos = new Float32Array(M * 3);
    const cols = new Float32Array(M * 3);
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < M; i++) {
      const a = rand(0, TAU);
      const rr = R0 * (2.2 + Math.pow(Math.random(), 1.5) * 0.7);
      pos.set([Math.cos(a) * rr, rand(-0.04, 0.04), Math.sin(a) * rr], i * 3);
      const c = col.clone().lerp(white, Math.random() * 0.6);
      cols.set([c.r, c.g, c.b], i * 3);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const ringPts = new THREE.Points(rg, new THREE.PointsMaterial({
      size: 0.07, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    ringPts.rotation.set(0.35, 0, 0.2);
    globe.add(ringPts);
    return { globe, face, rings, cage, ringPts, ph: rand(0, TAU) };
  }

  const cap = caption(ch.sticky, cfg.title, cfg.subtitle, [-1, 0.12]);
  const friend = caption(ch.sticky, '', '', [-1, 1.1], 'friend');
  ch.captions.push(cap, friend);
  let current = -1;
  const baseUi = ch.ui;
  ch.ui = (p) => {
    const k = Math.round(p * (K - 1));
    if (k !== current) {
      current = k;
      friend.set(`With ${groups[k].name}`);
    }
    baseUi.call(ch, p);
  };
  ch.update = (p, t, dt) => {
    let camX = 0;
    if (K > 1) {
      const tt = p * (K - 1);
      const i = Math.min(Math.floor(tt), K - 2);
      camX = (i + smooth(0.28, 0.72, tt - i)) * D;
    }
    const cam = ctx.camera;
    cam.position.set(camX + ctx.ptr.x * 0.8, (portrait ? 3.2 : 4.2) + ctx.ptr.y * 0.4, portrait ? 11 : 12.5);
    cam.lookAt(camX, -0.3, 0);
    for (const g of globes) {
      g.face.quaternion.copy(cam.quaternion);
      for (const r of g.rings) {
        r.m.rotation.x += r.sx * dt;
        r.m.rotation.y += r.sy * dt;
        r.m.rotation.z += r.sz * dt; // beads race around the ring
      }
      g.cage.rotation.set(t * 0.07, t * 0.1, 0);
      g.ringPts.rotation.y = -t * 0.25;
      g.globe.scale.setScalar(1 + Math.sin(t * 2.4 + g.ph) * 0.025);
    }
    for (const it of items) {
      const a = it.a + t * 0.18 + it.k;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      it.p.position.set(it.center.x + x, it.center.y - z * Math.sin(tilt), it.center.z + z * Math.cos(tilt));
      it.p.quaternion.copy(cam.quaternion);
    }
  };
  return ch;
}

/* ================= Letter ================= */

export function letter(ctx, el) {
  const ch = base(ctx, el, { height: 0, palette: PALETTES.letter });
  el.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'letter-wrap';
  wrap.innerHTML = '<article class="letter"><div class="letter-body"></div><button class="skip">Skip typing ›</button></article>';
  el.append(wrap);
  ch.sticky = wrap;
  const body = wrap.querySelector('.letter-body');
  const skip = wrap.querySelector('.skip');

  ch.scene.add(stars());
  const flies = fireflies({ count: 260, w: 24, h: 16, d: 14, z: -4 });
  ch.scene.add(flies);
  const bokeh = [];
  for (let i = 0; i < 26; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dotTexture(), color: [0xff5fa2, 0xffb36b, 0xb18cff][i % 3], transparent: true,
      opacity: rand(0.08, 0.22), depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    s.position.set(rand(-14, 14), rand(-9, 9), rand(-18, -8));
    s.scale.setScalar(rand(2, 6));
    s.userData.ph = rand(0, TAU);
    ch.scene.add(s);
    bokeh.push(s);
  }

  let paras = [];
  let started = false;
  let timer = null;
  fetch(ctx.config.letter)
    .then((r) => (r.ok ? r.text() : ''))
    .then((txt) => {
      paras = txt.replace(/\r/g, '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean).map((text) => {
        const p = document.createElement('p');
        if (/^[—-]/.test(text)) p.className = 'sign';
        p.innerHTML = '<span class="t"></span><span class="g"></span>';
        p.lastChild.textContent = text;
        body.append(p);
        return { p, chars: Array.from(text), n: 0 };
      });
    });

  const finish = () => {
    clearInterval(timer);
    for (const q of paras) {
      q.p.firstChild.textContent = q.chars.join('');
      q.p.lastChild.textContent = '';
    }
    skip.classList.add('hidden');
  };
  skip.onclick = finish;
  const type = () => {
    started = true;
    let pi = 0;
    timer = setInterval(() => {
      const q = paras[pi];
      if (!q) return finish();
      q.n = Math.min(q.chars.length, q.n + 2);
      q.p.firstChild.textContent = q.chars.slice(0, q.n).join('');
      q.p.lastChild.textContent = q.chars.slice(q.n).join('');
      if (q.n >= q.chars.length) pi++;
    }, 40);
  };
  new IntersectionObserver((es, obs) => {
    if (es[0].isIntersecting && !started && paras.length) {
      type();
      obs.disconnect();
    }
  }, { threshold: 0.2 }).observe(wrap.querySelector('.letter'));

  ch.update = (p, t, dt) => {
    flies.userData.update(t, dt);
    for (const s of bokeh) s.material.opacity = 0.12 + 0.08 * Math.sin(t * 0.6 + s.userData.ph);
    ctx.camera.position.set(Math.sin(t * 0.1) + ctx.ptr.x * 0.5, Math.cos(t * 0.13) * 0.5 + (0.5 - p) * 3, 10);
    ctx.camera.lookAt(0, (0.5 - p) * 3, 0);
  };
  return ch;
}

/* ================= Finale: cake, candles, fireworks ================= */

export function finale(ctx, el) {
  const ch = base(ctx, el, { height: 130, palette: PALETTES.finale });
  const { scene, sticky } = ch;
  scene.add(stars({ count: 1400 }));
  scene.environment = ctx.envMap;
  scene.environmentIntensity = 0.5;
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const sun = new THREE.DirectionalLight(0xfff1e6, 2.2);
  sun.position.set(4, 8, 6);
  scene.add(sun);
  const warm = new THREE.PointLight(0xffa64d, 14, 12);
  warm.position.set(0, 4.2, 0);
  scene.add(warm);

  const cake = new THREE.Group();
  scene.add(cake);
  const std = (color, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const cyl = (r, h, mat, y) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64), mat);
    m.position.y = y;
    cake.add(m);
    return m;
  };
  const torus = (r, y, color) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.13, 12, 80), std(color, 0.4));
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    cake.add(m);
  };
  cyl(3.0, 0.12, std(0xeeeaff, 0.3), 0.06);
  cyl(2.2, 1.3, std(0xff7eb6), 0.77);
  torus(2.2, 1.42, 0xffffff);
  torus(2.2, 0.16, 0xffffff);
  cyl(1.45, 1.0, std(0xfff0d6), 1.92);
  torus(1.45, 2.42, 0xff9ccc);
  // drips
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    const len = rand(0.25, 0.6);
    const d = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, len, 4, 8), std(0xffffff, 0.4));
    d.position.set(Math.cos(a) * 2.2, 1.42 - len / 2, Math.sin(a) * 2.2);
    cake.add(d);
  }
  // sprinkles
  const sprGeo = new THREE.BoxGeometry(0.05, 0.05, 0.16);
  const sprCols = [0xff5fa2, 0x6ee7ff, 0xffd36e, 0x7dffb0, 0xb18cff];
  for (let i = 0; i < 90; i++) {
    const a = rand(0, TAU);
    const onTop = i < 30;
    const rr = onTop ? rand(0.2, 1.2) : rand(1.55, 2.05);
    const m = new THREE.Mesh(sprGeo, std(sprCols[i % sprCols.length], 0.5));
    m.position.set(Math.cos(a) * rr, onTop ? 2.43 : 1.43, Math.sin(a) * rr);
    m.rotation.set(Math.PI / 2, rand(0, TAU), 0);
    cake.add(m);
  }
  // candles
  const flames = [];
  const n = ctx.config.candles || 5;
  const candleCols = [0x6ee7ff, 0xff5fa2, 0xffd36e, 0xb18cff, 0x7dffb0];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const x = n === 1 ? 0 : Math.cos(a) * 0.85;
    const z = n === 1 ? 0 : Math.sin(a) * 0.85;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.75, 16), std(candleCols[i % 5], 0.4));
    c.position.set(x, 2.8, z);
    cake.add(c);
    const outer = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: 0xff9a3c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const inner = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: 0xfff6d8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    outer.position.set(x, 3.38, z);
    inner.position.set(x, 3.32, z);
    cake.add(outer, inner);
    flames.push({ outer, inner, ph: rand(0, TAU) });
  }

  // UI
  const ui = document.createElement('div');
  ui.className = 'finale-ui';
  ui.innerHTML = `<p class="wish">Make a wish, ${ctx.config.name}… 🌟</p>
    <button class="btn blow">Blow the candles 🌬️</button>
    <div class="mic hidden">
      <p class="mic-say">🎤 Now blow into your mic!</p>
      <div class="meter"><i></i></div>
      <button class="tap-blow" type="button">or tap here to blow</button>
    </div>`;
  const end = document.createElement('div');
  end.className = 'finale-end hidden';
  end.innerHTML = `<h2><span class="grad">Happy Birthday, ${ctx.config.name}!</span> 🎉</h2><p>Here’s to a hundred more memories. — ${ctx.config.from}</p><button class="btn replay">Watch again ↺</button>`;
  sticky.append(ui, end);

  let blown = -1;
  let next = 0;
  const bursts = [];
  const smoke = [];
  // --- blow detection through the microphone ---
  let wind = 0; // 0..1, how hard he's blowing right now (flames react to it)
  let mic = null;
  const stopMic = () => {
    if (!mic) return;
    mic.stream.getTracks().forEach((tr) => tr.stop());
    mic.ac.close().catch(() => {});
    mic = null;
    wind = 0;
    ctx.duck?.(false);
  };
  async function listen() {
    const stream = await navigator.mediaDevices.getUserMedia({
      // noise suppression would filter out the blowing sound itself; echo cancellation keeps the music out
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    });
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const an = ac.createAnalyser();
    an.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(an);
    mic = { stream, ac };
    ctx.duck?.(true);
    const buf = new Float32Array(an.fftSize);
    const freq = new Uint8Array(an.frequencyBinCount);
    const meter = ui.querySelector('.meter i');
    const t0 = performance.now();
    let ambient = 0.02;
    let strong = 0;
    let last = t0;
    const loop = (now) => {
      if (!mic || blown >= 0) return;
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      an.getByteFrequencyData(freq);
      let low = 0;
      for (let i = 1; i < 24; i++) low += freq[i]; // blowing = loud rumble in the low frequencies
      low /= 23 * 255;
      if (now - t0 < 700) ambient = Math.max(ambient, rms); // learn how noisy the room is first
      const level = clamp((rms - ambient * 1.5) / 0.25, 0, 1) * 0.6 + clamp((low - 0.35) / 0.4, 0, 1) * 0.4;
      wind = wind * 0.7 + level * 0.3;
      meter.style.width = `${Math.round(wind * 100)}%`;
      const dt = now - last;
      last = now;
      strong = level > 0.55 && now - t0 > 700 ? strong + dt : Math.max(0, strong - dt * 2);
      if (strong > 260) blow(); // a real puff, not a click or a word
      else requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  ui.querySelector('.blow').onclick = async () => {
    if (blown >= 0 || mic) return;
    ui.querySelector('.blow').classList.add('hidden');
    ui.querySelector('.mic').classList.remove('hidden');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no mic');
      await listen();
    } catch {
      blow(); // no microphone or permission refused: just blow them out
    }
  };
  ui.querySelector('.tap-blow').onclick = () => blow();

  function blow() {
    if (blown >= 0) return;
    blown = ctx.time;
    stopMic();
    ui.classList.add('hidden');
    for (const f of flames) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: 0x9a9aa8, transparent: true, opacity: 0.5, depthWrite: false }));
      s.position.copy(f.outer.position);
      s.scale.setScalar(0.3);
      cake.add(s);
      smoke.push(s);
    }
    setTimeout(() => {
      end.classList.remove('hidden');
      confetti(260, { y: 0.3, spread: 1.3 });
    }, 900);
  }
  end.querySelector('.replay').onclick = () => scrollTo({ top: 0, behavior: 'smooth' });

  function burst() {
    const m = 150;
    const pos = new Float32Array(m * 3);
    const vel = new Float32Array(m * 3);
    // explode behind the cake, as seen from the orbiting camera
    const cam = ctx.camera.position;
    const len = Math.hypot(cam.x, cam.z) || 1;
    const bx = -cam.x / len;
    const bz = -cam.z / len;
    const back = rand(3, 8);
    const side = rand(-7, 7);
    const o = [bx * back - bz * side, rand(4, 8.5), bz * back + bx * side];
    for (let i = 0; i < m; i++) {
      const u = rand(-1, 1);
      const th = rand(0, TAU);
      const s = Math.sqrt(1 - u * u);
      const sp = rand(2.2, 4.2);
      pos.set(o, i * 3);
      vel.set([s * Math.cos(th) * sp, u * sp, s * Math.sin(th) * sp], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const color = new THREE.Color().setHSL(Math.random(), 0.9, 0.65);
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.2, map: dotTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    pts.frustumCulled = false;
    scene.add(pts);
    bursts.push({ pts, vel, age: 0, life: rand(1.6, 2.4) });
  }

  ch.update = (p, t, dt) => {
    const portrait = ctx.view.portrait;
    const a = t * 0.15;
    const dist = portrait ? 14 : 8.2;
    ctx.camera.position.set(Math.sin(a) * dist, 4.6 + ctx.ptr.y * 0.5, Math.cos(a) * dist);
    ctx.camera.lookAt(0, portrait ? 1.2 : 0.9, 0); // aim low so the cake sits above the wish text

    const out = blown < 0 ? 1 : clamp(1 - (t - blown) / 0.5, 0, 1);
    for (const f of flames) {
      const gust = wind * (0.6 + 0.4 * Math.sin(t * 40 + f.ph)); // breath makes the flames bend and shrink
      const fl = (1 + Math.sin(t * 22 + f.ph) * (0.08 + gust * 0.3) + Math.sin(t * 13 + f.ph) * 0.05) * (1 - gust * 0.45);
      f.outer.material.rotation = -gust * 0.9;
      f.inner.material.rotation = -gust * 0.9;
      f.outer.scale.set(0.38 * out, 0.62 * fl * out, 1);
      f.inner.scale.set(0.16 * out, 0.3 * fl * out, 1);
      f.outer.visible = f.inner.visible = out > 0.01;
    }
    warm.intensity = 14 * out * (1 + Math.sin(t * 17) * 0.06);
    for (const s of smoke) {
      s.position.y += dt * 0.6;
      s.scale.multiplyScalar(1 + dt * 0.9);
      s.material.opacity = Math.max(0, s.material.opacity - dt * 0.25);
    }

    if (blown >= 0 && t - blown > 0.8) {
      next -= dt;
      if (next <= 0) {
        burst();
        next = t - blown < 8 ? rand(0.2, 0.55) : rand(0.8, 1.6);
      }
    }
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
  };
  return ch;
}
