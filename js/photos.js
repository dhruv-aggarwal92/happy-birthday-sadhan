import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const plane = new THREE.PlaneGeometry(1, 1);
const PLACEHOLDER = 0x1c1533;

// A photo with a thin white frame. Texture is loaded later with loadPhoto().
export function makePhoto(entry, height, { frame = 0.05, frameColor = 0xffffff, hi = false } = {}) {
  const w = (height * entry.w) / entry.h;
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: PLACEHOLDER, transparent: true });
  const mesh = new THREE.Mesh(plane, mat);
  mesh.scale.set(w, height, 1);
  mesh.renderOrder = 2;
  mesh.userData.entry = entry;
  let fmat = null;
  if (frame) {
    fmat = new THREE.MeshBasicMaterial({ color: frameColor, transparent: true });
    const f = new THREE.Mesh(plane, fmat);
    f.scale.set(w + frame * 2, height + frame * 2, 1);
    f.position.z = -0.01;
    f.renderOrder = 1;
    g.add(f);
  }
  g.add(mesh);
  // hi = use the full-size image as texture (for a photo that fills the screen)
  g.userData = { entry, mesh, mat, fmat, w, h: height, token: 0, tex: null, pending: false, hi };
  return g;
}

export function setOpacity(p, o) {
  const u = p.userData;
  u.mat.opacity = o;
  if (u.fmat) u.fmat.opacity = o;
  p.visible = o > 0.01;
}

export function loadPhoto(p) {
  const u = p.userData;
  if (u.tex || u.pending) return;
  u.pending = true;
  const token = ++u.token;
  loader.load(
    u.hi && typeof u.entry.src === 'string' && !u.entry.src.endsWith('.bin') ? u.entry.src : u.entry.thumb,
    (tex) => {
      if (token !== u.token) return tex.dispose();
      u.pending = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      u.tex = tex;
      u.mat.map = tex;
      u.mat.color.set(0xffffff);
      u.mat.needsUpdate = true;
    },
    undefined,
    () => { u.pending = false; },
  );
}

export function unloadPhoto(p) {
  const u = p.userData;
  u.token++;
  u.pending = false;
  if (!u.tex) return;
  u.mat.map = null;
  u.mat.color.set(PLACEHOLDER);
  u.mat.needsUpdate = true;
  u.tex.dispose();
  u.tex = null;
}

/* ---------- Lightbox (photo flies out of the 3D scene and back) ---------- */
let list = [];
let idx = 0;
let openedIdx = -1;
let origin = null; // () => screen rect of the 3D photo, or null
let bgAnim = null;
let closing = false;
const $ = (s) => document.querySelector(s);
const BG_ON = 'rgba(5,3,15,0.94)';
const BG_OFF = 'rgba(5,3,15,0)';

function fitRect(e) {
  const maxW = innerWidth * 0.92;
  const maxH = innerHeight * 0.84;
  const a = e.w / e.h;
  let w = maxW;
  let h = w / a;
  if (h > maxH) {
    h = maxH;
    w = h * a;
  }
  return { w, h };
}

// transform that makes the centred lightbox image sit exactly over rect r
function toRect(img, r) {
  const f = img.getBoundingClientRect();
  const dx = r.left + r.width / 2 - (f.left + f.width / 2);
  const dy = r.top + r.height / 2 - (f.top + f.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${r.width / f.width}, ${r.height / f.height})`;
}

function validRect(r) {
  return r && r.width > 4 && r.height > 4 && r.left < innerWidth && r.top < innerHeight && r.left + r.width > 0 && r.top + r.height > 0;
}

export function initLightbox() {
  const lb = $('#lightbox');
  $('#lb-close').onclick = closeLightbox;
  $('#lb-prev').onclick = () => go(-1);
  $('#lb-next').onclick = () => go(1);
  lb.addEventListener('click', (e) => { if (e.target === lb) closeLightbox(); });
  addEventListener('keydown', (e) => {
    if (lb.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });
  let sx = null;
  lb.addEventListener('pointerdown', (e) => { sx = e.clientX; });
  lb.addEventListener('pointerup', (e) => {
    if (sx !== null && Math.abs(e.clientX - sx) > 50) go(e.clientX < sx ? 1 : -1);
    sx = null;
  });
}

export function openLightbox(entries, i, getRect) {
  list = entries;
  idx = Math.max(0, i);
  openedIdx = idx;
  origin = getRect || null;
  closing = false;
  const lb = $('#lightbox');
  bgAnim?.cancel();
  lb.classList.remove('hidden', 'closing');
  bgAnim = lb.animate([{ backgroundColor: BG_OFF }, { backgroundColor: BG_ON }], { duration: 500, easing: 'ease-out' });
  show('open');
}

function closeLightbox() {
  if (closing) return;
  closing = true;
  const lb = $('#lightbox');
  const img = $('#lb-img');
  lb.classList.add('closing');
  const r = idx === openedIdx && origin ? origin() : null;
  const anim = validRect(r)
    ? img.animate([{ transform: 'none', opacity: 1 }, { transform: toRect(img, r), opacity: 0.85, borderRadius: '2px' }], { duration: 480, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' })
    : img.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(0.8) rotate(-4deg)', opacity: 0 }], { duration: 320, easing: 'ease-in', fill: 'forwards' });
  bgAnim?.cancel();
  bgAnim = lb.animate([{ backgroundColor: BG_ON }, { backgroundColor: BG_OFF }], { duration: anim.effect.getTiming().duration, fill: 'forwards' });
  anim.onfinish = () => {
    lb.classList.add('hidden');
    anim.cancel();
  };
}

function go(d) {
  idx = (idx + d + list.length) % list.length;
  show(d);
}

async function show(mode) {
  const e = list[idx];
  // A fresh <img> every time: reusing one keeps showing the previous photo until the new one loads.
  const img = $('#lb-img').cloneNode(false);
  img.removeAttribute('src');
  const { w, h } = fitRect(e);
  img.style.width = `${w}px`;
  img.style.height = `${h}px`;
  img.src = e.thumb; // already in the browser cache from the 3D scene
  img.style.opacity = '0';
  $('#lb-img').replaceWith(img);
  $('#lb-count').textContent = `${idx + 1} / ${list.length}`;
  const r = mode === 'open' && origin ? origin() : null; // measure before awaiting: the 3D photo keeps moving
  try {
    await img.decode();
  } catch { /* show anyway */ }
  if (list[idx] !== e) return; // user already moved on
  img.style.opacity = '';
  if (validRect(r)) {
    // fly out of the 3D scene
    img.animate(
      [
        { transform: toRect(img, r), borderRadius: '2px', boxShadow: '0 0 0 rgba(0,0,0,0)' },
        { transform: 'none', borderRadius: '10px', boxShadow: '0 20px 70px rgba(0,0,0,0.7)' },
      ],
      { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' },
    );
  } else if (typeof mode === 'number') {
    img.animate(
      [{ transform: `translateX(${mode * 90}px) rotate(${mode * 5}deg) scale(0.92)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' },
    );
  } else {
    img.animate([{ transform: 'scale(0.85)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 450, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  // load + decode the sharp version off-screen, then swap it in without a flash
  const url = await e.full();
  const big = new Image();
  big.src = url;
  try {
    await big.decode();
  } catch {
    return;
  }
  if (list[idx] === e && img.isConnected) img.src = url;
}
