import * as THREE from 'three';
import { FontLoader, Font } from 'three/addons/loaders/FontLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CONFIG } from './config.js';
import { tunnel, carousel, helix, orbits, letter, finale } from './scenes.js';
import { hero } from './hero.js';
import { chaos, vault } from './locked.js';
import { initLightbox, openLightbox } from './photos.js';
import { confetti, flash, clamp, shared } from './fx.js';
import { sha256Hex } from './crypto.js';

const FONT_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json';
// Opening-scene fonts (free Google fonts): chrome name + neon script sign
const CHROME_FONT = 'https://cdn.jsdelivr.net/npm/@fontsource/audiowide@5.1.0/files/audiowide-latin-400-normal.woff';
const NEON_FONT = 'https://cdn.jsdelivr.net/npm/@fontsource/yellowtail@5.1.0/files/yellowtail-latin-400-normal.woff';
const loadTTF = (url) => new TTFLoader().loadAsync(url).then((json) => new Font(json)).catch(() => null);

const $ = (s) => document.querySelector(s);
const preview = new URLSearchParams(location.search).has('preview');
history.scrollRestoration = 'manual';
scrollTo(0, 0);

/* ---------- renderer ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, powerPreference: 'high-performance' });
} catch {
  $('#intro .status').textContent = 'Your browser can’t show 3D. Try opening this in Chrome or Safari.';
  throw new Error('WebGL unavailable');
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 250);

const ctx = {
  config: CONFIG,
  renderer,
  camera,
  view: {},
  ptr: new THREE.Vector2(),
  started: null,
  time: 0,
  // distance at which a width × height box fills the screen
  fit(w, h) {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return Math.max(w / 2 / (t * camera.aspect), h / 2 / t);
  },
  refresh: () => manageTextures(true),
};

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  Object.assign(ctx.view, { w, h, aspect: w / h, portrait: w / h < 0.9 });
  shared.res.value.set(w, h);
}
resize();
addEventListener('resize', resize);

const pointer = new THREE.Vector2();
addEventListener('pointermove', (e) => pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));

/* ---------- build the story ---------- */
let chapters = [];
let active = 0;

function plan(manifest) {
  const pub = manifest.sections || {};
  const locked = manifest.locked || {};
  const used = new Set();
  const out = [];
  for (const c of CONFIG.chapters) {
    if (c.decoys) used.add(c.decoys);
    if (c.sections) {
      const groups = c.sections
        .map((s, i) => ({ name: c.names?.[i] || s, entries: pub[s] }))
        .filter((g) => g.entries?.length);
      c.sections.forEach((s) => used.add(s));
      if (groups.length) out.push({ ...c, groups });
    } else if (c.section) {
      used.add(c.section);
      if (pub[c.section]?.length) out.push({ ...c, entries: pub[c.section] });
      else if (locked[c.section]) out.push({ ...c, lock: locked[c.section] });
    } else out.push(c);
  }
  // any new photo folder gets its own carousel, placed before the locked sections
  const extras = Object.keys(pub)
    .filter((k) => !used.has(k))
    .map((k) => ({ type: 'carousel', section: k, title: k[0].toUpperCase() + k.slice(1), entries: pub[k] }));
  const at = out.findIndex((c) => c.lock || c.type === 'letter');
  out.splice(at < 0 ? out.length : at, 0, ...extras);
  for (const k of Object.keys(locked)) {
    if (!used.has(k)) console.warn(`Locked folder "${k}" has no chapter in config.js`);
  }
  return out;
}

function build(cfg, el, manifest) {
  const pool = manifest.sections.solo || Object.values(manifest.sections)[0] || [];
  switch (cfg.type) {
    case 'hero': return hero(ctx, el);
    case 'tunnel': return tunnel(ctx, el, cfg, cfg.entries);
    case 'carousel': return carousel(ctx, el, cfg, cfg.entries);
    case 'helix': return helix(ctx, el, cfg, cfg.entries, cfg.lock);
    case 'orbits': return orbits(ctx, el, cfg, cfg.groups);
    case 'chaos':
      return cfg.lock
        ? chaos(ctx, el, cfg, cfg.section, cfg.lock, pool, manifest.sections[cfg.decoys] || [])
        : carousel(ctx, el, cfg, cfg.entries);
    case 'vault': return cfg.lock ? vault(ctx, el, cfg, cfg.section, cfg.lock) : carousel(ctx, el, cfg, cfg.entries);
    case 'letter': return letter(ctx, el);
    case 'finale': return finale(ctx, el);
    default: return carousel(ctx, el, cfg, cfg.entries);
  }
}

