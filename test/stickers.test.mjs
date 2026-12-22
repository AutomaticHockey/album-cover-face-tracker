import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutout, fillPolygon } from '../app/src/main/assets/www/cutout.js';
import { PLACES, arrange, follow, readFace } from '../app/src/main/assets/www/stickers.js';

const N = 200;
const picture = f => { const d = new Uint8ClampedArray(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d.set([...f(x, y), 255], (y * N + x) * 4); return d; };
const loop = (cx, cy, r) => Array.from({ length: 60 }, (_, i) => ({ x: cx + r * Math.cos(i / 60 * 2 * Math.PI), y: cy + r * Math.sin(i / 60 * 2 * Math.PI) }));
const count = m => m.reduce((n, v) => n + (v > .5 ? 1 : 0), 0);

test('polygon fill matches the area of a circle', () => {
  const n = fillPolygon(loop(100, 100, 50), N, N).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(n - Math.PI * 2500) < 80);
});
test('trims a noisy two-colour background and keeps holes that match it', () => {
  // red disc with an orange spot inside, on orange and blue ground
  const d = picture((x, y) => { const r = Math.hypot(x - 100, y - 100), j = (x * 7 + y * 13) % 5 * 6;
    return r < 10 ? [250, 150, 30] : r < 40 ? [220, 20, 20] : y > 100 ? [240 + j / 2, 140 + j, 30] : [90, 170 + j, 240]; });
  const { mask, box } = cutout(d, N, N, loop(100, 100, 70), .17);
  assert.ok(Math.abs(count(mask) - Math.PI * 1600) < 500, String(count(mask)));
  assert.ok(mask[100 * N + 100] > .9 && mask[100 * N + 165] === 0);
  assert.ok(Math.abs(box.w - 80) < 6);
});
test('trim off keeps the loop, and a hopeless trim falls back to it', () => {
  const plain = picture(() => [120, 120, 120]);
  for (const snap of [0, .17]) assert.ok(count(cutout(plain, N, N, loop(100, 100, 50), snap).mask) > 7000);
  assert.equal(cutout(plain, N, N, [{ x: 1, y: 1 }, { x: 2, y: 2 }], .17), null);
});
const face = { x: 400, y: 200, tilt: 0, width: 100 };
test('places sit where they should', () => {
  const [mask] = arrange('Face', 1, 1, face, 0); assert.ok(mask.y > 200 && mask.y < 250 && mask.w > 120);
  const [hat] = arrange('Head', 1, 1, face, 0); assert.ok(hat.y + hat.h / 2 < 175);
  const [l, r] = arrange('Horns', 1, .5, face, 0); assert.ok(l.x < 400 && r.x > 400 && !l.flip && r.flip && l.y < 150);
  assert.equal(arrange('Orbit', 1, 1, face, 500).length, 4);
  for (const p of PLACES) for (const q of arrange(p, 1, 2, { ...face, tilt: .4 }, 99)) assert.ok([q.x, q.y, q.w, q.h, q.angle].every(Number.isFinite));
});
test('face reading survives mirroring', () => {
  const f = { boundingBox: { originX: 400, originY: 200, width: 200, height: 200 }, keypoints: [{ x: .4, y: .5 }, { x: .5, y: .5 }, { x: .45, y: .6 }, { x: .45, y: .7 }] };
  const a = readFace(f, 1000, 500, p => p, 1000, 500), b = readFace(f, 1000, 500, p => ({ x: 1 - p.x, y: p.y }), 1000, 500);
  assert.ok(Math.abs(a.tilt) < 1e-9 && Math.abs(b.tilt) < 1e-9 && Math.abs(a.x + b.x - 1000) < 1e-6);
  assert.equal(readFace(null), null);
  assert.ok(follow(a, { ...a, x: a.x + 100 }, 33).x > a.x);
});
