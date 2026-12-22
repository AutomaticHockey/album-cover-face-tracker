import { levels } from './analyse.js';
import { Beat, Listener } from './beat.js';
import { Clip, canRecord, canSave, savePhoto } from './capture.js';
import { EFFECTS, KIND, lookFromBlob, makeScene, makeSticker, photos, setEffect, study, wholeCover } from './covers.js';
import { openCutter } from './cutter.js';
import { Gestures, coverFit } from './gestures.js';
import { FLIP, Pace, around, flip, frameYou, land } from './motion.js';
import { Renderer } from './renderer.js';
import { readYou } from './scene.js';
import { PLACES, SIZES, Swing, arrange, follow, readFace, transplant } from './stickers.js';
import { STYLES } from './styles.js';
import { Tracker } from './tracker.js';

const $ = id => document.getElementById(id);
const video = $('cam'), hint = $('hint'), bar = $('bar');
const MAX_CLIP = 3 * 60 * 1000;
const MAX_PANELS = 3, MAX_STICKERS = 3, MAX_SCENES = 6;

const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const load = k => { try { return localStorage.getItem(k); } catch { return null; } };

const state = {
  look: null, panels: [], facing: 'user',
  smooth: load('quality') === 'smooth',
  auto: true, music: load('music') === 'on', turn: null, view: null, peek: 0, face: null, faceTime: 0, wearing: false,
  running: false, frame: 0, stamp: 0, person: false,
};
const looks = {
  photo: [],
  builtin: STYLES.map((s, i) => ({ kind: i, name: s.name, sub: s.side })),
};
const allLooks = () => [...looks.photo, ...looks.builtin];
state.look = looks.builtin[0];
const gestures = new Gestures(), swing = new Swing(), pace = new Pace();
let ears = null, beat = new Beat(), clip = null, counting = null, photoWanted = null;
let renderer, tracker, hintTimer, idleTimer, lastVideoTime = -1, opening = null;

function say(text, ms = 1400) {
  hint.textContent = text; hint.classList.add('on');
  clearTimeout(hintTimer);
  if (ms) hintTimer = setTimeout(() => hint.classList.remove('on'), ms);
}

function wakeBar() {
  for (const e of [bar, $('shutter')]) e.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { for (const e of [bar, $('shutter')]) e.classList.add('idle'); }, 4000);
}

function closeCamera() {
  video.srcObject?.getTracks().forEach(t => t.stop());
  video.srcObject = null;
}

function openCamera() {
  // One at a time: resuming the app can ask twice.
  return opening ??= (async () => {
    closeCamera();
    const size = state.smooth ? { width: { ideal: 640 }, height: { ideal: 360 } }
                              : { width: { ideal: 1280 }, height: { ideal: 720 } };
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: state.facing, frameRate: { ideal: 30 }, ...size },
    });
    await video.play();
    lastVideoTime = -1; gestures.reset();
  })().finally(() => { opening = null; });
}

function explain(e) {
  if (e?.name === 'NotAllowedError') return 'Camera access is off. Allow it in your phone settings, then try again.';
  if (e?.name === 'NotFoundError') return 'No camera found on this device.';
  if (e?.name === 'NotReadableError') return 'Another app is using the camera. Close it and try again.';
  return 'Could not start: ' + (e?.message ?? e);
}

