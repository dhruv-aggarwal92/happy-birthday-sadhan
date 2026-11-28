// Opening scene: hyperspace warp → retro neon stage. Chrome "SADHAN" slams onto a
// mirror floor, a neon "HAPPY BIRTHDAY" sign flickers on, fireworks behind, bloom glow.
import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { base, caption, PALETTES, heroParticles } from './scenes.js';
import { TAU, clamp, lerp, rand, smooth, stars, dotTexture, fireworks } from './fx.js';

const easeOutBounce = (x) => {
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);

const gridVert = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const gridFrag = /* glsl */ `
uniform float uOffset;
uniform vec3 uColor;
varying vec3 vW;
void main() {
  vec2 g = vec2(vW.x, vW.z + uOffset) / 2.0;
  vec2 w = max(fwidth(g), vec2(1e-4));
  vec2 d = abs(fract(g - 0.5) - 0.5) / w;
  float line = 1.0 - min(min(d.x, d.y), 1.0);
  float fade = smoothstep(95.0, 6.0, length(vW.xz));
  gl_FragColor = vec4(uColor * line * fade * 2.2, 1.0);
}`;
const sunVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const sunFrag = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  if (length(p) > 1.0) discard;
  float y = vUv.y;
  if (y < 0.55 && fract(y * 15.0 + uTime * 0.25) < (0.55 - y) * 1.7) discard;
  vec3 col = mix(vec3(1.0, 0.06, 0.38), vec3(1.0, 0.62, 0.08), smoothstep(0.1, 0.95, y));
  gl_FragColor = vec4(col * 0.75, 1.0);
}`;

// What the chrome reflects: a dusk sky with a pink horizon and a few neon light strips.
function synthEnv(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP;
        void main() {
          float h = normalize(vP).y;
          vec3 top = vec3(0.04, 0.02, 0.14), hor = vec3(0.9, 0.2, 0.45), bot = vec3(0.03, 0.0, 0.06);
          vec3 c = h > 0.0 ? mix(hor, top, pow(h, 0.45)) : mix(hor * 0.5, bot, pow(-h, 0.35));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  ));
  for (const [c, x, y, z, k] of [['#ff2f92', -20, 8, 12, 3], ['#22d6ff', 20, 8, 12, 3], ['#ffa040', 0, 4, -30, 2.5], ['#ffffff', 0, 30, 0, 1.2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return tex;
}

export function hero(ctx, el) {
  if (!ctx.font) return heroParticles(ctx, el); // font failed to load
  const ch = base(ctx, el, { height: 280, palette: PALETTES.hero, linear: true });
  const { scene } = ch;
  scene.environment = synthEnv(ctx.renderer);
  scene.add(stars({ count: 1400, radius: 160, size: 0.5 }));
  const portrait = ctx.view.portrait;
  const name = ctx.config.name.toUpperCase();
  const font = ctx.fonts?.chrome || ctx.font; // chrome name
  const neonFont = ctx.fonts?.neon || ctx.font; // neon sign
  const script = !!ctx.fonts?.neon; // script font: mixed case, letters joined
  const metrics = (f, track) => {
    const res = f.data.resolution;
    const adv = (c, size) => ((f.data.glyphs[c]?.ha ?? res * 0.6) * size) / res + size * track;
    return { adv, lineW: (text, size) => [...text].reduce((s, c) => s + adv(c, size), 0) - size * track };
  };
  const { adv, lineW } = metrics(font, 0.07);
  const NM = metrics(neonFont, script ? 0 : 0.07);

  /* ---------- lights ---------- */
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));
  for (const [c, x, y, z, i] of [[0xff3d9a, -9, 6, 6, 10], [0x2fd2ff, 9, 6, 6, 10], [0xffa040, 0, 8, -10, 14]]) {
    const l = new THREE.PointLight(c, i, 40);
    l.position.set(x, y, z);
    scene.add(l);
  }

  /* ---------- chrome name standing on the floor ---------- */
  const S = portrait ? 1.45 : 2.6;
  const nameW = lineW(name, S);
  const stops = ['#ff5fa2', '#ffd36e', '#6ee7ff'].map((c) => new THREE.Color(c));
  const chrome = [];
  let capH = 0;
  let x = -nameW / 2;
  for (const c of name) {
    const a = adv(c, S);
    if (c !== ' ') {
      const geo = new TextGeometry(c, {
        font, size: S, depth: S * 0.36, curveSegments: 10,
        bevelEnabled: true, bevelThickness: S * 0.05, bevelSize: S * 0.03, bevelSegments: 5,
      });
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const ox = (bb.min.x + bb.max.x) / 2;
      geo.translate(-ox, -bb.min.y, -(bb.min.z + bb.max.z) / 2); // pivot: bottom centre
      capH = Math.max(capH, bb.max.y - bb.min.y);
      const k = clamp((x + ox) / nameW + 0.5, 0, 1) * 2;
      const seg = Math.min(1, Math.floor(k));
      const tint = stops[seg].clone().lerp(stops[seg + 1], k - seg);
      const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
        color: tint,
        emissive: tint.clone().multiplyScalar(0.16),
        metalness: 0.75, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06,
        iridescence: 0.45, iridescenceIOR: 1.6, envMapIntensity: 2.6,
      }));
      m.userData = { i: chrome.length, home: x + ox, landed: false, spin: rand(-3, 3) };
      m.position.set(x + ox, 40, 0);
      scene.add(m);
      chrome.push(m);
    }
    x += a;
  }

  /* ---------- neon sign ---------- */
  const neonLines = script
    ? (portrait ? [['Happy', 1.3], ['Birthday', 1.3]] : [['Happy Birthday', 1.75]])
    : (portrait ? [['HAPPY', 0.82], ['BIRTHDAY', 0.82]] : [['HAPPY BIRTHDAY', 1.05]]);
  const lead = script ? 1.25 : 1.35; // line spacing
  const tube = script ? 0.03 : 0.045; // tube thickness (relative to size)
  const neonCols = [new THREE.Color('#ff2f92'), new THREE.Color('#22d6ff')];
  const neon = [];
  let baseline = capH + (script ? 0.45 + neonLines[0][1] * 0.4 : 0.75) + (neonLines.length - 1) * neonLines[0][1] * lead;
  const neonTop = baseline + neonLines[0][1] * 0.8;
  let word = 0;
  for (const [text, size] of neonLines) {
    let nx = -NM.lineW(text, size) / 2;
    for (const c of text) {
      if (c === ' ') {
        word++;
        nx += NM.adv(c, size);
        continue;
      }
      const on = neonCols[word % 2].clone().multiplyScalar((word % 2 ? 3.2 : 4.6) * (script ? 0.6 : 1)); // pink needs more push to glow like cyan
      const off = neonCols[word % 2].clone().multiplyScalar(0.06);
      const mat = new THREE.MeshBasicMaterial({ color: off.clone(), toneMapped: false });
      const g = new THREE.Group();
      for (const shape of neonFont.generateShapes(c, size)) {
        for (const path of [shape, ...shape.holes]) {
          const n = Math.max(24, Math.ceil(path.getLength() / (size * 0.035)));
          const pts = path.getSpacedPoints(n).map((p) => new THREE.Vector3(p.x, p.y, 0));
          if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-3) pts.pop();
          const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.2);
          g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 2, size * tube, 6, true), mat));
        }
      }
      g.position.set(nx, baseline, 0.2);
      scene.add(g);
      neon.push({ mat, on, off, i: neon.length });
      nx += NM.adv(c, size);
    }
    word++;
    baseline -= size * lead;
  }
  // tubes that hold the sign up
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x333344, metalness: 0.9, roughness: 0.3 });
  for (const sx of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 30, 8), poleMat);
    pole.position.set(sx * NM.lineW(neonLines[0][0], neonLines[0][1]) * 0.42, neonTop + 15, 0.1);
    scene.add(pole);
  }

  /* ---------- mirror floor + neon grid ---------- */
  const pr = Math.min(devicePixelRatio, 1.5);
  const mirror = new Reflector(new THREE.PlaneGeometry(400, 400), {
    clipBias: 0.003,
    textureWidth: Math.round(innerWidth * pr * 0.5),
    textureHeight: Math.round(innerHeight * pr * 0.5),
    color: 0x3a3a4c,
  });
  mirror.rotation.x = -Math.PI / 2;
  scene.add(mirror);
  const gridMat = new THREE.ShaderMaterial({
    uniforms: { uOffset: { value: 0 }, uColor: { value: new THREE.Color('#ff2fa8') } },
    vertexShader: gridVert,
    fragmentShader: gridFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), gridMat);
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = 0.01;
  scene.add(grid);

  /* ---------- sunset sun + wireframe mountains ---------- */
  const sunMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: sunVert, fragmentShader: sunFrag });
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), sunMat);
  sun.position.set(0, portrait ? 30 : 9, -110);
  scene.add(sun);
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dotTexture(), color: new THREE.Color('#ff3d7a'), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sunGlow.scale.set(150, 110, 1);
  sunGlow.position.set(0, portrait ? 30 : 9, -115);
  scene.add(sunGlow);
  const mountainMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#9b4dff').multiplyScalar(1.4), wireframe: true, transparent: true, opacity: 0.55, toneMapped: false,
  });
  for (const side of [-1, 1]) {
    const off = side * (12 + 55);
    const mGeo = new THREE.PlaneGeometry(110, 50, 40, 18);
    const mp = mGeo.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const wx = mp.getX(i) + off;
      const my = mp.getY(i);
      const rise = Math.min(1, Math.max(0, Math.abs(wx) - 12) * 0.1);
      const ridge = Math.abs(Math.sin(wx * 0.21) * 5 + Math.sin(wx * 0.53 + my * 0.3) * 2.5) + 1;
      const edge = smooth(-25, -8, my) * smooth(25, 8, my); // flatten front/back edges
      mp.setZ(i, rise * ridge * edge * (1 + Math.abs(wx) * 0.012) * rand(0.85, 1.15));
    }
    const mountains = new THREE.Mesh(mGeo, mountainMat);
    mountains.rotation.x = -Math.PI / 2;
    mountains.position.set(off, 0, -70);
    scene.add(mountains);
  }

  /* ---------- hyperspace streaks ---------- */
  const SN = 600;
  const sp = new Float32Array(SN * 6);
  const seeds = [];
  for (let i = 0; i < SN; i++) {
    const a = rand(0, TAU);
    const r = rand(2.5, 45);
    seeds.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: rand(-320, 0) });
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const streakMat = new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 2.0, 3.0), transparent: true, opacity: 0, toneMapped: false });
  const streaks = new THREE.LineSegments(sg, streakMat);
  streaks.frustumCulled = false;
  scene.add(streaks);

  /* ---------- shockwaves + fireworks ---------- */
  const waves = [];
  const ringGeo = new THREE.RingGeometry(0.85, 1, 72);
  function shockwave(wx) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff4fb8').multiplyScalar(3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(wx, 0.04, 0);
    scene.add(m);
    waves.push({ m, age: 0 });
  }
  const fw = fireworks(scene);
  let nextFw = 0;
  let shake = 0;

  /* ---------- post-processing (bloom) ---------- */
  const composer = new EffectComposer(ctx.renderer);
  composer.setPixelRatio(pr);
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, ctx.camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.75, 0.45, 0.85));
  composer.addPass(new OutputPass());
  addEventListener('resize', () => composer.setSize(innerWidth, innerHeight));
  ch.render = () => composer.render();

  /* ---------- UI ---------- */
  const hint = document.createElement('div');
  hint.className = 'scroll-hint hide';
  hint.innerHTML = '<span>Scroll</span><i></i>';
  ch.sticky.append(hint);
  ch.captions.push(caption(ch.sticky, 'Let’s rewind a little…', 'Some of the best moments, all in one place.', [0.42, 0.97]));
  const since = () => (ctx.started == null ? -1 : ctx.time - ctx.started);
  const baseUi = ch.ui;
  ch.ui = (p) => {
    baseUi.call(ch, p);
    hint.classList.toggle('hide', !(since() > 4.5 && p < 0.04));
  };

  /* ---------- animation ---------- */
  const W = Math.max(nameW, NM.lineW(neonLines[0][0], neonLines[0][1]));
  const H = neonTop;
  ch.update = (p, t, dt) => {
    const s = since();
    const cam = ctx.camera;
    const baseZ = portrait ? ctx.fit(W * 1.06, H * 1.5) : ctx.fit(W * 1.3, H * 1.7);
    const warp = s < 0 ? 0 : easeOutCubic(clamp(s / 1.9, 0, 1));

    // hyperspace: streaks rush past while the camera arrives
    const speed = s < 0 ? 0 : 260 * (1 - smooth(1.0, 1.9, s));
    streakMat.opacity = s < 0 ? 0 : 1 - smooth(1.2, 2.0, s);
    for (let i = 0; i < SN; i++) {
      const q = seeds[i];
      q.z += speed * dt;
      if (q.z > 8) q.z -= 328;
      const len = 0.6 + speed * 0.06;
      sp.set([q.x, q.y + 2, q.z, q.x, q.y + 2, q.z - len], i * 6);
    }
    sg.attributes.position.needsUpdate = true;

    // chrome letters fall and bounce onto the stage
    for (const m of chrome) {
      const u = m.userData;
      const k = s < 0 ? 0 : clamp((s - 1.55 - u.i * 0.13) / 0.85, 0, 1);
      m.position.set(u.home, 40 * (1 - easeOutBounce(k)), 0);
      m.rotation.set(0, (1 - k) * u.spin + Math.sin(t * 0.8 + u.i) * 0.12 * k, 0);
      if (!u.landed && k > 0.36) {
        u.landed = true;
        shockwave(u.home);
        shake = Math.min(0.5, shake + 0.28);
      }
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.age += dt;
      w.m.scale.setScalar(1 + w.age * 16);
      w.m.material.opacity = Math.max(0, 1 - w.age / 1.1);
      if (w.age > 1.1) {
        scene.remove(w.m);
        w.m.material.dispose();
        waves.splice(i, 1);
      }
    }

    // neon sign powers on letter by letter, with the odd buzz-flicker afterwards
    for (const n of neon) {
      const t0 = 2.9 + n.i * 0.085;
      let lit;
      if (s < t0) lit = false;
      else if (s < t0 + 0.5) lit = Math.sin((s - t0) * 90 + n.i * 7) > -0.2;
      else lit = Math.sin(t * 3.1 + n.i * 12.9) * Math.sin(t * 7.3 + n.i * 3.1) < 0.985;
      n.mat.color.copy(lit ? n.on : n.off);
    }

    // fireworks once the show has started
    if (s > 3.2) {
      nextFw -= dt;
      if (nextFw <= 0) {
        fw.spawn([rand(-28, 28), rand(9, 20), rand(-70, -35)], { count: 170, speed: [5, 9], size: 0.55, boost: 2.2 });
        nextFw = rand(0.5, 1.3);
      }
    }
    fw.update(dt);

    gridMat.uniforms.uOffset.value -= dt * (3 + p * 40);
    sunMat.uniforms.uTime.value = t;

    // camera: warp in, then scrolling drives you over the stage toward the sunset
    shake *= Math.exp(-dt * 5);
    const drive = smooth(0, 1, p);
    const free = 1 - drive;
    const camZ = baseZ + (1 - warp) * 90 - drive * 70;
    const camY = lerp(H * 0.62, H + 4, smooth(0, 0.5, p));
    cam.position.set(
      ctx.ptr.x * 1.2 * free + rand(-1, 1) * shake,
      camY + ctx.ptr.y * 0.5 * free + rand(-1, 1) * shake,
      camZ,
    );
    cam.lookAt(0, lerp(H * 0.42, 7, drive), camZ - lerp(baseZ, 30, drive));
    const fov = lerp(105, 60, warp);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  };
  return ch;
}
