// The "Cut out" screen: draw a loop around something on a cover.
import { cutout } from './cutout.js';

const $ = id => document.getElementById(id);
const WORK = 420; // the trimming runs on a small copy; the result is cut from the full picture

/** Resolves with the cut-out and where it sat on the cover (0..1), or null if cancelled. */
export function openCutter(image) {
  const view = $('c-view'), g = view.getContext('2d'), box = $('cutter');
  const k = WORK / Math.max(image.width, image.height);
  const w = Math.round(image.width * k), h = Math.round(image.height * k);
  const small = document.createElement('canvas'); small.width = w; small.height = h;
  const sg = small.getContext('2d', { willReadFrequently: true }); sg.drawImage(image, 0, 0, w, h);
  const pixels = sg.getImageData(0, 0, w, h).data;
  const big = Math.min(2, 900 / Math.max(w, h)); view.width = w * big; view.height = h * big;
  let points = [], drawing = false, found = null, snap = .18;

  const maskCanvas = () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const d = new ImageData(w, h);
    found.mask.forEach((v, i) => { d.data[i * 4 + 3] = v * 255; });
    c.getContext('2d').putImageData(d, 0, 0);
    return c;
  };
  const lift = (tw, th) => {
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    const cg = c.getContext('2d');
    cg.imageSmoothingQuality = 'high';
    cg.drawImage(maskCanvas(), 0, 0, tw, th); cg.globalCompositeOperation = 'source-in'; cg.drawImage(image, 0, 0, tw, th);
    return c;
  };
  const paint = () => {
    g.globalAlpha = found && !drawing ? .22 : 1; g.clearRect(0, 0, view.width, view.height);
    g.drawImage(image, 0, 0, view.width, view.height); g.globalAlpha = 1;
    if (found && !drawing) g.drawImage(lift(view.width, view.height), 0, 0);
    if (points.length > 1) {
      g.beginPath(); points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x * big, p.y * big));
      if (!drawing) g.closePath();
      for (const [c, l] of [['#18161c', 6], ['#ffd21f', 3]]) { g.strokeStyle = c; g.lineWidth = l * big / 1.5; g.stroke(); }
    }
    $('c-save').disabled = !found || drawing;
  };
  const trim = () => {
    found = cutout(pixels, w, h, points, snap);
    $('c-help').textContent = found ? 'Looks right? Tap Use it. Or draw again.' : 'Draw a loop around the object. Leave a small gap around it.';
    paint();
  };
  const spot = e => { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * w, y: (e.clientY - r.top) / r.height * h }; };
  view.onpointerdown = e => { view.setPointerCapture(e.pointerId); drawing = true; found = null; points = [spot(e)]; paint(); };
  view.onpointermove = e => {
    if (!drawing) return;
    const p = spot(e), q = points.at(-1);
    if (Math.hypot(p.x - q.x, p.y - q.y) > 2) { points.push(p); paint(); }
  };
  view.onpointerup = view.onpointercancel = () => { if (drawing) { drawing = false; trim(); } };
  const levels = { 'c-exact': 0, 'c-normal': .18, 'c-tight': .25 };
  const mark = () => { for (const [id, v] of Object.entries(levels)) $(id).setAttribute('aria-pressed', v === snap); };
  for (const [id, v] of Object.entries(levels)) $(id).onclick = () => { snap = v; mark(); if (points.length > 2) trim(); };
  mark(); $('c-help').textContent = 'Draw a loop around the object. Leave a small gap around it.';
  box.hidden = false; paint();

  return new Promise(done => {
    const close = result => { box.hidden = true; view.onpointerdown = view.onpointermove = view.onpointerup = view.onpointercancel = null; done(result); };
    $('c-cancel').onclick = () => close(null);
    $('c-save').onclick = () => {
      const full = lift(image.width, image.height), b = found.box, s = image.width / w;
      const x = Math.floor(b.x * s), y = Math.floor(b.y * s), cw = Math.min(image.width - x, Math.ceil(b.w * s)), ch = Math.min(image.height - y, Math.ceil(b.h * s));
      const out = document.createElement('canvas'); out.width = cw; out.height = ch;
      out.getContext('2d').drawImage(full, -x, -y);
      close({ image: out, rect: { x: x / image.width, y: y / image.height, w: cw / image.width, h: ch / image.height } });
    };
  });
}