/** Studies a cover the first time it is used: who is on it, their colours, and what is behind them. */
async function studyPerson(look) {
  if (!tracker || look.studied) return;
  look.studied = true;
  const clock = () => state.stamp += 1;
  try {
    let mask;
    tracker.findPerson(look.image, clock(), (d, w, h) => { mask = [Float32Array.from(d), w, h]; });
    if (!mask) return;
    const [d, w, h] = mask;
    study(look, (u, v) => d[Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))]);
    await tracker.loadFace();
    look.scene = await makeScene(look, d, w, h, tracker.facesOn(look.image, clock));
    // Rebuilt backgrounds are big, so only the most recent few are kept.
    scenes.push(look);
    while (scenes.length > MAX_SCENES) {
      const old = scenes.find(l => l !== state.look && !state.panels.some(p => p.look === l)); if (!old) break;
      forgetScene(old);
    }
    if (look === state.look) drawBar();
  } catch (e) { console.warn('Could not study cover', e); }
}
const scenes = [];
function forgetScene(look) {
  if (scenes.includes(look)) scenes.splice(scenes.indexOf(look), 1);
  renderer?.forgetScene(look.scene); look.scene = null; look.studied = false;
}
const starring = look => !!look.scene && !look.shown;

// Brightness range of you on camera, checked a couple of times a second.
const probe = document.createElement('canvas'); probe.width = 48; probe.height = 27;
const probeCtx = probe.getContext('2d', { willReadFrequently: true });
const range = [.05, .9];
function measure(mask, w, h) {
  probeCtx.drawImage(video, 0, 0, 48, 27);
  const found = levels(probeCtx.getImageData(0, 0, 48, 27).data, i => {
    const x = i % 48, y = (i - x) / 48;
    return mask[Math.floor((y + .5) / 27 * h) * w + Math.floor((x + .5) / 48 * w)] > .6;
  });
  if (found) for (const i of [0, 1]) range[i] += (found[i] - range[i]) * .35;
}

// A closer look around your face: your skin tone, and the light on your skin, hair and clothes.
const near = document.createElement('canvas'); near.width = near.height = 64;
const nearCtx = near.getContext('2d', { willReadFrequently: true });
const you = { skin: [.62, .46, .38], zones: [[.12, .8], [.04, .4], [.05, .7]], face: null, seen: 0 };
function readCloseUp(mask, mw, mh, fit) {
  const f = state.face, W = video.videoWidth, H = video.videoHeight; if (!f) return;
  // The face is tracked in screen pixels; the camera picture may be mirrored and cropped.
  const sx = f.x / innerWidth, cx = (((fit.mirror ? 1 - sx : sx) - .5) * fit.sx + .5) * W, cy = ((f.y / innerHeight - .5) * fit.sy + .5) * H;
  const fw = f.width / innerWidth * fit.sx * W, side = fw * 3, x0 = cx - side / 2, y0 = cy - side * .42;
  nearCtx.fillStyle = '#000'; nearCtx.fillRect(0, 0, 64, 64); nearCtx.drawImage(video, x0, y0, side, side, 0, 0, 64, 64);
  const at = i => [x0 + (i % 64 + .5) / 64 * side, y0 + ((i / 64 | 0) + .5) / 64 * side];
  const found = readYou(nearCtx.getImageData(0, 0, 64, 64).data, i => {
    const [x, y] = at(i); return x >= 0 && y >= 0 && x < W && y < H && mask[Math.floor(y / H * mh) * mw + Math.floor(x / W * mw)] > .7;
  }, i => { const [x, y] = at(i); return [(x - cx) / fw, (y - cy) / fw]; });
  if (!found) return;
  const k = you.seen++ ? .2 : 1, ease = (a, b) => a + (b - a) * k;
  you.skin = you.skin.map((v, i) => ease(v, found.skin[i]));
  you.zones = you.zones.map((z, i) => found.zones[i] ? z.map((v, q) => ease(v, found.zones[i][q])) : z);
}

const SIZE_NAMES = ['Small', 'Medium', 'Large', 'Huge'];
/** Keeps the dock in step with the current cover. */
function drawBar() {
  const look = state.look, t = look.stickers?.at(-1);
  paint($('now'), look, 132);
  $('now-name').textContent = look.name;
  $('b-effect').hidden = look.kind !== KIND.photo; $('b-star').hidden = !look.scene; $('b-place').hidden = $('b-size').hidden = !t;
  const show = (id, v) => { $(id).querySelector('b').textContent = v; };
  show('b-effect', look.effect ?? ''); show('b-star', look.shown ? 'Shown' : 'Removed'); show('b-quality', state.smooth ? 'Low' : 'High'); show('b-music', state.music ? 'On' : 'Off');
  if (t) { show('b-place', t.place); show('b-size', SIZE_NAMES[SIZES.indexOf(t.size)] ?? 'Medium'); }
}

