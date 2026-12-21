import { Gestures, coverFit } from './gestures.js';
import { Renderer } from './renderer.js';
import { STYLES } from './styles.js';
import { Tracker } from './tracker.js';

const $ = id => document.getElementById(id);
const video = $('cam'), hint = $('hint'), bar = $('bar');
const MAX_PANELS = 3;

const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const load = k => { try { return localStorage.getItem(k); } catch { return null; } };

const state = {
  style: 0, panels: [], facing: 'user',
  smooth: load('quality') === 'smooth',
  running: false, frame: 0, stamp: 0, person: false,
};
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

function nextStyle() {
  state.style = (state.style + 1) % STYLES.length;
  say(STYLES[state.style].name);
}

function stamp(box) {
  state.panels.push({ x: box.x, y: box.y, w: box.w, h: box.h, style: state.style });
  if (state.panels.length > MAX_PANELS) state.panels.shift();
  nextStyle();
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
      tracker.findPerson(video, state.stamp, (d, w, h) => renderer.uploadMask(d, w, h));
      state.person = true;
    }
  }

  // Until the first cutout is ready there is nothing to put in a cover.
  const live = state.box && state.person ? [{ ...state.box, style: state.style }] : [];
  renderer.draw(video, fit, [...state.panels, ...live], state.box && { ...state.box, hot: state.hot }, now);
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
$('b-clear').onclick = () => { state.panels = []; say('Cleared'); };
$('b-flip').onclick = () => { state.facing = state.facing === 'user' ? 'environment' : 'user'; reopen(); };
$('b-quality').onclick = () => {
  state.smooth = !state.smooth;
  save('quality', state.smooth ? 'smooth' : 'sharp');
  renderer.maxScale = state.smooth ? 1 : 1.5;
  reopen(state.smooth ? 'Smoother, less detail' : 'Sharper, more work for the phone');
};
addEventListener('pointerdown', wakeBar);

// The camera is released while the app is in the background.
document.addEventListener('visibilitychange', () => {
  if ($('intro').hidden === false) return;
  if (document.hidden) { state.running = false; closeCamera(); }
  else reopen().then(() => {
    if (!state.running) { state.running = true; requestAnimationFrame(tick); }
  });
});

window.albumHands = state; // handy for debugging and tests