// Only keep textures in GPU memory for chapters near the one on screen.
function manageTextures(force) {
  chapters.forEach((ch, i) => {
    const d = Math.abs(i - active);
    if (d <= 1) ch.load();
    else if (d >= 3 && !force) ch.unload();
  });
}

function measure() {
  const vh = innerHeight;
  let now = active;
  for (const [i, ch] of chapters.entries()) {
    const r = ch.el.getBoundingClientRect();
    const span = r.height - vh;
    ch.progress = span > 0 ? clamp(-r.top / span, 0, 1) : clamp((vh - r.top) / (vh + r.height), 0, 1);
    if (r.top <= vh / 2 && r.bottom > vh / 2) now = i;
    if (r.bottom > -vh && r.top < vh * 2) ch.ui(ch.progress);
  }
  if (now !== active) {
    const prev = chapters[active];
    const forward = now === active + 1;
    active = now;
    if (forward && prev.exitImage) warp(prev.exitImage);
    else flash();
    manageTextures();
  }
  const max = document.documentElement.scrollHeight - vh;
  $('#progress').style.width = `${max > 0 ? (scrollY / max) * 100 : 0}%`;
}

// "Dive into the photo": the full-screen photo zooms past the camera into the next section.
function warp(src) {
  const w = $('#warp');
  w.style.backgroundImage = `url("${src}")`;
  w.className = '';
  void w.offsetWidth;
  w.className = 'go';
}

/* ---------- photo taps ---------- */
const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => new THREE.Vector3(x, y, 0));
function screenRect(mesh) {
  if (!mesh.visible || !mesh.parent?.visible) return null;
  let l = Infinity;
  let t = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  for (const c of corners) {
    const v = c.clone().applyMatrix4(mesh.matrixWorld).project(camera);
    if (v.z > 1) return null;
    const x = ((v.x + 1) / 2) * innerWidth;
    const y = ((1 - v.y) / 2) * innerHeight;
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  return { left: l, top: t, width: r - l, height: b - t };
}

const ray = new THREE.Raycaster();
addEventListener('click', (e) => {
  if (e.target.closest('button, input, a, form, .card, #lightbox, #intro, .letter, .finale-end')) return;
  if (ctx.suppressClick) return; // the pointer was dragging (e.g. spinning the DNA)
  const ch = chapters[active];
  const meshes = ch?.pickables();
  if (!meshes?.length) return;
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  const hit = ray.intersectObjects(meshes, false).find((h) => h.object.material.opacity > 0.3);
  if (!hit) return;
  const mesh = hit.object;
  const entry = mesh.userData.entry;
  const list = entry._list || ch.entries;
  openLightbox(list, list.indexOf(entry), () => screenRect(mesh));
});

/* ---------- music ---------- */
// Songs come from the manifest (every audio file in site/song/), played in order and looped.
let audio = null;
const musicBtn = $('#music');
const VOLUME = 0.6;
function setupMusic(tracks) {
  if (!tracks.length) return;
  let i = 0;
  audio = new Audio(encodeURI(tracks[0]));
  audio.preload = 'auto';
  audio.volume = VOLUME;
  audio.loop = tracks.length === 1;
  audio.addEventListener('ended', () => {
    i = (i + 1) % tracks.length;
    audio.src = encodeURI(tracks[i]);
    audio.play().catch(() => {});
  });
  audio.addEventListener('error', () => {
    if (!audio.played.length) musicBtn.classList.add('hidden'); // file missing / unsupported
  });
  musicBtn.classList.remove('hidden');
}
// quieter music while the microphone listens for the candle blow
ctx.duck = (on) => {
  if (audio) audio.volume = on ? VOLUME * 0.15 : VOLUME;
};
function startMusic() {
  if (!audio) return;
  audio.volume = 0;
  audio.play().catch(() => {});
  const t0 = performance.now();
  const fade = () => {
    const k = Math.min(1, (performance.now() - t0) / 2500);
    audio.volume = VOLUME * k;
    if (k < 1) requestAnimationFrame(fade);
  };
  requestAnimationFrame(fade);
}
musicBtn.onclick = () => {
  if (!audio) return;
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
};
const syncMusic = () => musicBtn.classList.toggle('off', !audio || audio.paused);

/* ---------- intro / countdown ---------- */
// Owner's kill switch for the countdown: tap the 🎁 five times, tap the bottom-right corner,
// or press Ctrl+Shift+U, then enter the PIN. Only its SHA-256 hash is stored here.
const OWNER_PIN_HASH = 'cae13c995f0f70011fb4daf6c5995e047ba5b45f5ebc592a15bc99d2b9798350';
const OWNER_KEY = 'bday-owner';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* blocked */ } },
};
if (new URLSearchParams(location.search).has('lock')) store.del(OWNER_KEY); // ?lock = see what Sadhan sees