function choose(look, quiet) {
  if (look !== state.look && state.box) state.turn = { from: state.look, at: performance.now() };
  state.look = look;
  drawBar();
  if (look.kind === KIND.photo) studyPerson(look);
  if (!quiet) say(look.name);
}

function nextStyle() {
  const all = allLooks();
  choose(all[(all.indexOf(state.look) + 1) % all.length]);
}

/** Real covers keep their own shape; the built-in looks fill the frame. */
function place(box, look) {
  const r = look.image
    ? wholeCover(box, look.image.width / look.image.height, innerWidth, innerHeight) : box;
  return { x: r.x, y: r.y, w: r.w, h: r.h, look };
}

function stamp(box) {
  state.panels.push({ ...place(box, state.look), born: performance.now(), out: state.peek });
  if (state.panels.length > MAX_PANELS) state.panels.shift();
  nextStyle();
  state.turn = null; // the next cover is a fresh one, not the back of this one
}

function tick(now) {
  if (!state.running) return;
  requestAnimationFrame(tick);
  // Nothing to see behind the full-screen pages, so save the battery.
  if (!$('sheet').hidden || !$('cutter').hidden) return;
  if (video.readyState < 2 || !video.videoWidth) return;
  const aspect = innerWidth / innerHeight;
  const fit = coverFit(video.videoWidth / video.videoHeight, aspect, state.facing === 'user');

  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    state.frame++;
    // MediaPipe needs timestamps that always increase.
    state.stamp = Math.max(state.stamp + 1, Math.round(now));
    const turn = state.smooth ? state.frame % 2 : -1;
    if (turn !== 1) {
      const hands = tracker.findHands(video, state.stamp).map(h => h.map(fit.toScreen));
      state.hands = hands.length;
      const r = gestures.update(hands, now, aspect);
      state.box = r.box; state.hot = r.pinched;
      for (const e of r.events) e === 'stamp' ? stamp(r.box) : nextStyle();
    }
    if (turn !== 1 && state.wearing) {
      const seen = readFace(tracker.findFace(video, ++state.stamp), video.videoWidth, video.videoHeight, fit.toScreen, innerWidth, innerHeight);
      if (seen) { state.face = follow(state.face, seen, Math.min(100, now - state.faceTime)); state.faceTime = now; }
      else if (now - state.faceTime > 500) state.face = null; // ride out brief losses
    }
    if (turn !== 0 && (state.box || state.panels.length)) {
      tracker.findPerson(video, ++state.stamp, (d, w, h) => {
        renderer.uploadMask(d, w, h);
        if (state.frame % 15 < 2 && state.look.kind === KIND.photo) measure(d, w, h);
        if (state.starring && (state.frame % 6 < 2 || !you.seen)) readCloseUp(d, w, h, fit);
      });
      state.person = true;
    }
  }

  // Until the first cutout is ready there is nothing to put in a cover.
  const live = state.box && state.person ? place(state.box, state.look) : null;
  const pulse = ears ? beat.feed(ears.level(), now) : 0;
  // Dropped sleeves land, everything breathes with the beat, and a held one turns over to the next.
  const panels = state.panels.map(p => around(p, land(now - (p.born ?? -1e9)) * (1 + .022 * pulse)));
  if (live) {
    let shown = live;
    const since = state.turn ? now - state.turn.at : FLIP;
    if (since < FLIP) {
      const f = flip(since);
      shown = around(f.turned ? live : place(state.box, state.turn.from), f.width, 1 + .04 * (1 - f.width));
    } else state.turn = null;
    panels.push(around(shown, 1 + .022 * pulse));
  }
  for (const p of panels) p.star = starring(p.look);
  state.starring = panels.some(p => p.star && p.look.scene.strips);
  state.wearing = state.starring || panels.some(p => p.look.stickers?.length);
  if (state.wearing && !tracker.face) tracker.loadFace().catch(e => console.warn('Face tracking unavailable', e));
  const dt = Math.min(100, now - (state.last ?? now)); state.last = now;
  const lean = swing.step(state.wearing ? state.face : null, dt);
  // You, as framed inside each cover. Dropped covers remember their framing; the held one has its own.
  for (const p of panels) {
    const s = p.star && p.look.scene.slot, keep = state.panels[panels.indexOf(p)] ?? state; p.view = null;
    if (!s || !state.face) continue;
    const r = { x: p.x * innerWidth, y: p.y * innerHeight, w: p.w * innerWidth, h: p.h * innerHeight };
    keep.view = frameYou(keep.view, state.face, r, s, dt); p.view = { ...keep.view, x: state.face.x, y: state.face.y };
    p.face = { ...state.face, x: state.face.x + p.view.dx, y: state.face.y + p.view.dy, width: state.face.width * p.view.zoom };
  }
  for (const p of panels) {
    const face = p.face ?? state.face, own = p.star && state.face && p.look.scene.extras;
    p.worn = state.face && p.look.stickers?.map(t => ({
      sticker: t, quads: arrange(t.place, t.size, t.image.width / t.image.height, face, now, lean).map(q => ({ ...q, w: q.w * (1 + .10 * pulse), h: q.h * (1 + .10 * pulse) })),
    }));
    if (own) p.worn = [{ sticker: own, quads: transplant(p.look.scene.face, p.look.image.width / p.look.image.height, face, p.look.scene.window ? 0 : lean * .25) }, ...p.worn];
  }
  // The record peeks out as you pinch, then slides out once you let the cover go.
  state.peek += ((state.hot && live ? .3 : 0) - state.peek) * (1 - Math.exp(-dt / 70));
  for (const p of state.panels) p.out += (1 - p.out) * (1 - Math.exp(-dt / 190));
  if (live) panels.at(-1).out = state.turn ? 0 : state.peek;
  const frame = live && !clip && !photoWanted && { x: live.x, y: live.y, w: live.w, h: live.h, hot: state.hot };
  you.face = state.face;
  renderer.draw(video, fit, panels, frame, now, range, pulse, you);
  // The picture only exists until the browser shows it, so a photo has to be taken right here.
  if (photoWanted) { const done = photoWanted; photoWanted = null; $('stage').toBlob(done, 'image/jpeg', .94); }
  if (clip) $('clock').textContent = clockText(now - clip.from);
  if (clip && now - clip.from > MAX_CLIP) stopClip();
  if (state.auto && !clip && pace.step(now) && renderer.maxScale > .8) renderer.maxScale = Math.max(.75, Math.min(renderer.maxScale, devicePixelRatio) * .8);
}

