import { levels } from './analyse.js';
import { EFFECTS, KIND, lookFromBlob, lookFromSpotify, photos, setEffect, study, wholeCover } from './covers.js';
import { Gestures, coverFit } from './gestures.js';
import { Renderer } from './renderer.js';
import * as spotify from './spotify.js';
import { STYLES } from './styles.js';
import { Tracker } from './tracker.js';

const $ = id => document.getElementById(id);
const video = $('cam'), hint = $('hint'), bar = $('bar');
const MAX_PANELS = 3;

const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const load = k => { try { return localStorage.getItem(k); } catch { return null; } };

const state = {
  look: null, panels: [], facing: 'user',
  smooth: load('quality') === 'smooth',
  running: false, frame: 0, stamp: 0, person: false,
};
const looks = {
  spotify: [], photo: [],
  builtin: STYLES.map((s, i) => ({ kind: i, name: s.name, sub: s.side })),
};
const allLooks = () => [...looks.spotify, ...looks.photo, ...looks.builtin];
state.look = looks.builtin[0];
const gestures = new Gestures();
let renderer, tracker, hintTimer, idleTimer, lastVideoTime = -1, opening = null;

function say(text, ms = 1400) {
  hint.textContent = text; hint.classList.add('on');
  clearTimeout(hintTimer);
  if (ms) hintTimer = setTimeout(() => hint.classList.remove('on'), ms);
}

function wakeBar() {
  bar.classList.remove('idle'); clearTimeout(idleTimer);
  idleTimer = setTimeout(() => bar.classList.add('idle'), 4000);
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

/** Finds the person on a cover with the cutout model the app already has, and copies their colours. */
function studyPerson(look) {
  if (!tracker || look.studied) return;
  look.studied = true;
  state.stamp += 1;
  try {
    tracker.findPerson(look.image, state.stamp, (d, w, h) => study(look, (u, v) =>
      d[Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))]));
  } catch (e) { console.warn('Could not study cover', e); }
}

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

function choose(look, quiet) {
  state.look = look;
  $('b-effect').hidden = look.kind !== KIND.photo;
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
    ? wholeCover(box, look.image.width / look.image.height, innerWidth, innerHeight, look.link ? 44 : 0) : box;
  return { x: r.x, y: r.y, w: r.w, h: r.h, look };
}

function stamp(box) {
  state.panels.push(place(box, state.look));
  if (state.panels.length > MAX_PANELS) state.panels.shift();
  nextStyle();
}

let credited = '';
function credit(panels) {
  const shown = [...new Set(panels.map(p => p.look).filter(l => l.link))];
  const key = shown.map(l => l.link).join();
  if (key === credited) return;
  credited = key;
  $('credit').replaceChildren(...shown.map(l => spotifyLink(l, `${l.name}, ${l.sub}: Listen on Spotify`)));
}

function spotifyLink(look, text) {
  const a = document.createElement('a');
  a.href = look.link; a.textContent = text;
  return a;
}

function tick(now) {
  if (!state.running) return;
  requestAnimationFrame(tick);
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
    if (turn !== 0 && (state.box || state.panels.length)) {
      tracker.findPerson(video, ++state.stamp, (d, w, h) => {
        renderer.uploadMask(d, w, h);
        if (state.frame % 15 < 2 && state.look.kind === KIND.photo) measure(d, w, h);
      });
      state.person = true;
    }
  }

  // Until the first cutout is ready there is nothing to put in a cover.
  const live = state.box && state.person ? place(state.box, state.look) : null;
  const panels = live ? [...state.panels, live] : state.panels;
  let frame = state.box && { ...state.box, hot: state.hot };
  if (live?.look.image) {
    const gx = 7 / innerWidth, gy = 7 / innerHeight; // keep the outline off the artwork
    frame = { x: live.x - gx, y: live.y - gy, w: live.w + gx * 2, h: live.h + gy * 2, hot: state.hot };
  }
  const wash = panels.findLast(p => p.look.kind === KIND.spotify)?.look.palette;
  renderer.draw(video, fit, panels, frame, now, wash, range);
  credit(panels);
}

