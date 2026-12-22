import { frameYou } from '../app/src/main/assets/www/motion.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Beat } from '../app/src/main/assets/www/beat.js';
import { FLIP, Pace, around, flip, land } from '../app/src/main/assets/www/motion.js';
import { Swing } from '../app/src/main/assets/www/stickers.js';

const hits = (f, ms) => { const b = new Beat(), at = []; for (let t = 0; t < ms; t += 16) if (b.feed(f(t), t) === 1) at.push(t); return at; };
test('hears a 120 bpm kick and nothing else', () => {
  const found = hits(t => .3 + .35 * Math.exp(-(t % 500) / 60) + .02 * Math.sin(t), 10000).filter(t => t > 2000);
  assert.ok(Math.abs(found.length - 16) <= 1, String(found.length));
});
test('silence, hum and chatter do not count as beats', () => {
  assert.equal(hits(() => 0, 5000).length, 0);
  assert.ok(hits(() => .5, 5000).filter(t => t > 100).length === 0);
  assert.equal(hits(t => .2 + .015 * Math.sin(t / 90), 5000).filter(t => t > 1500).length, 0);
});
test('flip closes, swaps sides, and opens again', () => {
  assert.equal(flip(0).width, 1); assert.equal(flip(0).turned, false);
  assert.deepEqual(flip(-300), flip(0), 'a late frame must not show the far side');
  assert.ok(flip(FLIP / 2).width < .05); assert.deepEqual(flip(FLIP), { width: 1, turned: true });
});
test('landing settles at full size, and resizing keeps the middle', () => {
  assert.ok(land(0) > 1.05 && Math.abs(land(850) - 1) < .002 && land(5000) === 1);
  const r = around({ x: .2, y: .2, w: .4, h: .2, look: 1 }, .5); assert.ok(Math.abs(r.x + r.w / 2 - .4) < 1e-9 && r.look === 1);
  assert.equal(r.squash, 1); assert.equal(around(r, .5, 1).squash, .5);
});
test('steps down only when it stays slow', () => {
  const run = (gap, n) => { const p = new Pace(); let t = 0, c = 0; for (let i = 0; i < n; i++) c += p.step(t += gap) ? 1 : 0; return c; };
  assert.equal(run(33, 600), 0); assert.ok(run(70, 200) >= 1); assert.equal(run(1000, 50), 0);
});
test('cut-outs swing against the movement, then settle', () => {
  const s = new Swing(); let x = 100, peak = 0;
  for (let i = 0; i < 12; i++) peak = Math.min(peak, s.step({ x: x += 14, width: 100 }, 33));
  assert.ok(peak < -.12, String(peak));
  let a; for (let i = 0; i < 90; i++) a = s.step({ x, width: 100 }, 33);
  assert.ok(Math.abs(a) < .02, String(a));
});

test('frames you where the star of the cover was, and lets go when you leave', () => {
  const r = { x: 200, y: 0, w: 400, h: 400 }, slot = { x: .5, y: .4, w: .7 };
  const far = frameYou(null, { x: 330, y: 260, width: 60 }, r, slot, 16);
  assert.ok(far.zoom > 1.5 && far.zoom <= 2.3); assert.ok(330 + far.dx > 360 && 260 + far.dy < 190);
  const near = frameYou(null, { x: 400, y: 160, width: 200 }, r, slot, 16); assert.deepEqual([near.zoom, near.dx, near.dy], [1, 0, 0]);
  const gone = frameYou(null, { x: 900, y: 160, width: 60 }, r, slot, 16); assert.equal(gone.zoom, 1); assert.ok(gone.dx === 0);
  const step = frameYou({ zoom: 1, dx: 0, dy: 0 }, { x: 330, y: 260, width: 60 }, r, slot, 16); assert.ok(step.zoom > 1 && step.zoom < 1.1);
});