$('start').onclick = async () => {
  const button = $('start'), note = $('note');
  button.disabled = true; note.className = '';
  try {
    note.textContent = 'Starting the camera…';
    // The built-in covers draw their titles with these.
    await Promise.allSettled(['400 40px Shrikhand', '900 40px Hanken'].map(f => document.fonts.load(f)));
    renderer ??= new Renderer($('stage'));
    renderer.maxScale = state.smooth ? 1 : 1.5;
    await openCamera();
    note.textContent = 'Loading hand tracking…';
    tracker ??= await Tracker.load();
    if (state.look.kind === KIND.photo) studyPerson(state.look);
    tracker.loadFace().catch(e => console.warn('Face tracking unavailable', e));
    if (state.music) await listen().catch(e => { state.music = false; console.warn(e); });
    drawBar();
    $('intro').hidden = true; bar.hidden = false; $('shutter').hidden = !canSave; $('b-record').hidden = !canRecord;
    state.running = true;
    wakeBar(); say('Hold up both hands', 3500);
    requestAnimationFrame(tick);
  } catch (e) {
    console.error(e); closeCamera();
    note.textContent = explain(e); note.className = 'err';
    button.textContent = 'Try again';
  }
  button.disabled = false;
};

const reopen = async message => {
  try { await openCamera(); if (message) say(message); }
  catch (e) { say(explain(e), 6000); }
};