$('start').onclick = async () => {
  const button = $('start'), note = $('note');
  button.disabled = true; note.className = '';
  try {
    note.textContent = 'Starting the camera…';
    renderer ??= new Renderer($('stage'));
    renderer.maxScale = state.smooth ? 1 : 1.5;
    await openCamera();
    note.textContent = 'Loading hand tracking…';
    tracker ??= await Tracker.load();
    looks.photo.forEach(studyPerson);
    $('intro').hidden = true; bar.hidden = false;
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

$('b-style').onclick = nextStyle;
$('b-effect').onclick = () => {
  const look = state.look;
  if (look.kind !== KIND.photo) return;
  setEffect(look, EFFECTS[(EFFECTS.indexOf(look.effect) + 1) % EFFECTS.length]);
  say('Effect: ' + look.effect);
  photos.effect(look.id, look.effect).catch(e => console.warn(e));
};
$('b-clear').onclick = () => { state.panels = []; say('Cleared'); };
$('b-flip').onclick = () => { state.facing = state.facing === 'user' ? 'environment' : 'user'; reopen(); };
$('b-quality').onclick = () => {
  state.smooth = !state.smooth;
  save('quality', state.smooth ? 'smooth' : 'sharp');
  renderer.maxScale = state.smooth ? 1 : 1.5;
  reopen(state.smooth ? 'Smoother, less detail' : 'Sharper, more work for the phone');
};
addEventListener('pointerdown', wakeBar);

// ---- Covers screen
function tile(look) {
  const box = document.createElement('div'), pick = document.createElement('button');
  box.className = 'tile'; pick.className = 'pick' + (look === state.look ? ' on' : '');
  pick.setAttribute('aria-label', 'Use ' + look.name);
  const c = document.createElement('canvas'); c.width = c.height = 240;
  const g = c.getContext('2d');
  if (look.image) {
    const k = 240 / Math.max(look.image.width, look.image.height);
    c.width = look.image.width * k; c.height = look.image.height * k;
    g.drawImage(look.image, 0, 0, c.width, c.height);
  } else {
    const [bg, ink] = [['#f2e6c7', '#0d454d'], ['#1a0838', '#fa6ba8'], ['#0d3d47', '#ccfa6b']][look.kind];
    g.fillStyle = bg; g.fillRect(0, 0, 240, 240);
    g.fillStyle = ink; g.font = '800 54px system-ui,sans-serif';
    look.name.split(' ').forEach((w, i) => g.fillText(w, 18, 66 + i * 54, 204));
  }
  pick.append(c);
  pick.onclick = () => { choose(look); closeSheet(); };
  const name = document.createElement('span'), sub = document.createElement('span');
  name.textContent = look.name; sub.textContent = look.sub ?? ''; sub.className = 'sub';
  box.append(pick, name, sub);
  if (look.link) box.append(spotifyLink(look, 'Listen on Spotify'));
  if (look.kind === KIND.photo) {
    const drop = document.createElement('button');
    drop.className = 'drop'; drop.textContent = 'Remove';
    drop.onclick = async () => {
      await photos.remove(look.id);
      retire([look]); looks.photo = looks.photo.filter(l => l !== look);
      drawSheet();
    };
    box.append(drop);
  }
  return box;
}

/** Takes covers off the screen before their pictures are thrown away. */
function retire(old) {
  state.panels = state.panels.filter(p => !old.includes(p.look));
  if (old.includes(state.look)) choose(looks.builtin[0], true);
  old.forEach(l => renderer?.forget(l));
}

function drawSheet() {
  for (const k of ['spotify', 'photo', 'builtin']) $('g-' + k).replaceChildren(...looks[k].map(tile));
  const on = spotify.connected();
  $('s-setup').hidden = on; $('s-refresh').hidden = $('s-out').hidden = !on;
  $('s-id').value ||= spotify.clientId() ?? '';
}
function status(text, bad) { $('s-status').textContent = text; $('s-status').className = bad ? 'err' : ''; }
const closeSheet = () => { $('sheet').hidden = true; wakeBar(); };

async function loadSpotify(jump) {
  if (!spotify.connected()) {
    status('Paste the Client ID from your Spotify developer app to connect.'); return drawSheet();
  }
  status('Loading your covers…');
  try {
    const found = await spotify.weeklyCovers();
    const made = (await Promise.allSettled(found.map(lookFromSpotify))).filter(r => r.status === 'fulfilled').map(r => r.value);
    if (found.length && !made.length) throw new Error('Could not load the cover pictures.');
    const using = state.look.link;
    retire(looks.spotify); looks.spotify = made;
    const same = made.find(l => l.link === using);
    if (jump && made.length) choose(made[0], true); else if (same) choose(same, true);
    status(made.length ? 'Your most played artists of the last 7 days, topped up from the last 4 weeks.'
                       : 'No recent plays found. Play something on Spotify, then refresh.');
  } catch (e) {
    status(e instanceof TypeError ? 'No connection to Spotify. Check your internet, then refresh.' : e.message, true);
  }
  drawSheet();
}

$('b-covers').onclick = () => { drawSheet(); $('sheet').hidden = false; };
$('s-close').onclick = closeSheet;
$('s-refresh').onclick = () => loadSpotify();
$('s-out').onclick = () => { spotify.signOut(); retire(looks.spotify); looks.spotify = []; loadSpotify(); };
$('s-setup').onsubmit = async e => {
  e.preventDefault();
  try { location.href = await spotify.loginUrl($('s-id').value.trim()); status('Finish logging in, then come back here.'); }
  catch (err) { status(err.message, true); }
};
$('s-add').onclick = () => $('s-file').click();
$('s-file').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  let failed = 0, last;
  for (const f of files) {
    try {
      const p = await photos.add(f);
      looks.photo.push(last = await lookFromBlob(p.blob, { id: p.id, name: p.name, sub: 'Your picture', effect: p.effect }));
    } catch (err) { console.warn(err); failed++; }
  }
  if (last) choose(last, true);
  drawSheet();
  if (failed) say(failed === 1 ? 'One picture could not be opened' : failed + ' pictures could not be opened', 3000);
};

// The Android wrapper calls this when Spotify sends you back.
window.albumHandsReturn = async link => {
  try { await spotify.finishLogin(link); await loadSpotify(true); say('Spotify connected', 2500); }
  catch (e) { status(e.message, true); drawSheet(); say(e.message, 5000); }
};

(async () => {
  try {
    for (const p of await photos.all()) {
      try { looks.photo.push(await lookFromBlob(p.blob, { id: p.id, name: p.name, sub: 'Your picture', effect: p.effect })); }
      catch (e) { console.warn(e); }
    }
    if (looks.photo.length) choose(looks.photo[0], true);
  } catch (e) { console.warn('Saved pictures unavailable', e); }
  loadSpotify(true);
})();

// The camera is released while the app is in the background.
document.addEventListener('visibilitychange', () => {
  if ($('intro').hidden === false) return;
  if (document.hidden) { state.running = false; closeCamera(); }
  else reopen().then(() => {
    if (!state.running) { state.running = true; requestAnimationFrame(tick); }
  });
});

window.albumHands = state; window.albumLooks = looks; // handy for debugging and tests
