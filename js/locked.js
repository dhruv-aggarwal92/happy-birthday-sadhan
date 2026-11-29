import * as THREE from 'three';
import { base, caption, PALETTES } from './scenes.js';
import { makePhoto, setOpacity } from './photos.js';
import { sha256Hex, normalize } from './crypto.js';
import { shake, cycle, makeAttempt, autoUnlock } from './lockui.js';
import { TAU, clamp, lerp, rand, smooth, shuffle, stars, fireflies, dotTexture, confetti, flash } from './fx.js';

/* ================= Chaos zone (funny): fake CAPTCHA + question ================= */

export function chaos(ctx, el, cfg, key, lock, pool, decoys = []) {
  const ch = base(ctx, el, { height: 240, palette: PALETTES.chaos });
  const { scene, sticky } = ch;
  scene.add(stars({ count: 700 }));
  const geos = [
    new THREE.IcosahedronGeometry(0.5),
    new THREE.TorusGeometry(0.4, 0.15, 12, 32),
    new THREE.BoxGeometry(0.7, 0.7, 0.7),
    new THREE.OctahedronGeometry(0.55),
    new THREE.TorusKnotGeometry(0.32, 0.11, 64, 8),
  ];
  const nmat = new THREE.MeshNormalMaterial();
  const shapes = [];
  for (let i = 0; i < 60; i++) {
    const m = new THREE.Mesh(geos[i % geos.length], nmat);
    m.position.set(rand(-15, 15), rand(-9, 9), rand(-16, -4));
    m.scale.setScalar(rand(0.6, 1.4));
    m.userData = { spin: [rand(-1.5, 1.5), rand(-1.5, 1.5), rand(-1.5, 1.5)], ph: rand(0, TAU) };
    scene.add(m);
    shapes.push(m);
  }

  const card = document.createElement('div');
  card.className = 'card captcha';
  card.innerHTML = `
    <p class="eyebrow">🚧 Restricted area 🚧</p>
    <h3 class="title"></h3>
    <div class="step s1">
      <button class="robot" type="button"><span class="box"></span><span>I'm not a clown</span></button>
      <p class="msg"></p>
    </div>
    <div class="step s2 hidden">
      <div class="cap-head"><small>Select all images with</small><b>a clown 🤡</b><small>Click verify once there are none left</small></div>
      <div class="grid"></div>
      <div class="cap-foot"><span class="msg"></span><button class="verify" type="button">Verify</button></div>
    </div>
    <div class="step s3 hidden">
      <p class="ok">✅ Verified: certified clown.</p>
      <p class="q"></p>
      <form><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type your answer"><button class="btn">Unlock 🔓</button></form>
      <p class="msg"></p>
    </div>`;
  card.querySelector('.title').textContent = cfg.title;
  card.querySelector('.s3 .q').textContent = lock.question;
  sticky.append(card);
  const [s1, s2, s3] = card.querySelectorAll('.step');

  // Step 1: the checkbox
  const robot = s1.querySelector('.robot');
  robot.onclick = () => {
    robot.classList.add('checking');
    s1.querySelector('.msg').textContent = 'Hmm… suspicious. Extra verification needed.';
    setTimeout(() => {
      s1.classList.add('hidden');
      s2.classList.remove('hidden');
    }, 1300);
  };

  // Step 2: the clown grid (every tile is Sadhan, obviously)
  const grid = s2.querySelector('.grid');
  // Sadhan's photos are the clowns. Photos from the decoy folder (us) must NOT be selected.
  const nameOf = (e) => {
    const s = e.src.split('/').pop().replace(/\.[^.]+$/, '').replace(/[-_]?\d+$/, '');
    return s ? s[0].toUpperCase() + s.slice(1) : 'that person';
  };
  const fakes = shuffle(decoys).slice(0, 3);
  const picks = shuffle([...shuffle(pool).slice(0, 9 - fakes.length), ...fakes]);
  const tiles = picks.map((e) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tile';
    b.style.backgroundImage = `url("${e.thumb}")`;
    if (fakes.includes(e)) b.dataset.decoy = nameOf(e);
    b.onclick = () => b.classList.toggle('sel');
    grid.append(b);
    return b;
  });
  const capMsg = s2.querySelector('.msg');
  const missed = cycle(['You missed some clowns 👀', 'Look closer. There are more clowns.', 'One clown is hiding from you 🤡']);
  const notClown = cycle([
    (n) => `Hey! That's ${n}. He is a clown but NOT today 😤`,
    (n) => `${n}?? A clown?? How dare you 😾`,
    (n) => `Unselect ${n} right now. Only ONE clown here.`,
  ]);
  s2.querySelector('.verify').onclick = () => {
    const sel = tiles.filter((t) => t.classList.contains('sel'));
    const wrong = sel.find((t) => t.dataset.decoy);
    if (wrong) {
      const custom = cfg.decoyMessages?.[wrong.dataset.decoy.toLowerCase()];
      capMsg.textContent = custom || notClown()(wrong.dataset.decoy);
      shake(card);
      return;
    }
    if (sel.length < tiles.filter((t) => !t.dataset.decoy).length) {
      capMsg.textContent = missed();
      shake(card);
      return;
    }
    s2.classList.add('hidden');
    s3.classList.remove('hidden');
    s3.querySelector('input').focus({ preventScroll: true });
  };

  // Step 3: the real secret
  const form = s3.querySelector('form');
  const attempt = makeAttempt(ctx, key, lock, {
    button: form.querySelector('button'),
    msg: s3.querySelector('.msg'),
    card,
    wrong: cycle(['Nope 🙃', 'Hint:-Grout bhar dunga', 'Armaan tiles', '"This is not" is the right answer']),
    onOpen: reveal,
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    attempt(form.querySelector('input').value);
  };

  // After unlock: photos bounce around like a screensaver gone wrong
  const movers = [];
  function reveal(entries, instant) {
    card.remove();
    ch.entries = entries;
    const H = ctx.view.portrait ? 1.5 : 1.9;
    entries.forEach((e) => {
      const p = makePhoto(e, H, { frame: 0.07 });
      const a = rand(0, TAU);
      const sp = rand(1.6, 3.2);
      p.position.set(instant ? rand(-3, 3) : 0, instant ? rand(-2, 2) : 0, rand(-2.5, 1));
      p.userData.v = [Math.cos(a) * sp, Math.sin(a) * sp];
      p.userData.spin = rand(-0.8, 0.8);
      p.userData.ph = rand(0, TAU);
      scene.add(p);
      ch.photos.push(p);
      movers.push(p);
    });
    ch.captions.push(caption(sticky, cfg.title, 'Tap any photo to zoom in on the chaos.', [-1, 0.75]));
    if (!instant) {
      flash('white');
      confetti(260, { y: 0.45, spread: 1.4 });
    }
    ctx.refresh();
  }
  autoUnlock(key, lock, reveal);

  ch.update = (p, t, dt) => {
    const cam = ctx.camera;
    cam.position.set(ctx.ptr.x * 1.2, ctx.ptr.y * 0.8, 12);
    cam.lookAt(0, 0, 0);
    for (const m of shapes) {
      const s = m.userData.spin;
      m.rotation.x += s[0] * dt;
      m.rotation.y += s[1] * dt;
      m.rotation.z += s[2] * dt;
      m.position.y += Math.sin(t + m.userData.ph) * dt * 0.4;
    }
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    for (const ph of movers) {
      const u = ph.userData;
      const halfH = tanH * (12 - ph.position.z);
      const halfW = halfH * ctx.view.aspect;
      const bx = Math.max(0.2, halfW - u.w / 2);
      const by = Math.max(0.2, halfH - u.h / 2);
      ph.position.x += u.v[0] * dt;
      ph.position.y += u.v[1] * dt;
      if (Math.abs(ph.position.x) > bx) {
        ph.position.x = Math.sign(ph.position.x) * bx;
        u.v[0] *= -1;
        u.spin = rand(-1.2, 1.2);
      }
      if (Math.abs(ph.position.y) > by) {
        ph.position.y = Math.sign(ph.position.y) * by;
        u.v[1] *= -1;
      }
      ph.rotation.z += u.spin * dt;
      ph.scale.setScalar(1 + Math.sin(t * 3 + u.ph) * 0.05);
    }
  };
  return ch;
}