async function listen() {
  ears?.close(); ears = null;
  const e = new Listener();
  try { await e.open(); } catch (err) { e.close(); throw err; }
  ears = e; beat = new Beat();
}
$('b-music').onclick = async () => {
  if (state.music) { state.music = false; ears?.close(); ears = null; say('Music off'); }
  else {
    try { await listen(); state.music = true; say('Play something loud', 2200); }
    catch (e) {
      say(e?.name === 'NotAllowedError' ? 'Allow the microphone in your phone settings' : 'The microphone is not available', 3500);
    }
  }
  save('music', state.music ? 'on' : 'off'); drawBar();
};

// ---- Photos and clips. Your hands are busy, so both count down first.
const clockText = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/** Resolves true after 3, 2, 1, or false if tapped away. */
function countdown() {
  const box = $('count'); let n = 3;
  hint.classList.remove('on');
  box.textContent = n; box.hidden = false;
  return new Promise(done => {
    const end = ok => { clearInterval(timer); box.hidden = true; counting = null; done(ok); };
    const timer = setInterval(() => { if (--n) box.textContent = n; else end(true); }, 1000);
    counting = () => end(false);
  });
}
$('count').onclick = () => counting?.();
$('b-photo').onclick = async () => {
  if (counting || clip || !(await countdown())) return;
  try {
    const blob = await new Promise((ok, no) => { photoWanted = b => b ? ok(b) : no(new Error('Could not take the photo.')); });
    await savePhoto(blob); say('Photo saved to your gallery', 2200);
  } catch (e) { say(e.message, 4000); }
};
$('b-record').onclick = async () => {
  if (clip) return stopClip();
  if (counting || !(await countdown())) return;
  try {
    clip = new Clip($('stage')); clip.from = performance.now();
    $('shutter').classList.add('on'); $('clock').hidden = false; $('clock').textContent = '0:00';
    $('b-record').setAttribute('aria-label', 'Stop recording');
    bar.classList.add('idle');
  } catch (e) { clip = null; say(e.message, 4000); }
};
async function stopClip() {
  const c = clip; if (!c) return;
  clip = null;
  $('shutter').classList.remove('on'); $('clock').hidden = true; $('b-record').setAttribute('aria-label', 'Record a clip');
  wakeBar(); say('Saving…', 0);
  try { await c.stop(); say('Clip saved to your gallery', 2200); } catch (e) { say(e.message, 4000); }
}

$('b-style').onclick = nextStyle;
$('b-effect').onclick = () => {
  const look = state.look;
  if (look.kind !== KIND.photo) return;
  setEffect(look, EFFECTS[(EFFECTS.indexOf(look.effect) + 1) % EFFECTS.length]);
  drawBar();
  remember(look);
};
$('b-star').onclick = () => {
  state.look.shown = !state.look.shown;
  drawBar(); remember(state.look);
};
const remember = look => photos.update(look).catch(e => console.warn('Could not save cover', e));
// Both act on the cut-out added last.
$('b-place').onclick = () => {
  const t = state.look.stickers?.at(-1); if (!t) return;
  t.place = PLACES[(PLACES.indexOf(t.place) + 1) % PLACES.length];
  drawBar(); remember(state.look);
};
$('b-size').onclick = () => {
  const t = state.look.stickers?.at(-1); if (!t) return;
  t.size = SIZES[(SIZES.indexOf(t.size) + 1) % SIZES.length];
  drawBar(); remember(state.look);
};

