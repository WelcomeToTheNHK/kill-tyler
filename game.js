/* End Tyler Simulator — game logic, renderer, audio and UI wiring.
   Plain browser JavaScript. No modules, no build step, no network. */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ DOM */
  const $ = (id) => document.getElementById(id);
  const dom = {
    body: document.body,
    view: $('view'),
    hud: $('hud'),
    hudWave: $('hud-wave'),
    hudKills: $('hud-kills'),
    bossBar: $('boss-bar'),
    bossFill: $('boss-fill'),
    hudHealth: $('hud-health'),
    hudHealthBar: $('hud-health-bar'),
    hudClip: $('hud-clip'),
    hudReserve: $('hud-reserve'),
    hudAmmoBar: $('hud-ammo-bar'),
    vitals: document.querySelector('.hud-vitals'),
    ammoBox: document.querySelector('.hud-ammo'),
    crosshair: $('crosshair'),
    hitmarker: $('hitmarker'),
    lockHint: $('lock-hint'),
    toast: $('toast'),
    waveBanner: $('wave-banner'),
    bannerKicker: document.querySelector('#wave-banner .banner-kicker'),
    bannerTitle: document.querySelector('#wave-banner .banner-title'),
    bannerSub: document.querySelector('#wave-banner .banner-sub'),
    btnBoot: $('btn-boot'),
    bootLabel: $('boot-label'),
    loadingFill: $('loading-fill'),
    loadingStatus: $('loading-status'),
    btnPlay: $('btn-play'),
    btnHow: $('btn-how'),
    pauseNote: $('pause-note'),
    btnResume: $('btn-resume'),
    btnRestart: $('btn-restart'),
    btnQuit: $('btn-quit'),
    deathStats: $('death-stats'),
    btnRetry: $('btn-retry'),
    btnTitleDeath: $('btn-title-death'),
    victoryStats: $('victory-stats'),
    btnAgain: $('btn-again'),
    btnTitleWin: $('btn-title-win'),
    controlsModal: $('controls-modal'),
    btnCloseControls: $('btn-close-controls'),
    fatalMessage: $('fatal-message'),
    lookZone: $('look-zone'),
    movePad: $('move-pad'),
    moveKnob: $('move-knob'),
    touchFire: $('touch-fire'),
    screens: {
      boot: $('screen-boot'),
      loading: $('screen-loading'),
      menu: $('screen-menu'),
      pause: $('screen-pause'),
      dead: $('screen-death'),
      victory: $('screen-victory'),
      fatal: $('screen-fatal')
    }
  };
  const ctx = dom.view.getContext('2d', { alpha: false });

  /* ------------------------------------------------------------------ utils */
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;
  const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
  const assetUrl = (rel) => 'assets/' + rel.split('/').map(encodeURIComponent).join('/');
  const voiceUrl = (rel) => 'voice%20lines/' + rel.split('/').map(encodeURIComponent).join('/');

  /* ------------------------------------------------------------------ arena */
  const MAP = [
    '#####################',
    '#...................#',
    '#..##..#.....#..##..#',
    '#..##..#.....#..##..#',
    '#...................#',
    '#....##.......##....#',
    '#....##.......##....#',
    '#...................#',
    '###.....#...#.....###',
    '###.....#...#.....###',
    '#...##.........##...#',
    '#...##.........##...#',
    '###.....#...#.....###',
    '###.....#...#.....###',
    '#...................#',
    '#....##.......##....#',
    '#....##.......##....#',
    '#...................#',
    '#..##..#.....#..##..#',
    '#...................#',
    '#####################'
  ];
  const MW = 21, MH = 21;
  const WALLS = new Uint8Array(MW * MH);
  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) WALLS[y * MW + x] = MAP[y].charCodeAt(x) === 35 ? 1 : 0;
  }
  function isWall(x, y) {
    if (x < 0 || y < 0 || x >= MW || y >= MH) return true;
    return WALLS[(y | 0) * MW + (x | 0)] === 1;
  }

  /* ------------------------------------------------------------------ tuning */
  const MAG = 12, FIRE_CD = 0.2, RELOAD_TIME = 0.85, MAX_HP = 100;
  const START_RESERVE = 60, MAX_RESERVE = 144, SHOT_RANGE = 24;
  const PLAYER_SPEED = 3.4, PLAYER_R = 0.24, TURN_SPEED = 2.6;
  const WAVES = [
    { count: 6,  title: 'WARM UP',       sub: '6 TYLERS INBOUND',  music: 1 },
    { count: 8,  title: 'PINK SWEAT',    sub: '8 TYLERS INBOUND',  music: 2 },
    { count: 10, title: 'DOUBLE VISION', sub: '10 TYLERS INBOUND', music: 2 },
    { count: 12, title: 'THE HORDE',     sub: '12 TYLERS INBOUND', music: 3 },
    { boss: true, adds: 4, kicker: 'FINAL WAVE · 05 / 05', title: 'TYLER', sub: 'END HIM', music: 3 }
  ];
  const SPAWNS = [
    [1.5, 1.5], [19.5, 1.5], [10.5, 2.5], [4.5, 5.5], [16.5, 5.5], [10.5, 7.5],
    [2.5, 10.5], [18.5, 10.5], [4.5, 15.5], [16.5, 15.5], [10.5, 15.5],
    [10.5, 19.5], [1.5, 19.5], [19.5, 19.5]
  ];
  const AMMO_SPOTS = [[1.5, 4.5], [19.5, 4.5], [1.5, 14.5], [19.5, 14.5]];
  const HEALTH_SPOTS = [[10.5, 13.5], [3.5, 17.5], [17.5, 17.5], [10.5, 7.5], [10.5, 11.5], [8.5, 10.5], [12.5, 10.5]];
  const BOSS_X = 10.5, BOSS_Y = 3.5;

  /* ------------------------------------------------------------------ state */
  const P = {
    x: 10.5, y: 17.5, ang: -Math.PI / 2, dirX: 0, dirY: -1,
    hp: MAX_HP, clip: MAG, reserve: START_RESERVE,
    fireCd: 0, reloadT: 0, reloading: false, autoReload: 0,
    recoil: 0, flash: 0, bobT: 0, bobY: 0, bobAmp: 0, moving: 0,
    hurtFlash: 0, shake: 0, dead: false, aimEnemy: null,
    walkPhase: 0
  };
  const M = { x: 10.4, y: 16.0, dirX: 0, dirY: -1, bobT: 0, bobY: 0, bobAmp: 0, recoil: 0, flash: 0, reloading: false, reloadT: 0 };

  const G = {
    state: 'boot',
    time: 0, runTime: 0, lastT: 0, frame: 0,
    wave: 0, phase: 'idle', phaseT: 0,
    kills: 0, shots: 0, hits: 0, damageTaken: 0,
    killTimes: [], multikillDone: 0,
    enemies: [], projectiles: [], pickups: [], particles: [], spawnQueue: [],
    attractEnemies: [],
    boss: null, pendingWin: 0,
    flow: null, flowCell: -1,
    lastVoiceT: -99, milestone: {},
    bannerT: 0, toastT: 0, hitmarkerT: 0,
    bootStarted: false, loadingTimers: [], menuT: 0
  };

  const input = {
    keys: Object.create(null), mouseDown: false, touchFire: false,
    locked: false, isTouch: false, touchX: 0, touchY: 0
  };

  /* ------------------------------------------------------------------ audio */
  const AU = {
    ready: false, menu: null, battle: null, loading: null, voice: null, death: null,
    gun: [], gunIdx: 0, fades: new Map(),
    init() {
      if (this.ready) return;
      this.ready = true;
      const mk = (rel, vol, loop) => {
        const a = new Audio(assetUrl(rel));
        a.preload = 'auto'; a.volume = vol; a.loop = !!loop;
        return a;
      };
      this.menu = mk('soundtrack/main-menu.mp3', 0, true);
      this.battle = mk('soundtrack/soundtrack-1.mp3', 0, true);
      this.loading = mk('loading-screen.mp3', 0, true);
      this.voice = new Audio(voiceUrl('play.mp3'));
      this.voice.preload = 'auto'; this.voice.volume = 0.9;
      this.death = mk('death.mp3', 0.85, false);
      this.gun = [mk('gunshot - 1.mp3', 0.55, false), mk('gunshot - 2.mp3', 0.55, false)];
    },
    play(a) {
      if (!a) return;
      try { const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* ignore */ }
    },
    fade(key, target, dur) {
      const el = this[key];
      if (!el) return;
      const old = this.fades.get(key);
      if (old) clearInterval(old);
      const from = el.volume, t0 = performance.now(), d = Math.max(1, dur * 1000);
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / d);
        el.volume = clamp(from + (target - from) * k, 0, 1);
        if (k >= 1) {
          clearInterval(id);
          this.fades.delete(key);
          if (target <= 0.001 && (key === 'menu' || key === 'battle' || key === 'loading')) el.pause();
        }
      };
      const id = setInterval(step, 40);
      this.fades.set(key, id);
      step();
    },
    loadingMusic() {
      this.init();
      this.loading.currentTime = 0; this.loading.volume = 0.6;
      this.play(this.loading);
    },
    stopLoadingMusic() { this.fade('loading', 0, 0.7); },
    menuMusic(restart) {
      this.init();
      const m = this.menu;
      if (restart) m.currentTime = 0;
      if (m.paused) { m.volume = 0; this.play(m); }
      this.fade('menu', 0.5, 1.2);
      this.fade('battle', 0, 0.8);
    },
    battleMusic(track) {
      this.init();
      const b = this.battle, want = 'soundtrack/soundtrack-' + track + '.mp3';
      if (b.dataset.track !== want || b.ended) {
        b.dataset.track = want; b.src = assetUrl(want); b.currentTime = 0; b.volume = 0;
      }
      if (b.paused) { b.volume = 0; this.play(b); }
      this.fade('battle', 0.5, 0.8);
      this.fade('menu', 0, 0.9);
    },
    pauseBattle() { if (this.battle && !this.battle.paused) this.battle.pause(); },
    resumeBattle() { if (this.battle) this.play(this.battle); },
    stopBattle() { this.fade('battle', 0, 0.7); },
    gunSound() {
      if (!this.ready) return;
      const a = this.gun[this.gunIdx++ % 2];
      try { a.currentTime = 0; a.volume = 0.5 + Math.random() * 0.12; this.play(a); } catch (err) { /* ignore */ }
    },
    voiceLine(file) {
      this.init();
      this.voice.src = voiceUrl(file);
      this.voice.volume = 0.9;
      this.play(this.voice);
      G.lastVoiceT = G.time;
    },
    voiceBusy() { return this.voice && !this.voice.paused && !this.voice.ended; },
    deathSound() {
      this.init();
      try { this.death.currentTime = 0; this.play(this.death); } catch (err) { /* ignore */ }
    }
  };

  /* ------------------------------------------------------------------ input */
  const HANDLED = {
    KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1,
    Space: 1, KeyQ: 1, KeyE: 1, KeyP: 1, Escape: 1
  };
  let hadLock = false;

  function requestLock() {
    if (input.isTouch) return;
    try {
      const p = dom.view.requestPointerLock && dom.view.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (err) { /* ignore */ }
  }
  function setTouchMode() {
    if (input.isTouch) return;
    input.isTouch = true;
    dom.body.classList.add('touch');
  }
  if (('ontouchstart' in window) || (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches)) {
    setTouchMode();
  }

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (HANDLED[code] && G.state === 'playing') e.preventDefault();
    input.keys[code] = true;
    if (e.repeat) return;
    if (code === 'Escape' || code === 'KeyP') {
      if (G.state === 'playing') pauseGame();
      else if (G.state === 'paused' && code === 'KeyP') resumeGame();
      else if (dom.controlsModal.classList.contains('open')) closeControls();
      return;
    }
    if (code === 'Enter') {
      if (G.state === 'menu') { e.preventDefault(); startRun(); }
      else if (G.state === 'dead') { e.preventDefault(); startRun(); }
      else if (G.state === 'victory') { e.preventDefault(); startRun(); }
      else if (G.state === 'paused') { e.preventDefault(); resumeGame(); }
    }
  });
  window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });
  window.addEventListener('blur', () => { input.keys = Object.create(null); input.mouseDown = false; });

  dom.view.addEventListener('mousedown', (e) => {
    if (G.state !== 'playing') return;
    if (e.button === 0) {
      input.mouseDown = true;
      if (!input.locked && !input.isTouch) requestLock();
    }
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) input.mouseDown = false; });
  window.addEventListener('contextmenu', (e) => { if (G.state === 'playing') e.preventDefault(); });
  document.addEventListener('mousemove', (e) => {
    if (G.state === 'playing' && input.locked) {
      P.ang += (e.movementX || 0) * 0.0022;
    }
  });
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === dom.view;
    if (locked) {
      input.locked = true; hadLock = true;
    } else {
      const was = input.locked;
      input.locked = false; input.mouseDown = false;
      if (was && hadLock && G.state === 'playing' && !input.isTouch) pauseGame();
    }
  });
  document.addEventListener('pointerlockerror', () => { input.locked = false; });

  /* touch controls (cheap fallback) */
  let moveTouchId = null, lookTouchId = null, lookLastX = 0;
  const touchMove = { x: 0, y: 0 };
  function stopTouch(e) { e.preventDefault(); }
  dom.lookZone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    if (lookTouchId === null) { lookTouchId = t.identifier; lookLastX = t.clientX; }
  }, { passive: false });
  dom.lookZone.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === lookTouchId) {
        P.ang += (t.clientX - lookLastX) * 0.0055;
        lookLastX = t.clientX;
      }
    }
  }, { passive: false });
  const endLook = (e) => {
    for (const t of e.changedTouches) if (t.identifier === lookTouchId) lookTouchId = null;
  };
  dom.lookZone.addEventListener('touchend', endLook);
  dom.lookZone.addEventListener('touchcancel', endLook);
  function updateMovePad(t) {
    const r = dom.movePad.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width * 0.36;
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > rad) { dx = dx / len * rad; dy = dy / len * rad; }
    touchMove.x = dx / rad; touchMove.y = dy / rad;
    dom.moveKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
  }
  dom.movePad.addEventListener('touchstart', (e) => {
    e.preventDefault(); const t = e.changedTouches[0];
    if (moveTouchId === null) { moveTouchId = t.identifier; updateMovePad(t); }
  }, { passive: false });
  dom.movePad.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === moveTouchId) updateMovePad(t);
  }, { passive: false });
  const endMove = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === moveTouchId) {
        moveTouchId = null; touchMove.x = 0; touchMove.y = 0;
        dom.moveKnob.style.transform = '';
      }
    }
  };
  dom.movePad.addEventListener('touchend', endMove);
  dom.movePad.addEventListener('touchcancel', endMove);
  dom.touchFire.addEventListener('touchstart', (e) => { e.preventDefault(); input.touchFire = true; }, { passive: false });
  const endFire = (e) => { e.preventDefault(); input.touchFire = false; };
  dom.touchFire.addEventListener('touchend', endFire, { passive: false });
  dom.touchFire.addEventListener('touchcancel', endFire, { passive: false });
  dom.movePad.addEventListener('mousedown', (e) => { updateMovePad(e); }, false);

  /* ------------------------------------------------------------------ textures */
  const TEX = { wall: null, ground: null, enemy: null, ready: false };
  function decodeTexture(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth; c.height = img.naturalHeight;
          const g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(img, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height);
          resolve({ size: c.width, h: c.height, data: new Uint32Array(d.data.buffer) });
        } catch (err) { reject(err); }
      };
      img.onerror = () => reject(new Error('Could not decode texture'));
      img.src = src;
    });
  }
  let gunImg = null;
  function loadAssets(onProgress) {
    const src = window.ETS_TEXTURES || {};
    const jobs = [
      ['wall', decodeTexture(src.wall)], ['ground', decodeTexture(src.ground)], ['enemy', decodeTexture(src.enemy)],
      ['gun', new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => { gunImg = im; res(im); };
        im.onerror = () => rej(new Error('Could not load gun overlay'));
        im.src = assetUrl('game/gun.png');
      })]
    ];
    let done = 0;
    return Promise.all(jobs.map(([key, p]) => p.then((v) => {
      if (key !== 'gun') TEX[key] = v;
      done++;
      if (onProgress) onProgress(done / jobs.length);
      return v;
    })));
  }

  /* ------------------------------------------------------------------ renderer */
  const fbuf = document.createElement('canvas');
  const fctx = fbuf.getContext('2d');
  const R = { W: 0, H: 0, data: null, z: null, vw: 960, vh: 540, img: null };
  const FOG_R = 22, FOG_G = 6, FOG_B = 6;

  function setupRenderer() {
    const rect = dom.view.getBoundingClientRect();
    const vw = clamp(Math.round(rect.width || 960), 320, 1920);
    const vh = clamp(Math.round(rect.height || 540), 200, 1080);
    R.vw = vw; R.vh = vh;
    dom.view.width = vw; dom.view.height = vh;
    R.H = 300;
    R.W = Math.round(R.H * vw / vh);
    if (R.W > 860) R.W = 860;
    /* tall / portrait viewports: keep square pixels by growing height instead of squeezing width */
    if (R.W < 320) { R.W = 320; R.H = clamp(Math.round(R.W * vh / vw), 300, 760); }
    fbuf.width = R.W; fbuf.height = R.H;
    R.img = fctx.createImageData(R.W, R.H);
    R.data = new Uint32Array(R.img.data.buffer);
    R.z = new Float32Array(R.W);
  }

  function renderWorld(cam) {
    const W = R.W, H = R.H, data = R.data, zbuf = R.z;
    const posX = cam.x, posY = cam.y;
    const dirX = Math.cos(cam.ang), dirY = Math.sin(cam.ang);
    const planeX = -dirY * 0.66, planeY = dirX * 0.66;
    const half = H >> 1;
    let horizon = (half + Math.round(cam.bobY || 0)) | 0;
    if (horizon < 40) horizon = 40; else if (horizon > H - 40) horizon = H - 40;
    const gTex = TEX.ground.data, wTex = TEX.wall.data, gSz = TEX.ground.size, wSz = TEX.wall.size;
    const gMask = gSz - 1;

    /* ---- floor and ceiling ---- */
    for (let y = horizon + 1; y < H; y++) {
      const p = y - horizon;
      const rowDist = half / p;
      let f = 1.42 - rowDist * 0.105; if (f < 0.07) f = 0.07; else if (f > 1) f = 1;
      const fr = f, fg = f * 0.95, fb = f * 0.95;
      const inv = 1 - f, addR = FOG_R * inv, addG = FOG_G * inv, addB = FOG_B * inv;
      let fx = posX + rowDist * (dirX - planeX);
      let fy = posY + rowDist * (dirY - planeY);
      const stepX = rowDist * 2 * planeX / W, stepY = rowDist * 2 * planeY / W;
      const rowF = y * W;
      const cy = horizon - p;
      const rowC = cy * W;
      const cf = f * 0.36, ctint = 1.0, cg = cf * 0.5, cbf = cf * 0.5;
      const cInv = 1 - f, cAddR = 14 * cInv, cAddG = 4 * cInv, cAddB = 4 * cInv;
      if (cy >= 0) {
        for (let x = 0; x < W; x++) {
          const gtx = (fx * gSz) & gMask, gty = (fy * gSz) & gMask;
          const c = gTex[(gty << 8) | gtx];
          const r = ((c & 255) * fr + addR) | 0;
          const g = (((c >>> 8) & 255) * fg + addG) | 0;
          const b = (((c >>> 16) & 255) * fb + addB) | 0;
          data[rowF + x] = (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
          const cc = wTex[((((fy * wSz) & (wSz - 1))) << 8) | ((fx * wSz) & (wSz - 1))];
          const cr = ((cc & 255) * cf + cAddR) | 0;
          const cg2 = (((cc >>> 8) & 255) * cg + cAddG) | 0;
          const cb = (((cc >>> 16) & 255) * cbf + cAddB) | 0;
          data[rowC + x] = (0xFF000000 | (cb << 16) | (cg2 << 8) | cr) >>> 0;
          fx += stepX; fy += stepY;
        }
      } else {
        for (let x = 0; x < W; x++) {
          const c = gTex[((((fy * gSz) & gMask)) << 8) | ((fx * gSz) & gMask)];
          const r = ((c & 255) * fr + addR) | 0;
          const g = (((c >>> 8) & 255) * fg + addG) | 0;
          const b = (((c >>> 16) & 255) * fb + addB) | 0;
          data[rowF + x] = (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
          fx += stepX; fy += stepY;
        }
      }
    }
    /* top ceiling rows not covered by the mirrored floor pass when the horizon bobs */
    const topEnd = Math.min(horizon - 1, 2 * horizon - H);
    for (let y = 0; y <= topEnd; y++) {
      const p = horizon - y;
      const rowDist = half / p;
      let f = 1.42 - rowDist * 0.105; if (f < 0.07) f = 0.07; else if (f > 1) f = 1;
      const cf = f * 0.36, cInv = 1 - f;
      let fx = posX + rowDist * (dirX - planeX), fy = posY + rowDist * (dirY - planeY);
      const stepX = rowDist * 2 * planeX / W, stepY = rowDist * 2 * planeY / W;
      const rowC = y * W;
      for (let x = 0; x < W; x++) {
        const cc = wTex[((((fy * wSz) & (wSz - 1))) << 8) | ((fx * wSz) & (wSz - 1))];
        const cr = ((cc & 255) * cf + 14 * cInv) | 0;
        const cg2 = (((cc >>> 8) & 255) * cf * 0.5 + 4 * cInv) | 0;
        const cb = (((cc >>> 16) & 255) * cf * 0.5 + 4 * cInv) | 0;
        data[rowC + x] = (0xFF000000 | (cb << 16) | (cg2 << 8) | cr) >>> 0;
        fx += stepX; fy += stepY;
      }
    }

    /* ---- walls ---- */
    for (let x = 0; x < W; x++) {
      const cameraX = 2 * x / W - 1;
      const rayDirX = dirX + planeX * cameraX;
      const rayDirY = dirY + planeY * cameraX;
      let mapX = posX | 0, mapY = posY | 0;
      const deltaX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
      const deltaY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);
      let stepX, stepY, sideDistX, sideDistY;
      if (rayDirX < 0) { stepX = -1; sideDistX = (posX - mapX) * deltaX; }
      else { stepX = 1; sideDistX = (mapX + 1 - posX) * deltaX; }
      if (rayDirY < 0) { stepY = -1; sideDistY = (posY - mapY) * deltaY; }
      else { stepY = 1; sideDistY = (mapY + 1 - posY) * deltaY; }
      let hit = 0, side = 0, guard = 0;
      while (!hit && guard++ < 64) {
        if (sideDistX < sideDistY) { sideDistX += deltaX; mapX += stepX; side = 0; }
        else { sideDistY += deltaY; mapY += stepY; side = 1; }
        if (mapX < 0 || mapY < 0 || mapX >= MW || mapY >= MH) { hit = 1; break; }
        if (WALLS[mapY * MW + mapX] === 1) hit = 1;
      }
      const perp = side === 0 ? (mapX - posX + (1 - stepX) / 2) / rayDirX : (mapY - posY + (1 - stepY) / 2) / rayDirY;
      const dist = Math.max(0.02, perp);
      zbuf[x] = dist;
      const lineH = H / dist;
      const top = horizon - lineH / 2;
      const bottom = horizon + lineH / 2;
      let y0 = Math.ceil(top); if (y0 < 0) y0 = 0;
      let y1 = Math.floor(bottom); if (y1 > H - 1) y1 = H - 1;
      if (y1 < 0 || y0 > H - 1) continue;
      let wallX = side === 0 ? posY + perp * rayDirY : posX + perp * rayDirX;
      wallX -= Math.floor(wallX);
      let texX = (wallX * wSz) | 0;
      if (side === 0 && rayDirX > 0) texX = wSz - texX - 1;
      if (side === 1 && rayDirY < 0) texX = wSz - texX - 1;
      if (texX < 0) texX = 0; else if (texX >= wSz) texX = wSz - 1;
      const texStep = wSz / lineH;
      let texPos = (y0 - top) * texStep;
      let f = 1.34 - dist * 0.1; if (f < 0.1) f = 0.1; else if (f > 1) f = 1;
      if (side === 1) f *= 0.74;
      const inv = 1 - f, addR = FOG_R * inv, addG = FOG_G * inv, addB = FOG_B * inv;
      for (let y = y0; y <= y1; y++) {
        let ty = texPos & (wSz - 1); if (ty < 0) ty = 0;
        texPos += texStep;
        const c = wTex[(ty << 8) | texX];
        const r = ((c & 255) * f + addR) | 0;
        const g = (((c >>> 8) & 255) * f + addG) | 0;
        const b = (((c >>> 16) & 255) * f + addB) | 0;
        data[y * W + x] = (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
      }
    }
  }

  /* ---- enemy billboards (full opaque square pictures, background intact) ---- */
  function drawBillboards(cam, list) {
    if (!list || !list.length) return;
    const W = R.W, H = R.H, data = R.data, zbuf = R.z, tex = TEX.enemy.data, ts = TEX.enemy.size;
    const dirX = Math.cos(cam.ang), dirY = Math.sin(cam.ang);
    const planeX = -dirY * 0.66, planeY = dirX * 0.66;
    const horizon = H / 2 + (cam.bobY || 0);
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const posX = cam.x, posY = cam.y;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.hidden) continue;
      const sx = s.x - posX, sy = s.y - posY;
      const tX = invDet * (dirY * sx - dirX * sy);
      const tY = invDet * (-planeY * sx + planeX * sy);
      if (tY <= 0.08) continue;
      const size = s.size * (s.scale || 1);
      const fullH = H / tY;
      const spriteH = Math.abs(fullH * size);
      const spriteW = spriteH;
      const centerY = horizon + (0.5 - size / 2) * fullH + (s.drop || 0) * fullH;
      const scrX = (W / 2) * (1 + tX / tY);
      const left = scrX - spriteW / 2, right = scrX + spriteW / 2;
      const top = centerY - spriteH / 2;
      let x0 = Math.ceil(left), x1 = Math.floor(right);
      if (x1 < 0 || x0 >= W) continue;
      let y0 = Math.ceil(top), y1 = Math.floor(centerY + spriteH / 2);
      const cy0 = Math.max(0, y0), cy1 = Math.min(H - 1, y1);
      if (cy1 < cy0) continue;
      x0 = Math.max(0, x0); x1 = Math.min(W - 1, x1);
      let f = 1.22 - tY * 0.042; if (f < 0.34) f = 0.34; else if (f > 1) f = 1;
      const inv = 1 - f, addR = 26 * inv, addG = 6 * inv, addB = 10 * inv;
      const flash = s.hitFlash || 0, alpha = s.alpha === undefined ? 1 : s.alpha;
      const uStep = ts / spriteW, vStep = ts / spriteH;
      for (let x = x0; x <= x1; x++) {
        if (zbuf[x] <= tY) continue;
        let tx = ((x + 0.5 - left) * uStep) | 0;
        if (tx < 0) tx = 0; else if (tx >= ts) tx = ts - 1;
        for (let y = cy0; y <= cy1; y++) {
          let ty = ((y + 0.5 - top) * vStep) | 0;
          if (ty < 0) ty = 0; else if (ty >= ts) ty = ts - 1;
          const c = tex[ty * ts + tx];
          const a = (c >>> 24);
          if (a < 8) continue;
          let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
          if (flash > 0) {
            const k = flash * 0.8;
            r = r + (255 - r) * k; g = g + (255 - g) * k; b = b + (255 - b) * k;
          }
          r = r * f + addR; g = g * f + addG; b = b * f + addB;
          const idx = y * W + x;
          if (alpha < 0.999 || a < 250) {
            const d = data[idx];
            const ea = alpha * (a / 255);
            const dr = d & 255, dg = (d >>> 8) & 255, db = (d >>> 16) & 255;
            r = r * ea + dr * (1 - ea); g = g * ea + dg * (1 - ea); b = b * ea + db * (1 - ea);
          }
          data[idx] = (0xFF000000 | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
        }
      }
    }
  }

  /* ------------------------------------------------------------------ world helpers */
  function updateFlowField() {
    const f = G.flow || (G.flow = new Int16Array(MW * MH));
    f.fill(-1);
    const px = clamp(P.x | 0, 0, MW - 1), py = clamp(P.y | 0, 0, MH - 1);
    const q = new Int16Array(MW * MH);
    let h = 0, t = 0;
    const start = py * MW + px;
    f[start] = 0; q[t++] = start;
    while (h < t) {
      const cur = q[h++];
      const cx = cur % MW, cy = (cur / MW) | 0, d = f[cur] + 1;
      if (cx > 0) { const n = cur - 1; if (!WALLS[n] && f[n] < 0) { f[n] = d; q[t++] = n; } }
      if (cx < MW - 1) { const n = cur + 1; if (!WALLS[n] && f[n] < 0) { f[n] = d; q[t++] = n; } }
      if (cy > 0) { const n = cur - MW; if (!WALLS[n] && f[n] < 0) { f[n] = d; q[t++] = n; } }
      if (cy < MH - 1) { const n = cur + MW; if (!WALLS[n] && f[n] < 0) { f[n] = d; q[t++] = n; } }
    }
  }
  function hasLOS(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const steps = Math.ceil(dist / 0.12);
    for (let i = 1; i < steps; i++) {
      const k = i / steps;
      if (isWall(x0 + dx * k, y0 + dy * k)) return false;
    }
    return true;
  }
  /* distance along a ray to the first wall */
  function rayWall(px, py, dx, dy, maxDist) {
    let t = 0;
    while (t < maxDist) {
      t += 0.04;
      if (isWall(px + dx * t, py + dy * t)) return t;
    }
    return maxDist;
  }
  function collideMove(ent, nx, ny, r) {
    let x = ent.x, y = ent.y;
    if (!isWall(nx + Math.sign(nx - x) * r, y) && !isWall(nx + Math.sign(nx - x) * r, y + r * 0.9) && !isWall(nx + Math.sign(nx - x) * r, y - r * 0.9)) x = nx;
    else if (!isWall(nx, y) && !isWall(nx + r, y) && !isWall(nx - r, y)) x = nx;
    if (!isWall(x, ny + Math.sign(ny - y) * r) && !isWall(x + r * 0.9, ny + Math.sign(ny - y) * r) && !isWall(x - r * 0.9, ny + Math.sign(ny - y) * r)) y = ny;
    else if (!isWall(x, ny) && !isWall(x, ny + r) && !isWall(x, ny - r)) y = ny;
    ent.x = x; ent.y = y;
  }

  /* ------------------------------------------------------------------ fx & hud bits */
  function spawnParticles(x, y, z, n, color, power, size) {
    for (let i = 0; i < n; i++) {
      if (G.particles.length > 220) G.particles.shift();
      const a = Math.random() * TAU, sp = rand(0.4, 1) * power;
      G.particles.push({
        x, y, z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rand(0.4, 2.2) * power * 0.7,
        life: rand(0.3, 0.7), max: 0.7, color, size: size || 1
      });
    }
  }
  function showToast(text, kind, dur) {
    dom.toast.textContent = text;
    dom.toast.className = 'show' + (kind ? ' ' + kind : '');
    clearTimeout(G.toastTimer);
    G.toastTimer = setTimeout(() => { dom.toast.className = ''; }, (dur || 1.4) * 1000);
  }
  function showBanner(kicker, title, sub, boss) {
    dom.bannerKicker.textContent = kicker;
    dom.bannerTitle.textContent = title;
    dom.bannerSub.textContent = sub;
    dom.waveBanner.classList.toggle('boss', !!boss);
    dom.waveBanner.classList.remove('show');
    void dom.waveBanner.offsetWidth;
    dom.waveBanner.classList.add('show');
    clearTimeout(G.bannerTimer);
    G.bannerTimer = setTimeout(() => dom.waveBanner.classList.remove('show'), boss ? 2600 : 2000);
  }
  function showHitmarker(kill) {
    dom.hitmarker.classList.add('show');
    dom.hitmarker.classList.toggle('kill', !!kill);
    clearTimeout(G.hitTimer);
    G.hitTimer = setTimeout(() => { dom.hitmarker.classList.remove('show', 'kill'); }, kill ? 240 : 130);
  }
  function setCrosshair(cls, on) {
    if (cls) dom.crosshair.classList.toggle(cls, !!on);
  }
  function updateHUD() {
    dom.hudWave.textContent = 'WAVE ' + pad2(Math.min(5, G.wave + 1)) + '/05';
    dom.hudKills.textContent = 'KILLS ' + pad2(G.kills);
    const hp = Math.max(0, Math.round(P.hp));
    dom.hudHealth.textContent = hp;
    dom.hudHealthBar.style.transform = 'scaleX(' + (hp / MAX_HP).toFixed(3) + ')';
    dom.vitals.classList.toggle('low', hp <= 30);
    dom.hudClip.textContent = pad2(P.clip);
    dom.hudReserve.textContent = pad2(P.reserve);
    dom.hudAmmoBar.style.transform = 'scaleX(' + (P.clip / MAG).toFixed(3) + ')';
    dom.ammoBox.classList.toggle('low', P.clip <= 3 && P.clip > 0);
    dom.ammoBox.classList.toggle('empty', P.clip === 0);
    dom.body.classList.toggle('low-health', hp > 0 && hp <= 30 && G.state === 'playing');
  }
  function showScreen(name) {
    for (const k in dom.screens) dom.screens[k].classList.toggle('active', k === name);
  }
  function setState(state) {
    G.state = state;
    dom.body.dataset.state = state;
    updateHUD();
  }
  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return pad2((s / 60) | 0) + ':' + pad2(s % 60);
  }
  function fillStats(root, data) {
    const cells = root.querySelectorAll('[data-stat]');
    for (const el of cells) {
      const key = el.getAttribute('data-stat');
      if (key in data) el.textContent = data[key];
    }
  }

  /* ------------------------------------------------------------------ combat */
  function accuracy() { return G.shots > 0 ? Math.round(100 * G.hits / G.shots) : 0; }

  function startReload() {
    if (P.reloading || P.clip >= MAG || P.reserve <= 0) return;
    P.reloading = true; P.reloadT = RELOAD_TIME; setCrosshair('reloading', true);
  }
  function finishReload() {
    const need = MAG - P.clip, take = Math.min(need, P.reserve);
    P.clip += take; P.reserve -= take; P.reloading = false; P.reloadT = 0;
    setCrosshair('reloading', false); updateHUD();
  }
  function tryFire() {
    if (G.state !== 'playing' || P.reloading || P.fireCd > 0 || P.dead) return;
    if (P.clip <= 0) {
      if (P.reserve > 0) startReload();
      else showToast('NO AMMO — FIND PICKUPS', 'bone', 1.0);
      return;
    }
    P.clip--; G.shots++; P.fireCd = FIRE_CD; P.recoil = 1; P.flash = 1;
    AU.gunSound();
    setCrosshair('firing', true);
    clearTimeout(G.fireTimer);
    G.fireTimer = setTimeout(() => setCrosshair('firing', false), 90);
    const dx = P.dirX, dy = P.dirY;
    const wallD = rayWall(P.x, P.y, dx, dy, SHOT_RANGE);
    let best = null, bestT = 1e9;
    for (let i = 0; i < G.enemies.length; i++) {
      const e = G.enemies[i];
      if (e.dying || e.age < 0.05) continue;
      const tx = e.x - P.x, ty = e.y - P.y;
      const along = tx * dx + ty * dy;
      if (along <= 0.1 || along > wallD + 0.3) continue;
      const perp = Math.abs(-tx * dy + ty * dx);
      const rr = e.type === 'boss' ? e.r * 1.78 : e.r * 1.78;
      if (perp > rr) continue;
      const entry = Math.max(0, along - Math.sqrt(rr * rr - perp * perp));
      if (entry <= wallD + 0.25 && entry < bestT) { bestT = entry; best = e; }
    }
    if (best) {
      G.hits++;
      best.hp -= 1; best.hitFlash = 1;
      spawnParticles(P.x + dx * bestT, P.y + dy * bestT, 0.58, 3, '#ff6aa6', 1.05, 0.62);
      if (best.hp <= 0) killEnemy(best); else showHitmarker(false);
    } else if (wallD < SHOT_RANGE) {
      spawnParticles(P.x + dx * wallD * 0.97, P.y + dy * wallD * 0.97, 0.56 + rand(-0.12, 0.12), 4, '#ffc78a', 0.95, 0.5);
    }
    if (P.clip === 0 && P.reserve > 0) startReload();
    updateHUD();
  }

  function killEnemy(e) {
    if (e.dying) return;
    e.dying = true; e.deadT = 0; G.kills++;
    spawnParticles(e.x, e.y, e.boss ? 0.7 : 0.55, e.boss ? 30 : 11, '#ff3d81', e.boss ? 2.1 : 1.3, e.boss ? 1.25 : 0.85);
    spawnParticles(e.x, e.y, 0.5, e.boss ? 12 : 4, '#ffe2ec', e.boss ? 1.6 : 0.9, 0.7);
    showHitmarker(true);
    if (e.type === 'boss') {
      G.boss = null; dom.bossBar.classList.remove('show');
      G.pendingWin = 1.7;
      /* the boss going down takes its remaining adds, queued spawns and shots with it */
      G.projectiles.length = 0;
      G.spawnQueue.length = 0;
      if (G.phase === 'intro') G.phase = 'active';
      for (let i = 0; i < G.enemies.length; i++) {
        const o = G.enemies[i];
        if (o !== e && !o.dying) killEnemy(o);
      }
      showToast('TYLER ENDED', 'pink', 1.8);
    } else {
      handleKillVoice();
    }
    updateHUD();
  }
  function handleKillVoice() {
    G.killTimes.push(G.time);
    while (G.killTimes.length && G.time - G.killTimes[0] > 2) G.killTimes.shift();
    if (G.kills === 5) { AU.voiceLine('5 kills.mp3'); return; }
    if (G.kills === 10) { AU.voiceLine('10 kills.mp3'); return; }
    if (G.killTimes.length >= 2 && G.time - (G.lastMultiT || -99) > 3.5 && G.time - G.lastVoiceT > 1.4) {
      G.lastMultiT = G.time; AU.voiceLine('double kill.mp3'); return;
    }
    if (G.time - G.lastVoiceT > 7.5 && !AU.voiceBusy()) {
      AU.voiceLine('single kills/kill-' + (1 + ((Math.random() * 5) | 0)) + '.mp3');
    }
  }

  function damagePlayer(amount) {
    if (G.state !== 'playing' || P.dead || G.pendingWin > 0) return;
    P.hp -= amount; G.damageTaken += amount;
    P.hurtFlash = 1; P.shake = Math.min(1, P.shake + 0.75);
    dom.body.classList.remove('hurt'); void dom.body.offsetWidth; dom.body.classList.add('hurt');
    spawnParticles(P.x, P.y, 0.48, 4, '#ff3d81', 0.75, 0.7);
    if (P.hp <= 0) { P.hp = 0; playerDie(); }
    updateHUD();
  }
  function playerDie() {
    if (P.dead) return;
    P.dead = true;
    releaseLock();
    AU.deathSound(); AU.stopBattle();
    setState('dead');
    fillStats(dom.deathStats, {
      wave: String(Math.min(5, G.wave + 1)), kills: String(G.kills),
      time: fmtTime(G.runTime), accuracy: accuracy() + '%'
    });
    showScreen('dead');
  }
  function winRun() {
    releaseLock();
    AU.stopBattle();
    setState('victory');
    fillStats(dom.victoryStats, {
      kills: String(G.kills), time: fmtTime(G.runTime),
      accuracy: accuracy() + '%', damage: String(Math.round(G.damageTaken))
    });
    showScreen('victory');
  }

  /* ------------------------------------------------------------------ projectiles, pickups, particles */
  function spawnProjectile(x, y, ux, uy, speed, dmg, r) {
    G.projectiles.push({ x, y, vx: ux * speed, vy: uy * speed, dmg, r, life: 4.2, age: 0 });
  }
  function fireProjectile(e, ux, uy) {
    const sx = e.x + ux * (e.r * 0.9), sy = e.y + uy * (e.r * 0.9);
    if (e.type === 'boss') {
      const base = Math.atan2(uy, ux);
      for (const off of [-0.21, 0, 0.21]) spawnProjectile(sx, sy, Math.cos(base + off), Math.sin(base + off), 4.9, 10, 0.13);
    } else {
      spawnProjectile(sx, sy, ux, uy, 5.6, 9, 0.11);
    }
    spawnParticles(sx, sy, 0.52, 2, '#ffa6c8', 0.35, 0.55);
  }
  function updateProjectiles(dt) {
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const p = G.projectiles[i];
      p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if ((G.frame + i) % 2 === 0 && G.particles.length < 210) {
        G.particles.push({ x: p.x, y: p.y, z: 0.52, vx: 0, vy: 0, vz: 0.25, life: 0.22, max: 0.22, color: '#ff4f95', size: 0.7 });
      }
      if (p.age > p.life || isWall(p.x, p.y)) {
        spawnParticles(p.x - p.vx * dt, p.y - p.vy * dt, 0.52, 4, '#ff86b6', 0.7, 0.55);
        G.projectiles.splice(i, 1); continue;
      }
      const dx = P.x - p.x, dy = P.y - p.y;
      if (dx * dx + dy * dy < (0.3 + p.r) * (0.3 + p.r)) {
        G.projectiles.splice(i, 1);
        damagePlayer(p.dmg);
      }
    }
  }
  function refreshPickups() {
    G.pickups.length = 0;
    for (const s of AMMO_SPOTS) G.pickups.push({ x: s[0], y: s[1], type: 'ammo', active: true, phase: Math.random() * TAU, amount: 24 });
    for (const s of HEALTH_SPOTS) G.pickups.push({ x: s[0], y: s[1], type: 'health', active: true, phase: Math.random() * TAU, amount: 25 });
  }
  function updatePickups() {
    for (const p of G.pickups) {
      if (!p.active) continue;
      const dx = P.x - p.x, dy = P.y - p.y;
      if (dx * dx + dy * dy > 0.34) continue;
      if (p.type === 'ammo') {
        if (P.reserve >= MAX_RESERVE) continue;
        P.reserve = Math.min(MAX_RESERVE, P.reserve + p.amount);
        showToast('AMMO +' + p.amount, 'bone', 0.95);
      } else {
        if (P.hp >= MAX_HP) continue;
        P.hp = Math.min(MAX_HP, P.hp + p.amount);
        showToast('HEALTH +' + p.amount, 'bone', 0.95);
        spawnParticles(p.x, p.y, 0.5, 5, '#ffd7b0', 0.65, 0.6);
      }
      p.active = false; updateHUD();
    }
  }
  function updateParticles(dt) {
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i];
      p.life -= dt;
      if (p.life <= 0) { G.particles.splice(i, 1); continue; }
      p.vz -= 4.6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.z < 0.03) { p.z = 0.03; p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6; }
      if (p.vx || p.vy) { if (isWall(p.x, p.y)) { p.vx = 0; p.vy = 0; } }
    }
  }

  /* ------------------------------------------------------------------ player */
  function canStand(x, y, r) {
    return !isWall(x - r, y - r) && !isWall(x + r, y - r) && !isWall(x - r, y + r) && !isWall(x + r, y + r);
  }
  function updatePlayer(dt) {
    if (P.fireCd > 0) P.fireCd = Math.max(0, P.fireCd - dt);
    if (P.recoil > 0) P.recoil = Math.max(0, P.recoil - dt * 8.2);
    if (P.flash > 0) P.flash = Math.max(0, P.flash - dt * 14);
    if (P.hurtFlash > 0) P.hurtFlash = Math.max(0, P.hurtFlash - dt * 1.9);
    if (P.shake > 0) P.shake = Math.max(0, P.shake - dt * 4.4);
    if (P.reloading) { P.reloadT -= dt; if (P.reloadT <= 0) finishReload(); }

    let turn = 0;
    const K = input.keys;
    if (K.ArrowLeft || K.KeyQ) turn -= 1;
    if (K.ArrowRight || K.KeyE) turn += 1;
    let fw = 0, st = 0;
    if (K.KeyW || K.ArrowUp) fw += 1;
    if (K.KeyS || K.ArrowDown) fw -= 1;
    if (K.KeyD) st += 1;
    if (K.KeyA) st -= 1;
    if (input.isTouch) { fw += -touchMove.y; st += touchMove.x; }
    P.ang += turn * TURN_SPEED * dt;
    P.dirX = Math.cos(P.ang); P.dirY = Math.sin(P.ang);
    const mag = Math.hypot(fw, st);
    if (mag > 1) { fw /= mag; st /= mag; }
    const moving = mag > 0.05;
    if (moving) {
      const speed = PLAYER_SPEED * dt * (mag > 1 ? 1 : mag);
      const rX = -P.dirY, rY = P.dirX;
      const vx = (P.dirX * fw + rX * st) * speed, vy = (P.dirY * fw + rY * st) * speed;
      const nx = P.x + vx, ny = P.y + vy;
      if (canStand(nx, P.y, PLAYER_R)) P.x = nx;
      if (canStand(P.x, ny, PLAYER_R)) P.y = ny;
      P.bobT += dt * 10.2;
    }
    P.moving = clamp(P.moving + (moving ? dt * 7 : -dt * 7), 0, 1);
    P.bobAmp = P.moving;
    P.bobY = Math.abs(Math.sin(P.bobT)) * 3.4 * P.bobAmp + P.recoil * 1.2;

    if ((input.mouseDown && (input.locked || input.isTouch || !hadLock)) || input.touchFire || K.Space) tryFire();
    dom.lockHint.classList.toggle('show', G.state === 'playing' && !input.locked && !input.isTouch && G.runTime > 0.5);
  }

  /* ------------------------------------------------------------------ waves & enemies */
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pickSpawns(count) {
    const far = [], near = [];
    for (const s of SPAWNS) {
      ((Math.hypot(s[0] - P.x, s[1] - P.y) >= 5.5) ? far : near).push(s);
    }
    shuffle(far); shuffle(near);
    const out = far.concat(near);
    while (out.length < count) out.push(SPAWNS[(Math.random() * SPAWNS.length) | 0]);
    return out.slice(0, count);
  }
  function spawnEnemy(type, x, y) {
    const e = { type, x, y, age: 0, hitFlash: 0, dying: false, deadT: 0, alpha: 1, drop: 0, scale: 1, sway: Math.random() * TAU };
    if (type === 'boss') {
      e.hp = 24; e.maxHp = 24; e.r = 0.44; e.size = 1.8; e.speed = 0.86; e.shootCd = 1.6; e.atkCd = 1.0;
      G.boss = e; dom.bossBar.classList.add('show');
      spawnParticles(x, y, 0.3, 18, '#ff3d81', 1.7, 0.95);
    } else {
      e.hp = 3; e.maxHp = 3; e.r = 0.27; e.size = 0.96; e.speed = rand(1.12, 1.62); e.shootCd = rand(0.8, 2.3); e.atkCd = 0.6;
      spawnParticles(x, y, 0.3, 6, '#ff3d81', 0.85, 0.8);
    }
    G.enemies.push(e);
  }
  function startWave(index) {
    G.wave = index;
    const W = WAVES[Math.min(index, WAVES.length - 1)];
    G.phase = 'intro'; G.waveT = 0; G.spawnQueue = []; G.boss = null; G.pendingWin = 0;
    dom.bossBar.classList.remove('show');
    refreshPickups();
    if (W.boss) {
      G.spawnQueue.push({ delay: 1.05, x: BOSS_X, y: BOSS_Y, type: 'boss' });
      const adds = [[1.5, 1.5], [19.5, 1.5], [3.5, 5.5], [17.5, 5.5]];
      for (let i = 0; i < W.adds; i++) G.spawnQueue.push({ delay: 2.1 + i * 0.75, x: adds[i][0], y: adds[i][1], type: 'grunt' });
      showBanner(W.kicker, W.title, W.sub, true);
    } else {
      const picks = pickSpawns(W.count);
      for (let i = 0; i < picks.length; i++) G.spawnQueue.push({ delay: 0.75 + i * 0.5, x: picks[i][0], y: picks[i][1], type: 'grunt' });
      showBanner('WAVE ' + pad2(index + 1) + ' / 05', W.title, W.sub, false);
    }
    AU.battleMusic(W.music);
    updateHUD();
  }
  function updateWaves(dt) {
    G.waveT += dt;
    while (G.spawnQueue.length && G.waveT >= G.spawnQueue[0].delay) {
      const q = G.spawnQueue.shift();
      spawnEnemy(q.type, q.x, q.y);
    }
    if (G.phase === 'intro' && G.spawnQueue.length === 0) G.phase = 'active';
    if (G.phase === 'active') {
      if (G.pendingWin > 0) {
        G.pendingWin -= dt;
        if (G.pendingWin <= 0 && G.state === 'playing') { winRun(); return; }
      }
      if (G.enemies.length === 0 && G.spawnQueue.length === 0 && G.pendingWin <= 0) {
        if (G.wave >= WAVES.length - 1) { winRun(); return; }
        G.phase = 'clear'; G.waveT = 0;
        showToast('WAVE CLEARED', 'bone', 1.5);
        P.reserve = Math.min(MAX_RESERVE, P.reserve + 12);
        P.hp = Math.min(MAX_HP, P.hp + 8);
        updateHUD();
      }
    } else if (G.phase === 'clear' && G.waveT >= 2.3) {
      startWave(G.wave + 1);
    }
  }

  const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function updateEnemies(dt) {
    const flow = G.flow;
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 7.5);
      if (e.dying) {
        e.deadT += dt;
        const k = e.deadT / (e.boss ? 1.15 : 0.55);
        e.alpha = Math.max(0, 1 - k * k);
        e.drop = k * k * (e.boss ? 0.5 : 0.95);
        e.scale = 1 - k * 0.3;
        if (k >= 1) G.enemies.splice(i, 1);
        continue;
      }
      if (e.age < 0.4) {
        const k = e.age / 0.4;
        e.drop = (1 - k) * 0.42; e.scale = 0.5 + 0.5 * k;
      } else { e.drop = 0; e.scale = 1; }
      if (e.age < 0.35) continue;

      const dx = P.x - e.x, dy = P.y - e.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      e.atkCd -= dt; e.shootCd -= dt;

      /* separation from other enemies */
      let sepX = 0, sepY = 0;
      for (let j = 0; j < G.enemies.length; j++) {
        if (j === i) continue;
        const o = G.enemies[j];
        if (o.dying) continue;
        const ox = e.x - o.x, oy = e.y - o.y;
        const d2 = ox * ox + oy * oy;
        const minD = (e.r + o.r) * 1.3;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          sepX += ox / d * (minD - d); sepY += oy / d * (minD - d);
        }
      }
      const stopDist = e.type === 'boss' ? 1.25 : 0.8;
      const cx = clamp(e.x | 0, 0, MW - 1), cy = clamp(e.y | 0, 0, MH - 1);
      const cur = flow ? flow[cy * MW + cx] : -1;
      let mx = 0, my = 0, speed = e.speed;
      if (dist > stopDist) {
        mx = dx / dist; my = dy / dist; speed = e.speed;
        if (flow && cur >= 0) {
          let bestD = cur, bx = 0, by = 0;
          for (let d = 0; d < 4; d++) {
            const ox = DIRS4[d][0], oy = DIRS4[d][1];
            if (isWall(cx + ox + 0.5, cy + oy + 0.5)) continue;
            const v = flow[(cy + oy) * MW + (cx + ox)];
            if (v >= 0 && v < bestD) { bestD = v; bx = ox; by = oy; }
          }
          if (bestD < cur) {
            const tx = cx + bx + 0.5 - e.x, ty = cy + by + 0.5 - e.y;
            const tl = Math.hypot(tx, ty) || 1;
            mx = tx / tl; my = ty / tl;
          }
        }
      } else {
        /* in range: small sidestep sway */
        const s = Math.sin(e.age * (e.type === 'boss' ? 0.9 : 2.2) + e.sway);
        mx = -dy / dist * s * 0.45; my = dx / dist * s * 0.45; speed = e.speed;
      }
      mx += sepX * 2.4; my += sepY * 2.4;
      const ml = Math.hypot(mx, my);
      if (ml > 0.01) {
        mx /= ml; my /= ml;
        const step = speed * dt;
        const nx = e.x + mx * step, ny = e.y + my * step;
        if (canStand(nx, e.y, e.r * 0.72)) e.x = nx;
        if (canStand(e.x, ny, e.r * 0.72)) e.y = ny;
      }
      if (G.state !== 'playing' || P.dead) continue;

      /* melee */
      if (dist < stopDist + 0.3 && e.atkCd <= 0) {
        e.atkCd = e.type === 'boss' ? 1.15 : 1.05;
        damagePlayer(e.type === 'boss' ? 15 : 8);
      }
      /* shots */
      if (e.shootCd <= 0 && dist > (e.type === 'boss' ? 1.9 : 2.0) && dist < (e.type === 'boss' ? 17 : 11.5) && hasLOS(e.x, e.y, P.x, P.y)) {
        e.shootCd = e.type === 'boss' ? rand(1.5, 2.0) : rand(1.8, 2.9);
        fireProjectile(e, dx / dist, dy / dist);
      }
    }
  }

  /* ------------------------------------------------------------------ canvas overlay (2D, CSS pixels) */
  const _pp = { x: 0, y: 0, scale: 1, tY: 0, ok: false };
  function camBasis(cam) {
    const dX = Math.cos(cam.ang), dY = Math.sin(cam.ang);
    return { dX, dY, pX: -dY * 0.66, pY: dX * 0.66, inv: 1 / (dX * dX + dY * dY) / 0.66 };
  }
  function projectCss(cam, wx, wy, wz) {
    const c = Math.cos(cam.ang), s = Math.sin(cam.ang);
    const pX = -s * 0.66, pY = c * 0.66;
    const invDet = 1 / (pX * s - c * pY);
    const rx = wx - cam.x, ry = wy - cam.y;
    const tX = invDet * (s * rx - c * ry);
    const tY = invDet * (-pY * rx + pX * ry);
    if (tY <= 0.1) { _pp.ok = false; return _pp; }
    const k = R.vh / R.H, fullH = R.H / tY;
    _pp.x = (R.vw / 2) * (1 + tX / tY);
    _pp.y = (R.vh / 2 + (cam.bobY || 0) * k) + (0.5 - wz) * fullH * k;
    _pp.scale = fullH * k;
    _pp.tY = tY; _pp.ok = true;
    return _pp;
  }
  function inViewZ(px, tY) {
    let col = (px * R.W / R.vw) | 0;
    if (col < 0) col = 0; else if (col >= R.W) col = R.W - 1;
    return R.z[col] > tY - 0.15;
  }

  function drawParticles(cam) {
    const o = ctx;
    for (let i = 0; i < G.particles.length; i++) {
      const p = G.particles[i];
      const s = projectCss(cam, p.x, p.y, p.z);
      if (!s.ok || !inViewZ(s.x, s.tY)) continue;
      const a = clamp(p.life / p.max, 0, 1);
      o.globalAlpha = a;
      o.fillStyle = p.color;
      const r = Math.max(1, p.size * s.scale * 0.028);
      o.fillRect(s.x - r, s.y - r, r * 2, r * 2);
    }
    o.globalAlpha = 1;
  }

  function drawProjectiles(cam) {
    const o = ctx;
    o.save();
    o.globalCompositeOperation = 'lighter';
    for (const p of G.projectiles) {
      const s = projectCss(cam, p.x, p.y, 0.52);
      if (!s.ok || !inViewZ(s.x, s.tY)) continue;
      const r = Math.max(2.5, p.r * s.scale * 1.7);
      const g = o.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 3.2);
      g.addColorStop(0, 'rgba(255,240,248,0.98)');
      g.addColorStop(0.28, 'rgba(255,110,170,0.95)');
      g.addColorStop(0.6, 'rgba(255,40,120,0.42)');
      g.addColorStop(1, 'rgba(255,40,120,0)');
      o.fillStyle = g;
      o.beginPath(); o.arc(s.x, s.y, r * 3.2, 0, TAU); o.fill();
    }
    o.restore();
  }

  function drawPickups(cam) {
    const o = ctx;
    for (const p of G.pickups) {
      if (!p.active) continue;
      const s = projectCss(cam, p.x, p.y, 0.36 + Math.sin(performance.now() * 0.003 + p.phase) * 0.035);
      if (!s.ok || !inViewZ(s.x, s.tY)) continue;
      const half = clamp(s.scale * 0.1, 5, 46);
      const alpha = clamp(1.25 - s.tY * 0.055, 0.35, 1);
      o.save();
      o.globalAlpha = alpha;
      o.translate(s.x, s.y);
      o.shadowColor = p.type === 'ammo' ? 'rgba(255,194,71,0.9)' : 'rgba(255,134,182,0.95)';
      o.shadowBlur = half * 0.9;
      if (p.type === 'ammo') {
        o.fillStyle = '#2a1a0c';
        o.fillRect(-half, -half * 0.72, half * 2, half * 1.44);
        o.shadowBlur = 0;
        o.fillStyle = '#ffc247';
        o.fillRect(-half * 0.78, -half * 0.5, half * 1.56, half * 1.0);
        o.fillStyle = '#2a1a0c';
        for (let i = -1; i <= 1; i++) o.fillRect(i * half * 0.42 - half * 0.08, -half * 0.22, half * 0.16, half * 0.44);
      } else {
        o.fillStyle = '#2a0c18';
        o.fillRect(-half, -half * 0.78, half * 2, half * 1.56);
        o.shadowBlur = 0;
        o.fillStyle = '#fff0f5';
        o.fillRect(-half * 0.8, -half * 0.6, half * 1.6, half * 1.2);
        o.fillStyle = '#ff3d81';
        o.fillRect(-half * 0.18, -half * 0.46, half * 0.36, half * 0.92);
        o.fillRect(-half * 0.46, -half * 0.18, half * 0.92, half * 0.36);
      }
      o.restore();
    }
  }

  function drawGun(cam, st) {
    if (!gunImg) return;
    const o = ctx, W = R.vw, H = R.vh;
    const s = H / 1080;
    const moving = P.moving;
    const bobX = Math.sin(P.bobT * 0.5) * 14 * s * moving + Math.sin(performance.now() * 0.0011) * 3 * s;
    const bobY = Math.abs(Math.cos(P.bobT * 0.5)) * 10 * s * moving + Math.sin(performance.now() * 0.0016) * 2.5 * s;
    const kick = P.recoil * P.recoil;
    const reloadK = P.reloading ? Math.sin(Math.min(1, 1 - P.reloadT / RELOAD_TIME) * Math.PI) : 0;
    const dx = W - 939 * s + bobX + kick * 26 * s;
    const dy = H - 614 * s + bobY - kick * 30 * s + reloadK * 250 * s;
    o.save();
    o.translate(dx + 939 * s * 0.5, dy + 614 * s);
    o.rotate((-kick * 0.045 + reloadK * 0.22 + Math.sin(P.bobT * 0.5) * 0.012 * moving));
    o.drawImage(gunImg, -939 * s * 0.5, -614 * s, 939 * s, 614 * s);
    o.restore();
    if (P.flash > 0.02) {
      const fx = dx + 84 * s, fy = dy + 24 * s;
      const fl = P.flash, R0 = 120 * s * fl;
      o.save();
      o.globalCompositeOperation = 'lighter';
      const g = o.createRadialGradient(fx, fy, 0, fx, fy, R0 * 1.9);
      g.addColorStop(0, 'rgba(255,255,240,0.98)');
      g.addColorStop(0.2, 'rgba(255,214,120,0.9)');
      g.addColorStop(0.5, 'rgba(255,90,60,0.45)');
      g.addColorStop(1, 'rgba(255,40,80,0)');
      o.fillStyle = g;
      o.beginPath(); o.arc(fx, fy, R0 * 1.9, 0, TAU); o.fill();
      o.translate(fx, fy);
      o.rotate(Math.random() * TAU);
      o.fillStyle = 'rgba(255,238,190,0.95)';
      for (let i = 0; i < 5; i++) {
        o.rotate(TAU / 5 + rand(-0.2, 0.2));
        const L = R0 * rand(0.9, 1.65), Wd = R0 * 0.24;
        o.beginPath(); o.moveTo(0, -Wd); o.lineTo(L, 0); o.lineTo(0, Wd); o.closePath(); o.fill();
      }
      o.restore();
    }
  }

  function drawFrame(cam, mode) {
    renderWorld(cam);
    const list = mode === 'menu' ? G.attractEnemies : G.enemies;
    drawBillboards(cam, list);
    fctx.putImageData(R.img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fbuf, 0, 0, R.vw, R.vh);
    if (mode === 'play') {
      drawPickups(cam);
      drawParticles(cam);
      drawProjectiles(cam);
      drawGun(cam);
    }
  }

  /* ------------------------------------------------------------------ flow */
  function releaseLock() {
    input.locked = false;
    input.mouseDown = false;
    try {
      if (document.pointerLockElement === dom.view && document.exitPointerLock) document.exitPointerLock();
    } catch (err) { /* ignore */ }
  }
  function clearFx() {
    clearTimeout(G.bannerTimer); clearTimeout(G.toastTimer); clearTimeout(G.hitTimer);
    dom.waveBanner.classList.remove('show', 'boss');
    dom.toast.className = '';
    dom.hitmarker.classList.remove('show', 'kill');
  }
  function clearCrosshair() {
    dom.crosshair.classList.remove('firing', 'enemy', 'reloading');
  }
  function setHurt(v) {
    dom.body.style.setProperty('--hurt', clamp(v, 0, 1).toFixed(3));
  }
  function resetKeys() {
    input.keys = Object.create(null);
    input.mouseDown = false;
    input.touchFire = false;
  }

  function startRun() {
    releaseLock();
    closeControls();
    clearFx(); clearCrosshair(); resetKeys();
    setHurt(0);
    dom.body.classList.remove('hurt', 'low-health');
    dom.view.style.transform = '';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();

    P.x = 10.5; P.y = 17.5; P.ang = -Math.PI / 2; P.dirX = 0; P.dirY = -1;
    P.hp = MAX_HP; P.clip = MAG; P.reserve = START_RESERVE;
    P.fireCd = 0; P.reloadT = 0; P.reloading = false; P.autoReload = 0;
    P.recoil = 0; P.flash = 0; P.bobT = 0; P.bobY = 0; P.bobAmp = 0; P.moving = 0;
    P.hurtFlash = 0; P.shake = 0; P.dead = false; P.aimEnemy = null; P.walkPhase = 0;

    G.kills = 0; G.shots = 0; G.hits = 0; G.damageTaken = 0;
    G.killTimes = []; G.multikillDone = 0; G.milestone = {};
    G.runTime = 0; G.time = 0; G.pendingWin = 0; G.lastVoiceT = -99;
    G.enemies.length = 0; G.projectiles.length = 0; G.particles.length = 0; G.spawnQueue.length = 0;
    G.boss = null; G.wave = 0; G.phase = 'idle'; G.phaseT = 0; G.flowCell = -1;
    dom.bossBar.classList.remove('show');
    dom.bossFill.style.transform = 'scaleX(1)';
    dom.lockHint.classList.remove('show');

    AU.fade('menu', 0, 0.6);
    setState('playing');
    showScreen('');
    updateFlowField();
    startWave(0);
    AU.voiceLine('play.mp3');
    updateHUD();
    G.frame = 0;
    G.lastT = performance.now();
    requestLock();
  }
  function retry() { startRun(); }

  function pauseGame() {
    if (G.state !== 'playing') return;
    resetKeys();
    dom.lockHint.classList.remove('show');
    dom.view.style.transform = '';
    setState('paused');
    dom.pauseNote.textContent = 'WAVE ' + pad2(Math.min(5, G.wave + 1)) + ' / 05 · ' + G.kills + ' KILLS';
    showScreen('pause');
    AU.pauseBattle();
    releaseLock();
  }
  function resumeGame() {
    if (G.state !== 'paused') return;
    closeControls();
    showScreen('');
    setState('playing');
    AU.resumeBattle();
    G.lastT = performance.now();
    requestLock();
  }

  function quitToMenu() {
    releaseLock();
    clearFx(); clearCrosshair(); resetKeys();
    setHurt(0);
    dom.body.classList.remove('hurt', 'low-health');
    dom.lockHint.classList.remove('show');
    dom.view.style.transform = '';
    AU.stopBattle();
    AU.menuMusic(false);
    if (AU.voice) { try { AU.voice.pause(); } catch (err) { /* ignore */ } }
    G.enemies.length = 0; G.projectiles.length = 0; G.particles.length = 0; G.spawnQueue.length = 0;
    G.boss = null; G.pendingWin = 0; G.phase = 'idle'; G.wave = 0;
    dom.bossBar.classList.remove('show');
    dom.bossFill.style.transform = 'scaleX(1)';
    buildAttract();
    setState('menu');
    showScreen('menu');
    G.lastT = performance.now();
  }

  /* ------------------------------------------------------------------ controls modal */
  function openControls() {
    dom.controlsModal.classList.add('open');
    if (dom.btnCloseControls && dom.btnCloseControls.focus) { try { dom.btnCloseControls.focus(); } catch (err) { /* ignore */ } }
  }
  function closeControls() {
    dom.controlsModal.classList.remove('open');
  }

  /* ------------------------------------------------------------------ attract mode (title backdrop) */
  const ATTRACT_BASE = [
    { x: 10.5, y: 4.9, size: 2.05, phase: 0.0 },
    { x: 7.9, y: 6.6, size: 1.0, phase: 1.3 },
    { x: 13.2, y: 6.4, size: 1.0, phase: 2.4 },
    { x: 10.4, y: 8.1, size: 1.02, phase: 3.1 }
  ];
  function buildAttract() {
    G.attractEnemies = ATTRACT_BASE.map((b) => ({
      type: 'grunt', x: b.x, y: b.y, baseY: b.y, size: b.size, phase: b.phase,
      hitFlash: 0, alpha: 1, drop: 0, scale: 1, dying: false
    }));
    M.x = 10.5; M.y = 11.0; M.ang = -Math.PI / 2 + 0.18;
    M.dirX = Math.cos(M.ang); M.dirY = Math.sin(M.ang);
    M.bobY = 0; M.bobAmp = 0; M.bobT = 0; M.recoil = 0; M.flash = 0; M.reloading = false; M.reloadT = 0;
    G.menuT = 0;
  }
  function tickAttract(dt) {
    G.menuT += dt;
    const t = G.menuT;
    M.x = 10.5 + Math.sin(t * 0.21) * 2.4;
    M.y = 11.0 + Math.sin(t * 0.13 + 1.1) * 0.18;
    M.ang = -Math.PI / 2 + Math.sin(t * 0.27 + 0.4) * 0.2;
    M.dirX = Math.cos(M.ang); M.dirY = Math.sin(M.ang);
    M.bobY = Math.sin(t * 0.9) * 0.6;
    const list = G.attractEnemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      e.y = e.baseY + Math.sin(t * 0.55 + e.phase) * 0.14;
      e.drop = Math.sin(t * 0.8 + e.phase) * 0.018;
      e.hitFlash = 0;
    }
    drawFrame(M, 'menu');
  }

  /* ------------------------------------------------------------------ boot & loading */
  const LOAD_MS = 2400;
  let loadingStart = 0;
  let assetsDone = false, assetsFailed = false, loadingFinished = false;

  function clearLoadingTimers() {
    for (const id of G.loadingTimers) { clearInterval(id); clearTimeout(id); }
    G.loadingTimers.length = 0;
  }

  function enterMenu() {
    if (document.activeElement && document.activeElement.blur) { try { document.activeElement.blur(); } catch (err) { /* ignore */ } }
    buildAttract();
    setState('menu');
    showScreen('menu');
    G.lastT = performance.now();
  }

  function showFatal(err) {
    clearLoadingTimers();
    AU.stopLoadingMusic();
    setState('fatal');
    showScreen('fatal');
    dom.fatalMessage.textContent = (err && err.message) ? err.message : 'The game assets failed to load.';
  }

  function tickLoading() {
    if (loadingFinished || assetsFailed) return;
    const k = clamp((performance.now() - loadingStart) / LOAD_MS, 0, 1);
    const eased = k * k * (3 - 2 * k);
    const fill = assetsDone ? eased : Math.min(eased, 0.9);
    dom.loadingFill.style.transform = 'scaleX(' + fill.toFixed(3) + ')';
    dom.loadingStatus.textContent = k < 0.34 ? 'WAKING THE ARENA' : k < 0.68 ? 'SUMMONING TYLER' : k < 1 ? 'LOADING THE ARTILLERY' : 'READY';
    if (assetsDone && k >= 1) {
      loadingFinished = true;
      dom.loadingFill.style.transform = 'scaleX(1)';
      clearLoadingTimers();
      G.loadingTimers.push(setTimeout(() => {
        AU.stopLoadingMusic();
        TEX.ready = true;
        AU.menuMusic(true);
        enterMenu();
      }, 260));
    }
  }

  function beginBoot() {
    if (G.bootStarted) return;
    G.bootStarted = true;
    resetKeys();
    if (document.activeElement && document.activeElement.blur) { try { document.activeElement.blur(); } catch (err) { /* ignore */ } }
    AU.init();
    setState('loading');
    showScreen('loading');
    loadingStart = performance.now();
    assetsDone = false; assetsFailed = false; loadingFinished = false;
    dom.loadingFill.style.transform = 'scaleX(0)';
    dom.loadingStatus.textContent = 'WAKING THE ARENA';
    AU.loadingMusic();
    G.loadingTimers.push(setInterval(tickLoading, 40));
    tickLoading();
    loadAssets().then(() => {
      if (assetsFailed) return;
      assetsDone = true;
      tickLoading();
    }).catch((err) => {
      assetsFailed = true;
      showFatal(err);
    });
  }

  /* ------------------------------------------------------------------ wiring */
  function onClick(el, fn) {
    if (!el) return;
    el.addEventListener('click', (e) => {
      e.preventDefault();
      if (el.disabled) return;
      if (el.blur) { try { el.blur(); } catch (err) { /* ignore */ } }
      fn(e);
    });
  }

  onClick(dom.btnBoot, beginBoot);
  onClick(dom.btnPlay, startRun);
  onClick(dom.btnHow, openControls);
  onClick(dom.btnCloseControls, closeControls);
  onClick(dom.btnResume, resumeGame);
  onClick(dom.btnRestart, retry);
  onClick(dom.btnQuit, quitToMenu);
  onClick(dom.btnRetry, retry);
  onClick(dom.btnAgain, retry);
  onClick(dom.btnTitleDeath, quitToMenu);
  onClick(dom.btnTitleWin, quitToMenu);

  dom.controlsModal.addEventListener('click', (e) => {
    if (e.target === dom.controlsModal) closeControls();
  });
  window.addEventListener('keydown', (e) => {
    if (G.state === 'boot' && !G.bootStarted && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) {
      e.preventDefault();
      beginBoot();
    }
  });
  window.addEventListener('resize', () => {
    if (TEX.ready) setupRenderer();
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(() => { if (TEX.ready) setupRenderer(); }, 120);
  });

  /* ------------------------------------------------------------------ main loop */
  function drawBossBar() {
    const boss = G.boss && !G.boss.dying && G.state === 'playing' ? G.boss : null;
    dom.bossBar.classList.toggle('show', !!boss);
    if (boss) {
      const f = clamp(boss.hp / boss.maxHp, 0, 1);
      dom.bossFill.style.transform = 'scaleX(' + f.toFixed(3) + ')';
    }
  }

  function stepPlaying(dt, now) {
    G.time += dt; G.runTime += dt; G.frame++;
    const cell = (P.y | 0) * MW + (P.x | 0);
    if (cell !== G.flowCell || G.frame % 8 === 0) { updateFlowField(); G.flowCell = cell; }

    updatePlayer(dt);
    if (G.state === 'playing') updateWaves(dt);
    if (G.state === 'playing') updateEnemies(dt);
    if (G.state === 'playing') {
      updateProjectiles(dt);
      updatePickups();
      updateParticles(dt);
    }
    if (G.state === 'playing') {
      drawBossBar();
      const low = P.hp > 0 && P.hp <= 30 ? 0.2 + 0.12 * Math.sin(now * 0.006) : 0;
      setHurt(P.hurtFlash * 0.85 + low);
      if (P.shake > 0.02) {
        const s = P.shake;
        dom.view.style.transform = 'translate(' + (Math.sin(now * 0.071) * s * 7).toFixed(1) + 'px,' + (Math.cos(now * 0.093) * s * 5).toFixed(1) + 'px)';
      } else if (dom.view.style.transform) {
        dom.view.style.transform = '';
      }
      updateHUD();
    } else {
      dom.lockHint.classList.remove('show');
      dom.bossBar.classList.remove('show');
      if (dom.view.style.transform) dom.view.style.transform = '';
      setHurt(P.hurtFlash * 0.5);
      if (dom.body.classList.contains('low-health')) dom.body.classList.remove('low-health');
    }
    drawFrame(P, 'play');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!TEX.ready) return;
    const dt = clamp((now - G.lastT) / 1000, 0, 0.05);
    G.lastT = now;
    const state = G.state;

    if (state === 'menu') {
      tickAttract(dt);
      return;
    }
    if (state === 'playing') {
      stepPlaying(dt, now);
      return;
    }
    if (state === 'dead' || state === 'victory') {
      updateParticles(dt);
      if (P.hurtFlash > 0) P.hurtFlash = Math.max(0, P.hurtFlash - dt * 1.6);
      if (P.shake > 0) P.shake = Math.max(0, P.shake - dt * 4.4);
      if (P.recoil > 0) P.recoil = Math.max(0, P.recoil - dt * 8.2);
      if (P.flash > 0) P.flash = Math.max(0, P.flash - dt * 9);
      if (dom.view.style.transform) dom.view.style.transform = '';
      drawBossBar();
      setHurt(0);
      drawFrame(P, 'play');
      return;
    }
    if (state === 'paused') {
      drawFrame(P, 'play');
    }
  }

  /* ------------------------------------------------------------------ boot the shell */
  function init() {
    try {
      setupRenderer();
      dom.bootLabel.textContent = 'CLICK TO BEGIN';
      dom.btnBoot.disabled = false;
      setState('boot');
      showScreen('boot');
      if (ctx) { ctx.fillStyle = '#080403'; ctx.fillRect(0, 0, dom.view.width, dom.view.height); }
      G.lastT = performance.now();
      requestAnimationFrame(frame);
    } catch (err) {
      showFatal(err);
    }
  }

  /* debug / test hook (harmless in production) */
  window.__ETS = { G, P, M, AU, input, R, TEX, startRun, retry, pauseGame, resumeGame, quitToMenu, startWave, spawnEnemy, killEnemy, winRun, damagePlayer, playerDie, beginBoot };

  init();
})();