/* ================= Vault (us): warm-up question + 3D combination lock ================= */

function digitTexture(d) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = '800 92px Poppins, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,245,210,0.55)';
  g.fillText(String(d), 66, 70);
  g.fillStyle = '#3a2400';
  g.fillText(String(d), 64, 67);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function vault(ctx, el, cfg, key, lock) {
  const ch = base(ctx, el, { height: 280, palette: PALETTES.vault });
  const { scene, sticky } = ch;
  sticky.classList.add('bottom');
  scene.add(stars());
  const flies = fireflies({ count: 320, w: 26, h: 16, d: 14, z: -5 });
  scene.add(flies);
  scene.add(new THREE.AmbientLight(0xffffff, 0.8));
  const key1 = new THREE.DirectionalLight(0xffffff, 2.6);
  key1.position.set(3, 4, 6);
  scene.add(key1);
  const pink = new THREE.PointLight(0xff7ac0, 18, 14);
  pink.position.set(-3.5, 1.5, 3);
  scene.add(pink);

  // --- the cryptex ---
  const n = lock.input === 'dial' ? lock.digits : 4;
  const ringW = 0.8;
  const gap = 0.08;
  const r = 0.85;
  const crypt = new THREE.Group();
  scene.add(crypt);
  scene.environment = ctx.envMap;
  const gold = new THREE.MeshStandardMaterial({ color: 0xe8be55, metalness: 0.85, roughness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x9a7024, metalness: 0.85, roughness: 0.35 });
  const digitTex = Array.from({ length: 10 }, (_, d) => digitTexture(d));
  const digitGeo = new THREE.PlaneGeometry(0.5, 0.5);
  const rings = [];
  for (let k = 0; k < n; k++) {
    const rg = new THREE.Group();
    rg.position.x = (k - (n - 1) / 2) * (ringW + gap);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, ringW, 48), gold);
    body.rotation.z = Math.PI / 2;
    rg.add(body);
    for (let d = 0; d < 10; d++) {
      const a = (d / 10) * TAU;
      const m = new THREE.Mesh(digitGeo, new THREE.MeshBasicMaterial({ map: digitTex[d], transparent: true }));
      m.position.set(0, Math.sin(a) * (r + 0.006), Math.cos(a) * (r + 0.006));
      m.rotation.x = -a;
      rg.add(m);
    }
    crypt.add(rg);
    rings.push({ g: rg, idx: Math.floor(rand(0, 10)), x: rg.position.x, idle: rand(0.25, 0.9) * (k % 2 ? -1 : 1) });
  }
  const span = n * (ringW + gap);
  const caps = [-1, 1].map((s) => {
    const cap = new THREE.Group();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.13, r * 1.13, 0.45, 48), dark);
    c.rotation.z = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(r * 0.7, 0.5, 48), gold);
    tip.rotation.z = (-s * Math.PI) / 2;
    tip.position.x = s * 0.45;
    cap.add(c, tip);
    cap.position.x = s * (span / 2 + 0.2);
    crypt.add(cap);
    return cap;
  });
  const bars = [-1, 1].map((s) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(span + 0.1, 0.04, 0.04), dark);
    b.position.set(0, s * 0.3, r + 0.06);
    crypt.add(b);
    return b;
  });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dotTexture(), color: 0xffd36e, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.scale.set(span * 2.6, 4, 1);
  glow.position.z = -1;
  crypt.add(glow);

  // --- lock card ---
  const card = document.createElement('div');
  card.className = 'card vault-card';
  card.innerHTML = `
    <p class="eyebrow">🔒 Only for ${ctx.config.name}</p>
    <div class="step warm hidden">
      <p class="q"></p>
      <form><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Your answer"><button class="btn">Enter</button></form>
      <p class="msg"></p>
    </div>
    <div class="step reply hidden"><p class="big"></p></div>
    <div class="step main hidden">
      <p class="q"></p>
      <div class="dial"></div>
      <form class="textform hidden"><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Your answer"></form>
      <button class="btn open" type="button">Unlock 🔓</button>
      <p class="msg"></p>
    </div>`;
  sticky.append(card);
  const warm = card.querySelector('.warm');
  const reply = card.querySelector('.reply');
  const main = card.querySelector('.main');
  main.querySelector('.q').textContent = lock.question;

  const showMain = () => {
    warm.classList.add('hidden');
    reply.classList.add('hidden');
    main.classList.remove('hidden');
    state = 'dial';
  };
  let state = 'idle';

  if (lock.warmup) {
    warm.classList.remove('hidden');
    warm.querySelector('.q').textContent = lock.warmup.question;
    const form = warm.querySelector('form');
    const msg = warm.querySelector('.msg');
    const nope = cycle(['WHAT?! After all these years? 😤', 'Wrong. I am hurt. Deeply. 💔', 'Bro… seriously?']);
    let fails = 0;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const v = normalize(form.querySelector('input').value);
      if (!v) return;
      const ok = lock.warmup.hashes.includes(await sha256Hex(v));
      if (!ok) {
        fails++;
        msg.textContent = fails >= 2 && lock.warmup.hint ? `${nope()}  Hint: ${lock.warmup.hint}` : nope();
        shake(card);
        return;
      }
      warm.classList.add('hidden');
      reply.classList.remove('hidden');
      reply.querySelector('.big').textContent = lock.warmup.reply || 'Correct!';
      setTimeout(showMain, 2600);
    };
  } else {
    showMain();
  }

  // dial or text input
  const dial = main.querySelector('.dial');
  const textForm = main.querySelector('.textform');
  const digitEls = [];
  if (lock.input === 'dial') {
    rings.forEach((ring, k) => {
      const w = document.createElement('div');
      w.className = 'wheel';
      w.innerHTML = '<button type="button" class="up" aria-label="Up">▲</button><span class="digit"></span><button type="button" class="down" aria-label="Down">▼</button>';
      const span = w.querySelector('.digit');
      const set = (d) => {
        ring.idx += d;
        span.textContent = ((ring.idx % 10) + 10) % 10;
      };
      w.querySelector('.up').onclick = () => set(1);
      w.querySelector('.down').onclick = () => set(-1);
      set(0);
      digitEls.push(span);
      dial.append(w);
    });
  } else {
    dial.remove();
    textForm.classList.remove('hidden');
  }
  const openBtn = main.querySelector('.open');
  const attempt = makeAttempt(ctx, key, lock, {
    button: openBtn,
    msg: main.querySelector('.msg'),
    card,
    wrong: cycle(['Bhai bhul gaya kya?', 'Jaldi bhul jata hai chezzen', 'Hint:-pachi te']),
    onOpen: (entries, instant) => open(entries, instant),
  });
  const currentAnswer = () => (lock.input === 'dial' ? digitEls.map((s) => s.textContent).join('') : textForm.querySelector('input').value);
  openBtn.onclick = () => attempt(currentAnswer());
  textForm.onsubmit = (e) => {
    e.preventDefault();
    attempt(currentAnswer());
  };

  // --- after unlock: photos hang on a string of fairy lights. Scrolling walks the camera
  //     past each one (big, one at a time); at the end they all fly together into a heart.
  const lanterns = [];
  let walk = null;
  let opening = -1;
  let entriesReady = null;
  function open(entries, instant) {
    entriesReady = entries;
    card.classList.add('gone');
    if (instant) {
      opening = -10;
      buildLanterns();
    } else {
      opening = ctx.time;
      rings.forEach((rg) => { rg.idx = Math.round(rg.idx); });
      // jump to the start of the section so the walk begins at the first photo
      // (the vault is pinned on screen, so this jump is invisible)
      scrollTo({ top: el.offsetTop, behavior: 'instant' });
    }
  }
  function buildLanterns() {
    if (lanterns.length) return;
    crypt.visible = false;
    sticky.classList.remove('bottom');
    const entries = entriesReady;
    ch.entries = entries;
    const N = entries.length;
    el.style.height = `${160 + N * 45}vh`; // more photos → longer walk
    const portrait = ctx.view.portrait;
    const H = 3; // photo height on the string
    const clipLen = 0.5;
    const top = H / 2 + clipLen; // string height; photo centres sit at y = 0
    const widths = entries.map((e) => (H * e.w) / e.h);
    const S = Math.max(...widths) + 1.4; // spacing between photos
    const hk = portrait ? 0.22 : 0.34; // heart size
    const hH = portrait ? 0.95 : 1.3; // photo height inside the heart
    const heartC = new THREE.Vector3((N - 1) * S, 0.3, -2);
    const heartAt = (u) => {
      const a = u * TAU;
      return new THREE.Vector3(
        16 * Math.pow(Math.sin(a), 3) * hk,
        (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * hk,
        0,
      );
    };
    // spread photos evenly along the heart's outline (by length, not by angle)
    const cum = [0];
    let prev = heartAt(0);
    for (let k = 1; k <= 1000; k++) {
      const q = heartAt(k / 1000);
      cum.push(cum[k - 1] + q.distanceTo(prev));
      prev = q;
    }
    const heartEven = (s) => {
      const target = s * cum[1000];
      let k = 1;
      while (k < 1000 && cum[k] < target) k++;
      return heartAt(k / 1000);
    };
    // Heart slots: each photo gets a share of the outline matching its width, then any photos
    // that still touch (around the top dip and bottom point) are nudged apart.
    const hw = entries.map((e) => (hH * e.w) / e.h);
    const gapH = 0.25;
    const totalW = hw.reduce((s, w) => s + w + gapH, 0);
    let run = 0;
    const slots = hw.map((w) => {
      const q = heartEven((run + w / 2 + gapH / 2) / totalW);
      run += w + gapH;
      return q;
    });
    const pad = 0.12;
    for (let it = 0; it < 120; it++) {
      let moved = false;
      for (let a = 0; a < N; a++) {
        for (let b = a + 1; b < N; b++) {
          const dx = slots[b].x - slots[a].x;
          const dy = slots[b].y - slots[a].y;
          const ox = (hw[a] + hw[b]) / 2 + pad - Math.abs(dx);
          const oy = hH + pad - Math.abs(dy);
          if (ox <= 0 || oy <= 0) continue;
          moved = true;
          if (ox < oy) {
            const s = (dx >= 0 ? 1 : -1) * (ox / 2 + 0.01);
            slots[a].x -= s;
            slots[b].x += s;
          } else {
            const s = (dy >= 0 ? 1 : -1) * (oy / 2 + 0.01);
            slots[a].y -= s;
            slots[b].y += s;
          }
        }
      }
      if (!moved) break;
    }
    const clipGeo = new THREE.BoxGeometry(0.16, 0.38, 0.07);
    const clipMat = new THREE.MeshBasicMaterial({ color: 0xc98a4b });
    entries.forEach((e, i) => {
      const p = makePhoto(e, H, { frame: 0.09, frameColor: 0xfff6ea });
      p.position.y = -(clipLen + H / 2);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: dotTexture(), color: 0xffb36b, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      halo.scale.set(p.userData.w * 2.2, H * 2.2, 1);
      halo.position.z = -0.3;
      p.add(halo);
      const hang = new THREE.Group();
      const clip = new THREE.Mesh(clipGeo, clipMat);
      clip.position.y = -clipLen * 0.75;
      hang.add(p, clip);
      hang.position.set(i * S, top, 0);
      scene.add(hang);
      ch.photos.push(p);
      lanterns.push({
        p, hang, clip, halo,
        from: hang.position.clone(),
        to: heartC.clone().add(slots[i]),
        ph: rand(0, TAU),
      });
    });

    // the fairy-light string, sagging between clips, with twinkling bulbs
    const pts = [];
    const x0 = -S * 0.9;
    const x1 = (N - 1) * S + S * 0.9;
    for (let x = x0; x <= x1; x += 0.08) {
      const f = (((x % S) + S) % S) / S;
      pts.push(new THREE.Vector3(x, top - 0.45 * Math.sin(Math.PI * f), -0.05));
    }
    const stringMat = new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.55 });
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), stringMat));
    const bulbCols = [0xffd27a, 0xff9ec7, 0xfff1c9, 0xffb36b];
    const bulbs = [];
    for (let k = 4; k < pts.length; k += 8) {
      const b = new THREE.Sprite(new THREE.SpriteMaterial({
        map: dotTexture(), color: bulbCols[bulbs.length % bulbCols.length], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      b.position.copy(pts[k]).add(new THREE.Vector3(0, -0.06, 0.02));
      b.scale.setScalar(0.32);
      scene.add(b);
      bulbs.push({ b, ph: rand(0, TAU), sp: rand(1.5, 3.5) });
    }

    // glowing heart outline for the finale
    const hp = [];
    for (let k = 0; k < 500; k++) hp.push(heartC.clone().add(heartAt(k / 500)).add(new THREE.Vector3(rand(-0.06, 0.06), rand(-0.06, 0.06), -0.4)));
    const heartLine = new THREE.Points(new THREE.BufferGeometry().setFromPoints(hp), new THREE.PointsMaterial({
      size: 0.16, map: dotTexture(), color: 0xff5f9e, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    heartLine.scale.setScalar(1.12);
    heartLine.position.copy(heartC).multiplyScalar(-0.12); // keep the 1.12x outline centred on the heart
    scene.add(heartLine);

    walk = { N, S, H, hk, hH, top, clipLen, widths, heartC, bulbs, stringMat, heartLine };
    ch.captions.push(caption(sticky, cfg.title, cfg.subtitle, [-1, 0.04]));
    ch.captions.push(caption(sticky, 'Us. Always. ❤️', 'My favourite people, all in one frame.', [0.93, 1.1]));
    ctx.refresh();
  }

  autoUnlock(key, lock, open);

  ch.update = (p, t, dt) => {
    flies.userData.update(t, dt);
    const cam = ctx.camera;
    const portrait = ctx.view.portrait;
    if (!lanterns.length) {
      // cryptex view
      const dist = ctx.fit(span + 2.8, 6.4);
      const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist;
      cam.position.set(ctx.ptr.x * 0.3, ctx.ptr.y * 0.2, dist);
      cam.lookAt(0, 0, 0);
      crypt.position.y = halfH * (portrait ? 0.38 : 0.3);
      for (const rg of rings) {
        if (opening > 0) continue; // spun by the opening animation below
        if (state === 'dial') {
          // Unwind the idle spin to the nearest turn, then follow the dial.
          const target = (rg.idx / 10) * TAU;
          const turns = Math.round((rg.g.rotation.x - target) / TAU) * TAU;
          rg.g.rotation.x += (target + turns - rg.g.rotation.x) * Math.min(1, dt * 10);
        } else {
          rg.g.rotation.x += dt * rg.idle;
        }
      }
      if (opening > 0) {
        const o = t - opening;
        const e = smooth(0.3, 1.5, o);
        caps[0].position.x = -(span / 2 + 0.2) - e * 4;
        caps[1].position.x = span / 2 + 0.2 + e * 4;
        rings.forEach((rg, k) => {
          rg.g.position.x = rg.x * (1 + e * 1.4);
          rg.g.position.y = (k % 2 ? 1 : -1) * e * 0.5;
          rg.g.rotation.x += dt * e * 12;
        });
        bars.forEach((b) => { b.visible = o < 0.3; });
        glow.material.opacity = 0.35 + e * 0.9;
        glow.scale.set(span * 2.6 * (1 + e * 1.5), 4 * (1 + e * 1.5), 1);
        crypt.rotation.set(0, 0, 0);
        if (o > 1.5) {
          flash('white');
          buildLanterns();
        }
      } else {
        crypt.rotation.y = Math.sin(t * 0.5) * 0.22 + ctx.ptr.x * 0.3;
        crypt.rotation.x = -ctx.ptr.y * 0.15;
      }
      return;
    }
    // fairy-light walk, then the heart
    const { N, S, H, widths, heartC } = walk;
    const WALK = 0.84;
    const f = clamp(p / WALK, 0, 1) * Math.max(0, N - 1);
    const i0 = Math.min(Math.floor(f), Math.max(0, N - 2));
    const e = N > 1 ? smooth(0.2, 0.8, f - i0) : 0;
    const focus = i0 + e;
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    // distance that makes a photo ~64% of screen height, but never wider than ~86% of the screen
    const fitD = (w) => Math.max(H / (2 * tanH * 0.64), (w + 0.4) / (2 * tanH * ctx.view.aspect * 0.86));
    const walkD = lerp(fitD(widths[i0]), fitD(widths[Math.min(i0 + 1, N - 1)]), e) + Math.sin(e * Math.PI) * 1.2;
    const h = smooth(WALK + 0.01, 0.97, p);
    const heartD = ctx.fit(34 * walk.hk + (portrait ? 2.4 : 3), 30 * walk.hk + 5.5);
    const cx = lerp(focus * S, heartC.x, h);
    const cy = lerp(0, heartC.y - 1.6 * walk.hk * 4, h); // aim low so the heart sits above the caption
    const tz = lerp(0, heartC.z, h);
    cam.position.set(cx + ctx.ptr.x * 0.4, cy + ctx.ptr.y * 0.25, lerp(walkD, heartC.z + heartD, h));
    cam.lookAt(cx, cy, tz);

    for (const [i, L] of lanterns.entries()) {
      const k = clamp(h * 1.5 - (i / N) * 0.5, 0, 1); // staggered flight into the heart
      const kk = k * k * (3 - 2 * k);
      L.hang.position.lerpVectors(L.from, L.to, kk);
      L.hang.position.z += Math.sin(kk * Math.PI) * 3;
      L.hang.scale.setScalar(lerp(1, walk.hH / H, kk));
      L.hang.rotation.z = Math.sin(t * 0.9 + L.ph) * 0.045 * (1 - kk);
      L.p.position.y = lerp(-(walk.clipLen + H / 2), 0, kk);
      L.clip.visible = kk < 0.2;
      const near = clamp(1.15 - Math.abs(i - focus) * 0.55, 0.3, 1);
      const o = lerp(near, 1, h);
      setOpacity(L.p, o);
      L.halo.material.opacity = (0.15 + 0.3 * o) * (0.85 + 0.15 * Math.sin(t * 2 + L.ph));
    }
    for (const b of walk.bulbs) b.b.material.opacity = (0.55 + 0.45 * Math.sin(t * b.sp + b.ph)) * (1 - h);
    walk.stringMat.opacity = 0.55 * (1 - h);
    walk.heartLine.material.opacity = smooth(0.6, 1, h) * (0.75 + 0.25 * Math.sin(t * 3));
  };
  return ch;
}