async function cutFrom(look) {
  $('sheet').hidden = true;
  const piece = await openCutter(look.image);
  if (!piece) { $('sheet').hidden = false; return; }
  look.stickers.push(await makeSticker(piece));
  if (look.stickers.length > MAX_STICKERS) renderer?.forgetSticker(look.stickers.shift());
  forgetScene(look); // the cut-out has to come off the cover too
  remember(look); choose(look, true); wakeBar();
  say('Tap “Wear on” to move it', 3500);
}
$('b-clear').onclick = () => { state.panels = []; say('Cleared'); };
$('b-flip').onclick = () => { state.facing = state.facing === 'user' ? 'environment' : 'user'; reopen(); };
$('b-quality').onclick = () => {
  state.smooth = !state.smooth;
  save('quality', state.smooth ? 'smooth' : 'sharp');
  renderer.maxScale = state.smooth ? 1 : 1.5;
  drawBar();
  reopen(state.smooth ? 'Runs smoother' : 'Looks sharper');
};
addEventListener('pointerdown', wakeBar);

// ---- Covers screen
const make = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
};

/** Draws a cover small. Built-in ones get a sketch of what their shader does. */
function paint(c, look, n) {
  const g = c.getContext('2d');
  if (look.image) {
    const { width: w, height: h } = look.image, k = n / Math.max(w, h);
    c.width = w * k; c.height = h * k;
    g.imageSmoothingQuality = 'high'; g.drawImage(look.image, 0, 0, c.width, c.height);
    return;
  }
  c.width = c.height = n;
  const [ground, ink, title] = [['#f2e6c7', '#ed6b4d', '#0d454d'], ['#1a0838', '#6b29c7', '#fa6ba8'], ['#05191d', '#16515a', '#ccfa6b']][look.kind];
  g.fillStyle = ground; g.fillRect(0, 0, n, n); g.fillStyle = g.strokeStyle = ink;
  if (look.kind === 0) for (let i = 0; i < 18; i++) {
    const a = i * Math.PI / 9; g.beginPath(); g.moveTo(n / 2, n * .58);
    g.arc(n / 2, n * .58, n, a, a + Math.PI / 18); g.fill();
  }
  if (look.kind === 1) for (let i = 1; i < 9; i++) { g.lineWidth = n * .035; g.beginPath(); g.arc(n / 2, n * .5, i * n * .085, 0, 7); g.stroke(); }
  if (look.kind === 2) for (let i = 0; i < 12; i++) g.fillRect((i * 37 % 100) / 100 * n, (i * 53 % 80 + 12) / 100 * n, n * .16, n * .09);
  g.fillStyle = title; g.textBaseline = 'top';
  look.name.split(' ').forEach((w, i) => {
    const face = px => look.kind ? `800 ${px}px Hanken,sans-serif` : `400 ${px}px Shrikhand,serif`;
    g.font = face(n * .27);
    g.font = face(Math.min(n * .27, n * .27 * n * .86 / g.measureText(w).width));
    g.fillText(w, n * .07, n * (.07 + i * .25));
  });
}