function intro(ready) {
  $('#intro h1').textContent = CONFIG.name;
  const target = new Date(CONFIG.birthday).getTime();
  const openBtn = $('#open');
  let bypass = preview || store.get(OWNER_KEY) === OWNER_PIN_HASH;
  const cd = $('#countdown');
  const pad = (v) => String(v).padStart(2, '0');
  const tick = () => {
    const left = target - Date.now();
    if (bypass || left <= 0) {
      cd.classList.add('hidden');
      openBtn.classList.remove('hidden');
      return true;
    }
    cd.classList.remove('hidden');
    const s = Math.floor(left / 1000);
    $('#cd-d').textContent = pad(Math.floor(s / 86400));
    $('#cd-h').textContent = pad(Math.floor((s % 86400) / 3600));
    $('#cd-m').textContent = pad(Math.floor((s % 3600) / 60));
    $('#cd-s').textContent = pad(s % 60);
    return false;
  };
  if (!tick()) {
    const iv = setInterval(() => tick() && clearInterval(iv), 1000);
  }

  // --- secret PIN box ---
  const pinForm = $('#pin');
  const pinInput = pinForm.querySelector('input');
  const showPin = () => {
    if (bypass || !$('#open').classList.contains('hidden')) return;
    pinForm.classList.remove('hidden');
    pinInput.focus();
  };
  let taps = [];
  $('#intro .gift').addEventListener('click', () => {
    const now = Date.now();
    taps = taps.filter((t) => now - t < 3000).concat(now);
    if (taps.length >= 5) {
      taps = [];
      showPin();
    }
  });
  $('#secret').addEventListener('click', showPin);
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      showPin();
    }
  });
  pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = (await sha256Hex(pinInput.value.trim())) === OWNER_PIN_HASH;
    pinInput.value = '';
    if (!ok) {
      pinForm.classList.remove('shake');
      void pinForm.offsetWidth;
      pinForm.classList.add('shake');
      return;
    }
    bypass = true;
    store.set(OWNER_KEY, OWNER_PIN_HASH); // remember this device
    pinForm.classList.add('hidden');
    tick();
  });
  ready.then(() => {
    $('#intro .status').textContent = '';
    openBtn.disabled = false;
  });
  openBtn.onclick = () => {
    $('#intro').classList.add('gone');
    document.documentElement.classList.remove('locked');
    ctx.started = ctx.time;
    startMusic();
    setTimeout(() => confetti(140, { y: 0.55 }), 2600);
  };
}

/* ---------- boot ---------- */
async function boot() {
  initLightbox();
  const fonts = Promise.all([
    document.fonts.load('800 100px Poppins'),
    document.fonts.load('700 72px Poppins'),
  ]).catch(() => {});
  await Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]);
  const [manifest, font, chromeFont, neonFont] = await Promise.all([
    fetch('photos/manifest.json').then((r) => r.json()),
    new FontLoader().loadAsync(FONT_URL).catch(() => null),
    loadTTF(CHROME_FONT),
    loadTTF(NEON_FONT),
  ]);
  ctx.font = font;
  setupMusic(manifest.music || []);
  ctx.fonts = { chrome: chromeFont || font, neon: neonFont, plain: font };
  const pmrem = new THREE.PMREMGenerator(renderer);
  ctx.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  for (const list of Object.values(manifest.sections)) {
    for (const e of list) e.full = async () => e.src;
  }
  const story = $('#story');
  chapters = plan(manifest).map((cfg) => {
    const el = document.createElement('section');
    el.className = `chapter ch-${cfg.type}`;
    story.append(el);
    return build(cfg, el, manifest);
  });
  manageTextures();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    ctx.time += dt;
    ctx.ptr.lerp(pointer, Math.min(1, dt * 3));
    shared.time.value = ctx.time;
    shared.ptr.value.copy(ctx.ptr);
    measure();
    const ch = chapters[active];
    if (camera.fov !== 60) {
      camera.fov = 60; // chapters may change it (the opening warp does)
      camera.updateProjectionMatrix();
    }
    try {
      ch.update(ch.progress, ctx.time, dt);
      if (ch.render) ch.render();
      else renderer.render(ch.scene, camera);
    } catch (err) {
      // never let one section's bug freeze the whole site
      if (!ch.failed) console.error(err);
      ch.failed = true;
    }
    syncMusic();
  });
}

const ready = boot().catch((err) => {
  console.error(err);
  $('#intro .status').textContent = 'Something went wrong loading the photos. Try refreshing.';
  throw err;
});
intro(ready);