function tile(look) {
  const box = make('div', 'sleeve' + (look === state.look ? ' on' : ''));
  const pick = make('button', 'pick'), art = make('canvas');
  pick.setAttribute('aria-label', 'Use ' + look.name);
  paint(art, look, 420); pick.append(make('span', 'disc'), art);
  pick.onclick = () => { choose(look); closeSheet(); };
  box.append(pick, make('span', 'name', look.name));
  if (look.kind !== KIND.photo) return box;

  const cut = make('button', 'plain', 'Cut out'), drop = make('button', 'bin', 'Remove'), acts = make('div', 'acts');
  cut.onclick = () => cutFrom(look);
  drop.onclick = async () => {
    await photos.remove(look.id);
    retire([look]); looks.photo = looks.photo.filter(l => l !== look);
    drawSheet();
  };
  acts.append(cut, drop); box.append(acts);
  if (look.stickers.length) {
    const cuts = make('div', 'cuts');
    for (const t of look.stickers) {
      const b = make('button'), m = make('canvas'), g = m.getContext('2d');
      b.setAttribute('aria-label', 'Remove this cut-out'); m.width = m.height = 108;
      const k = 108 / Math.max(t.image.width, t.image.height), w = t.image.width * k, h = t.image.height * k;
      g.drawImage(t.image, (108 - w) / 2, (108 - h) / 2, w, h); b.append(m);
      b.onclick = () => {
        look.stickers = look.stickers.filter(x => x !== t); renderer?.forgetSticker(t);
        forgetScene(look); remember(look); if (look === state.look) choose(look, true);
        drawSheet();
      };
      cuts.append(b);
    }
    acts.before(cuts);
  }
  return box;
}

/** Takes covers off the screen before their pictures are thrown away. */
function retire(old) {
  state.panels = state.panels.filter(p => !old.includes(p.look));
  if (old.includes(state.look)) choose(looks.builtin[0], true);
  old.forEach(l => { forgetScene(l); renderer?.forget(l); });
}

function drawSheet() {
  const add = make('div', 'sleeve'), button = make('button', '', 'Add covers from your phone');
  button.id = 's-add'; button.onclick = () => $('s-file').click();
  add.append(button);
  const crate = $('crate'), at = crate.scrollLeft;
  crate.replaceChildren(add, ...allLooks().map(tile));
  crate.scrollLeft = at;
}
const closeSheet = () => { $('sheet').hidden = true; wakeBar(); };

$('b-covers').onclick = () => {
  hint.classList.remove('on');
  drawSheet(); $('sheet').hidden = false;
  // Start with the current cover in view.
  const on = $('crate').querySelector('.on');
  if (on) $('crate').scrollLeft = on.offsetLeft - $('crate').clientWidth / 2 + on.offsetWidth / 2;
};
$('s-close').onclick = closeSheet;
$('s-file').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  let failed = 0, last;
  for (const f of files) {
    try {
      const p = await photos.add(f);
      looks.photo.push(last = await lookFromBlob(p.blob, { id: p.id, name: p.name, sub: 'Your picture', effect: p.effect, shown: p.shown, saved: p.stickers }));
    } catch (err) { console.warn(err); failed++; }
  }
  if (last) choose(last, true);
  drawSheet();
  if (failed) say(failed === 1 ? 'One picture could not be opened' : failed + ' pictures could not be opened', 3000);
};

// Clear logins left over from versions that connected to Spotify.
try { Object.keys(localStorage).filter(k => k.startsWith('spotify.')).forEach(k => localStorage.removeItem(k)); } catch {}

document.fonts.ready.then(drawBar);

(async () => {
  try {
    for (const p of await photos.all()) {
      try { looks.photo.push(await lookFromBlob(p.blob, { id: p.id, name: p.name, sub: 'Your picture', effect: p.effect, shown: p.shown, saved: p.stickers })); }
      catch (e) { console.warn(e); }
    }
    if (looks.photo.length) choose(looks.photo[0], true);
  } catch (e) { console.warn('Saved pictures unavailable', e); }
})();

// The camera is released while the app is in the background.
document.addEventListener('visibilitychange', () => {
  if ($('intro').hidden === false) return;
  if (document.hidden) {
    counting?.(); stopClip(); state.running = false; closeCamera(); ears?.close(); ears = null;
  } else reopen().then(() => {
    if (state.music) listen().catch(e => { state.music = false; drawBar(); console.warn(e); });
    if (!state.running) { state.running = true; requestAnimationFrame(tick); }
  });
});

window.albumHands = state; window.albumLooks = looks; // handy for debugging and tests
